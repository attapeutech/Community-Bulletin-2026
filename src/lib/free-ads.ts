import { and, count, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { addDays } from "date-fns";
import { db } from "@/lib/db/client";
import { ads, locations } from "@/lib/db/schema";
import { AD_DURATION_DAYS, MAX_FREE_ADS_PER_STORE } from "@/types";

/**
 * Free ads for store owners: a partner can run a few ads at their own store without paying.
 * - Payment status "free", no payment row, so Revenue, Earnings and Sales Tax never see them
 * - Screens show them only in spots paying advertisers haven't taken (onScreen in ad-filters.ts)
 * - They keep running: the daily job extends them while the advertiser still owns the store
 */
export async function approveFreeAd(adId: string, reviewerId: string, now = new Date()) {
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
