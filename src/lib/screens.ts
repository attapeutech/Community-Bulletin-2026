import { and, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { locations, screenDevices } from "@/lib/db/schema";
import { AUTO_ASSIGN_HOURS, isPhone, screenNameFor } from "@/lib/screen-names";

const GAP_MS = 10 * 60_000;                  // a longer silence starts the "showing since" clock again
const REPLACED_MS = 7 * 24 * 60 * 60_000;    // a store's TV not seen for this long may have been replaced

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record a check-in. `showingSince`: how long it has shown this same page without a break. */
export async function recordCheckin(p: { deviceId: string; path: string; ip: string | null; userAgent: string; signedIn: boolean; now: Date }) {
  const { deviceId, path, ip, userAgent, signedIn, now } = p;
  const at = sql`${now.toISOString()}::timestamp`;
  const gap = sql`${new Date(now.getTime() - GAP_MS).toISOString()}::timestamp`;
  const [row] = await db
    .insert(screenDevices)
    .values({ id: deviceId, ip, userAgent, currentPath: path, signedIn, showingSince: now, firstSeenAt: now, lastSeenAt: now })
    .onConflictDoUpdate({
      target: screenDevices.id,
      set: {
        ip, userAgent, currentPath: path, signedIn, lastSeenAt: now,
        checkins: sql`${screenDevices.checkins} + 1`,
        showingSince: sql`case when ${screenDevices.currentPath} = ${path} and ${screenDevices.lastSeenAt} >= ${gap}
          then coalesce(${screenDevices.showingSince}, ${at}) else ${at} end`,
      },
    })
    .returning();
  return row;
}

/**
 * A store's TV registers itself: an unassigned screen that has shown one store's page for
 * AUTO_ASSIGN_HOURS without a break is assigned to that store and named "<Store> TV". Not for:
 * - phones, or browsers where someone is signed in (people looking at the screen, not the TV)
 * - stores that already have a working screen (a second TV is assigned by hand in Admin → Screens)
 * - screens an admin has set or unassigned by hand (assignedBy "admin")
 */
export async function autoAssign(device: typeof screenDevices.$inferSelect, now: Date) {
  if (device.locationId || device.assignedBy === "admin" || device.signedIn || isPhone(device.userAgent)) return;
  if (!device.showingSince || now.getTime() - device.showingSince.getTime() < AUTO_ASSIGN_HOURS * 60 * 60_000) return;
  const slug = device.currentPath?.match(/^\/display\/([^/?#]+)$/)?.[1];
  if (!slug) return;

  await db.transaction(async (tx) => {
    // Locked so two screens at the same new store can't both become its TV
    const [store] = await tx
      .select({ id: locations.id, storeName: locations.storeName, displayName: locations.displayName })
      .from(locations)
      .where(and(eq(locations.isActive, true), UUID_RE.test(slug) ? or(eq(locations.slug, slug), eq(locations.id, slug)) : eq(locations.slug, slug)))
      .limit(1)
      .for("update");
    if (!store) return;   // "all", or a store that's gone
    const [working] = await tx
      .select({ id: screenDevices.id })
      .from(screenDevices)
      .where(and(
        eq(screenDevices.locationId, store.id), isNotNull(screenDevices.locationId), ne(screenDevices.id, device.id),
        gte(screenDevices.lastSeenAt, new Date(now.getTime() - REPLACED_MS)),
      ))
      .limit(1);
    if (working) return;
    await tx
      .update(screenDevices)
      .set({ locationId: store.id, assignedAt: now, assignedBy: "auto", label: device.label ?? screenNameFor(store) })
      .where(and(eq(screenDevices.id, device.id), isNull(screenDevices.locationId)));
    console.log(`[screens] ${device.id} assigned automatically to ${store.storeName}`);
  });
}
