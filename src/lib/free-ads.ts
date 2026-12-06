import { and, count, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { addDays } from "date-fns";
import { db } from "@/lib/db/client";
import { ads, cities, locations, postalCodes, states, users } from "@/lib/db/schema";
import { notifyAdApproved } from "@/lib/notifications";
import { sendAdApprovedEmail } from "@/lib/email/templates";
import { formatLocationLabel } from "@/lib/location-label";
import { pushDashboardUpdate, pushDisplayRefresh } from "@/lib/socket/notify";
import { AD_DURATION_DAYS, MAX_FREE_ADS_PER_STORE } from "@/types";

/**
 * Free ads for store owners: a partner can run a few ads at their own store without paying.
 * - Posting or renewing one skips payment and goes straight to review (freeAdSpots)
 * - Payment status "free", no payment row, so Revenue, Earnings and Sales Tax never see them
 * - Screens show them only in spots paying advertisers haven't taken (onScreen in ad-filters.ts)
 * - They keep running: the daily job extends them while the advertiser still owns the store
 */
async function approve(adId: string, reviewerId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: ads.status, paymentStatus: ads.paymentStatus, isTest: ads.isTest, demoId: ads.demoId,
        userId: ads.userId, locationId: ads.locationId,
      })
      .from(ads).where(eq(ads.id, adId)).limit(1);
    if (!row) return { ok: false as const, code: 404, error: "Ad not found" };
    if (row.isTest || row.demoId) return { ok: false as const, code: 409, error: "Test and demo ads don't need approval" };
    if (row.status !== "pending" || (row.paymentStatus !== "unpaid" && row.paymentStatus !== "free")) {
      return { ok: false as const, code: 409, error: "Only a pending, unpaid ad can be approved free" };
    }

    // Lock the store so two approvals at once can't go past the limit
    const [store] = await tx
      .select({ storeOwnerId: locations.storeOwnerId, isActive: locations.isActive, storeName: locations.storeName })
      .from(locations).where(eq(locations.id, row.locationId)).limit(1).for("update");
    if (store.storeOwnerId !== row.userId) {
      return {
        ok: false as const, code: 409,
        error: `Free ads are for the store's owner, and this advertiser isn't set as the owner of ${store.storeName}. If they are, choose them under Store owner on the store's edit page, then try again.`,
      };
    }
    if (!store.isActive) return { ok: false as const, code: 409, error: `${store.storeName} is deactivated` };

    const [{ running }] = await tx
      .select({ running: count() })
      .from(ads)
      .where(and(
        eq(ads.locationId, row.locationId), eq(ads.status, "approved"),
        eq(ads.paymentStatus, "free"), gte(ads.endedAt, now),
      ));
    if (running >= MAX_FREE_ADS_PER_STORE) {
      return {
        ok: false as const, code: 409,
        error: `${store.storeName} already has ${running} free ads running (the limit is ${MAX_FREE_ADS_PER_STORE}). End one first.`,
      };
    }

    // Checked again here in case it was paid in the meantime
    const [ad] = await tx
      .update(ads)
      .set({
        status: "approved", paymentStatus: "free", reviewNote: null, reviewedBy: reviewerId, reviewedAt: now,
        startedAt: now, endedAt: addDays(now, AD_DURATION_DAYS), updatedAt: now,
      })
      .where(and(eq(ads.id, adId), eq(ads.status, "pending"), eq(ads.paymentStatus, row.paymentStatus)))
      .returning();
    if (!ad) return { ok: false as const, code: 409, error: "This ad just changed. Refresh and try again." };
    return { ok: true as const, ad };
  });
}

/** Approve a store owner's free ad, then refresh the screen and tell the owner (Review Ads and the Admin Panel) */
export async function approveFreeAd(adId: string, reviewerId: string) {
  const result = await approve(adId, reviewerId);
  if (!result.ok) return result;
  const { ad } = result;

  // The ad is already live: a notice that fails to send mustn't report the approval as failed
  try {
    const [row] = await db
      .select({
        user: { name: users.name, email: users.email },
        location: {
          storeName: locations.storeName, storeNumber: locations.storeNumber, slug: locations.slug,
          addressLine1: locations.addressLine1, cityName: cities.name, stateCode: states.code, postalCode: postalCodes.code,
        },
      })
      .from(ads)
      .innerJoin(users, eq(ads.userId, users.id))
      .innerJoin(locations, eq(ads.locationId, locations.id))
      .innerJoin(cities, eq(locations.cityId, cities.id))
      .innerJoin(states, eq(locations.stateId, states.id))
      .innerJoin(postalCodes, eq(locations.postalCodeId, postalCodes.id))
      .where(eq(ads.id, adId))
      .limit(1);
    pushDisplayRefresh(row.location.slug).catch(console.error);
    pushDashboardUpdate({ adId, status: "approved", locationSlug: row.location.slug }).catch(console.error);
    await notifyAdApproved(adId, ad.userId, ad.title, ad.endedAt, { free: true });
    const email = await sendAdApprovedEmail({
      to: row.user.email,
      userName: row.user.name,
      adTitle: ad.title,
      locationName: formatLocationLabel(row.location),
      locationSlug: row.location.slug,
      adId,
      startedAt: ad.startedAt.toLocaleDateString("en-US", { dateStyle: "long" }),
      endedAt: ad.endedAt.toLocaleDateString("en-US", { dateStyle: "long" }),
      free: true,
    });
    if (!email.success) console.error("[free-ads] approval email failed", email.error);
  } catch (err) {
    console.error("[free-ads] approval notice failed", err);
  }
  return result;
}

/**
 * How many more free ads this person can post at each store they own (store id → spots, 0 when full).
 * Counts free ads running or waiting for review. Only store-owner accounts; other stores aren't in the map.
 */
export async function freeAdSpots(userId: string, now = new Date()) {
  const rows = await db
    .select({ id: locations.id, used: count(ads.id) })
    .from(locations)
    .innerJoin(users, and(eq(locations.storeOwnerId, users.id), eq(users.role, "store_owner")))
    .leftJoin(ads, and(
      eq(ads.locationId, locations.id),
      eq(ads.paymentStatus, "free"),
      or(eq(ads.status, "pending"), and(eq(ads.status, "approved"), gte(ads.endedAt, now))),
    ))
    .where(and(eq(locations.storeOwnerId, userId), eq(locations.isActive, true)))
    .groupBy(locations.id);
  return new Map(rows.map((r) => [r.id, Math.max(0, MAX_FREE_ADS_PER_STORE - r.used)]));
}

/**
 * Daily job: free ads ending within a week get another 4 weeks, before the "ends soon" notices go out.
 * Not extended (so they end normally) once the advertiser no longer owns the store or it's deactivated.
 */
export async function extendFreeAds(now = new Date()) {
  const from = sql`greatest(${ads.endedAt}, ${now.toISOString()}::timestamp)`;
  const extended = await db
    .update(ads)
    .set({ endedAt: sql`${from} + ${AD_DURATION_DAYS} * interval '1 day'`, updatedAt: now })
    .where(and(
      eq(ads.status, "approved"),
      eq(ads.paymentStatus, "free"),
      eq(ads.isTest, false),
      isNull(ads.demoId),
      lt(ads.endedAt, addDays(now, 7)),
      sql`exists (select 1 from ${locations} where ${locations.id} = ${ads.locationId} and ${locations.storeOwnerId} = ${ads.userId} and ${locations.isActive})`,
    ))
    .returning({ id: ads.id });
  return extended.length;
}
