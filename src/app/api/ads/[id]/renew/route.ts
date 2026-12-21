import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { ads, locations } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { eq } from "drizzle-orm";
import { addDays } from "date-fns";
import { AD_DURATION_DAYS } from "@/types";
import { freeAdSpots } from "@/lib/free-ads";
import { notifyFreeAdToReview } from "@/lib/notifications";

// PATCH /api/ads/[id]/renew — resubmit an expired or cancelled ad for a new run
export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const userId = (session.user as any).id as string;
    const role = (session.user as any).role as string;
    const { id } = await params;

    const [ad] = await db.select({ userId: ads.userId, status: ads.status, title: ads.title, locationId: ads.locationId, storeName: locations.storeName, communityOrg: ads.communityOrg })
      .from(ads).innerJoin(locations, eq(ads.locationId, locations.id)).where(eq(ads.id, id)).limit(1);

    if (!ad) return NextResponse.json({ success: false, error: "Ad not found" }, { status: 404 });
    if (ad.userId !== userId && role !== "admin") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    if (ad.status !== "expired" && ad.status !== "cancelled") {
      return NextResponse.json({ success: false, error: "Only expired or cancelled ads can be renewed" }, { status: 400 });
    }

    if (ad.communityOrg) {
      return NextResponse.json({ success: false, error: "A community ad ends on its event date and can't be renewed. Post a new one for the next event." }, { status: 400 });
    }

    const now = new Date();
    // A store owner's ad at their own store: no payment, straight to review
    const free = ((await freeAdSpots(ad.userId, now)).get(ad.locationId) ?? 0) > 0;
    const paymentStatus = free ? "free" as const : "unpaid" as const;
    await db.update(ads)
      .set({
        status: "pending",
        paymentStatus,
        startedAt: now,
        endedAt: addDays(now, AD_DURATION_DAYS),
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        updatedAt: now,
      })
      .where(eq(ads.id, id));

    if (free) await notifyFreeAdToReview(id, ad.title, ad.storeName);

    return NextResponse.json({ success: true, data: { paymentStatus } });
  } catch (error) {
    console.error("[PATCH /api/ads/[id]/renew]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
