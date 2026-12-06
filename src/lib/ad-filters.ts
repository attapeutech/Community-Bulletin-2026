import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { ads } from "@/lib/db/schema";
import { ADS_PER_STORE_GOAL } from "@/lib/leads";

/**
 * Ads that belong in admin and store lists. Leaves out sales work in progress:
 * - demo ads (managed on their lead's page in Sales)
 * - an unpaid copy made by a proposal's Pay button (checkout not finished); it shows up once it's paid
 */
export const listedAd = and(
  isNull(ads.demoId),
  sql`not (${ads.paymentStatus} = 'unpaid' and exists (select 1 from proposals where proposals.ad_id = ${ads.id}))`,
)!;

/** Cleared to run: paid, or a store owner's free ad */
export const clearedAd = inArray(ads.paymentStatus, ["paid", "free"]);

/**
 * Has a spot on its store's screen right now. Paid ads always do. A store owner's free ads fill the spots
 * left under the store's 40, oldest first, and come back by themselves when a spot opens.
 * Use together with the approved / running-dates checks.
 */
export const onScreen = (now: Date) => {
  const at = sql`${now.toISOString()}::timestamp`;
  return or(
    eq(ads.paymentStatus, "paid"),
    and(
      eq(ads.paymentStatus, "free"),
      sql`(
        select count(*) from ads other
        where other.location_id = ${ads.locationId} and other.status = 'approved' and other.is_test = false
          and other.started_at <= ${at} and other.ended_at >= ${at}
          and (other.payment_status = 'paid'
            or (other.payment_status = 'free' and (other.started_at, other.id) < (${ads.startedAt}, ${ads.id})))
      ) < ${ADS_PER_STORE_GOAL}`,
    ),
  )!;
};
