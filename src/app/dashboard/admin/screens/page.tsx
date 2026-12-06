import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { screenDevices, locations, cities, states, postalCodes } from "@/lib/db/schema";
import { and, asc, desc, eq, gte, isNull, lt, or, isNotNull } from "drizzle-orm";
import { AUTO_ASSIGN_HOURS } from "@/lib/screen-names";
import ScreensClient, { type ScreenRow } from "./ScreensClient";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

export default async function AdminScreensPage() {
  await requireAdmin();
  const now = Date.now();

  // Forget unassigned browsers not seen for 30 days (mostly website visitors on Live Ads)
  await db.delete(screenDevices).where(and(
    isNull(screenDevices.locationId),
    lt(screenDevices.lastSeenAt, new Date(now - 30 * DAY_MS)),
  ));

  const rows = await db
    .select({
      id: screenDevices.id,
      ip: screenDevices.ip,
      userAgent: screenDevices.userAgent,
      currentPath: screenDevices.currentPath,
      label: screenDevices.label,
      locationId: screenDevices.locationId,
      locationName: locations.storeName,
      street: locations.addressLine1,
      street2: locations.addressLine2,
      city: cities.name,
      state: states.code,
      zip: postalCodes.code,
      assignedBy: screenDevices.assignedBy,
      showingSince: screenDevices.showingSince,
      signedIn: screenDevices.signedIn,
      checkins: screenDevices.checkins,
      firstSeenAt: screenDevices.firstSeenAt,
      lastSeenAt: screenDevices.lastSeenAt,
    })
    .from(screenDevices)
    .leftJoin(locations, eq(screenDevices.locationId, locations.id))
    .leftJoin(cities, eq(locations.cityId, cities.id))
    .leftJoin(states, eq(locations.stateId, states.id))
    .leftJoin(postalCodes, eq(locations.postalCodeId, postalCodes.id))
    // Assigned screens always; others if seen in the last 7 days
    .where(or(isNotNull(screenDevices.locationId), gte(screenDevices.lastSeenAt, new Date(now - 7 * DAY_MS))))
    .orderBy(desc(screenDevices.lastSeenAt))
    .limit(200);

  const locationOptions = await db
    .select({ id: locations.id, storeName: locations.storeName, displayName: locations.displayName, storeNumber: locations.storeNumber, slug: locations.slug })
    .from(locations)
    .where(eq(locations.isActive, true))
    .orderBy(asc(locations.storeName));

  const screens: ScreenRow[] = rows.map(({ street, street2, city, state, zip, ...r }) => ({
    ...r,
    // "11801 Hwy 99, Everett, WA 98204" — the assigned store's address, for the map link
    locationAddress: r.locationId
      ? [street, street2, city, [state, zip].map((v) => v?.trim()).filter(Boolean).join(" ")]
          .map((v) => v?.trim())
          .filter(Boolean)
          .join(", ") || null
      : null,
    showingSince: r.showingSince?.toISOString() ?? null,
    firstSeenAt: r.firstSeenAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
  }));

  return (
    <div className="max-w-[1000px]">
      <h1 className="font-serif text-[26px] font-bold text-[#1A3A5C] mb-1.5">Screens</h1>
      <p className="text-sm text-[#4A6B82] mb-6">
        A new store&apos;s TV is added here by itself: open the store&apos;s display page on the TV and leave it on. After about{" "}
        {`${AUTO_ASSIGN_HOURS} hours `}it&apos;s assigned to that store and named, e.g. &ldquo;Fast Eddies TV&rdquo;. Ad views are counted only
        on assigned screens.
      </p>
      <ScreensClient screens={screens} locations={locationOptions} nowIso={new Date(now).toISOString()} />
    </div>
  );
}
