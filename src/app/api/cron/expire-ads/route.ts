import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { ads, locations } from "@/lib/db/schema";
import { eq, and, lt, inArray } from "drizzle-orm";
import { pushDisplayRefresh } from "@/lib/socket/notify";
import { releaseEarnings, fillStripeFees } from "@/lib/earnings";
import { notifyAdsExpired, notifyAdsExpiringSoon, notifyLeadFollowUps, notifyTodaysAppointments } from "@/lib/notifications";
import { extendFreeAds } from "@/lib/free-ads";
import { stripeConnectEnabled } from "@/lib/stripe";
import { runDirectDeposits, payoutDayOfMonth, PAYOUT_DAY } from "@/lib/direct-deposits";

// POST /api/cron/expire-ads
// Called by Coolify scheduled task:
//   curl -X POST https://communitybulletin.com/api/cron/expire-ads \
//        -H "Authorization: Bearer $CRON_SECRET"
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[cron/expire-ads] CRON_SECRET env var not set");
    return NextResponse.json({ success: false, error: "Server misconfigured" }, { status: 500 });
  }

  const auth = req.headers.get("authorization") ?? "";
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();

  // Release store-owner earnings for finished runs
  const earnings = await releaseEarnings(now);
  if (earnings.released || earnings.voided) {
    console.log(`[cron/expire-ads] Earnings: ${earnings.released} released, ${earnings.voided} voided`);
  }
  // Stripe's actual fee on recent payments still missing it (CB's Revenue page)
  const feesFilled = await fillStripeFees();
  if (feesFilled) console.log(`[cron/expire-ads] Stripe fees saved for ${feesFilled} payments`);

  // Monthly direct deposits: from the 15th on, each daily run pays anyone eligible who hasn't been
  // paid this month (so a missed day catches up; nobody is paid twice)
  let directDeposits: { paid: number; failed: number } | null = null;
  if (stripeConnectEnabled() && payoutDayOfMonth(now) >= PAYOUT_DAY) {
    try {
      const run = await runDirectDeposits({ now, trigger: "schedule" });
      directDeposits = { paid: run.paid.length, failed: run.failed.length };
    } catch (err) {
      console.error("[cron/expire-ads] direct deposits failed", err);
    }
  }

  // Store owners' free ads keep running: extend them before the "ends soon" notices and expiry below
  const freeExtended = await extendFreeAds(now).catch(err => {
    console.error("[cron/expire-ads] extending free ads failed", err);
    return 0;
  });

  // Warn advertisers whose ads end within 24 hours (once per run)
  const expiringSoon = await notifyAdsExpiringSoon(now);

  // Sales: remind lead owners about follow-ups due today (at most once a day)
  const leadReminders = await notifyLeadFollowUps(now).catch(err => {
    console.error("[cron/expire-ads] lead follow-up reminders failed", err);
    return 0;
  });
  // Sales calendar: today's appointments, once a day
  const appointmentsToday = await notifyTodaysAppointments(now).catch(err => {
    console.error("[cron/expire-ads] today's appointments failed", err);
    return 0;
  });

  // Find all approved ads whose run window has ended
  const expired = await db
    .select({ id: ads.id, locationId: ads.locationId, isTest: ads.isTest })
    .from(ads)
    .where(and(eq(ads.status, "approved"), lt(ads.endedAt, now)));

  if (expired.length === 0) {
    return NextResponse.json({ success: true, expired: 0, freeExtended, expiringSoon, leadReminders, appointmentsToday, earnings, directDeposits });
  }

  const adIds = expired.map(a => a.id);
  const locationIds = [...new Set(expired.map(a => a.locationId))];

  // Mark ads as expired
  await db
    .update(ads)
    .set({ status: "expired", updatedAt: now })
    .where(inArray(ads.id, adIds));

  // Test ads expire quietly
  await notifyAdsExpired(expired.filter(a => !a.isTest).map(a => a.id));

  // Push display refresh for each affected location
  const affectedLocations = await db
    .select({ slug: locations.slug })
    .from(locations)
    .where(inArray(locations.id, locationIds));

  for (const loc of affectedLocations) {
    pushDisplayRefresh(loc.slug);
  }

  console.log(`[cron/expire-ads] Expired ${adIds.length} ad(s) across ${affectedLocations.length} location(s)`);
  return NextResponse.json({ success: true, expired: adIds.length, locations: affectedLocations.map(l => l.slug), freeExtended, expiringSoon, leadReminders, appointmentsToday, earnings, directDeposits });
}
