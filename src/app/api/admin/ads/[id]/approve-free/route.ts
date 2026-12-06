import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { cities, locations, postalCodes, states, users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { approveFreeAd } from "@/lib/free-ads";
import { notifyAdApproved } from "@/lib/notifications";
import { sendAdApprovedEmail } from "@/lib/email/templates";
import { formatLocationLabel } from "@/lib/location-label";
import { pushDashboardUpdate, pushDisplayRefresh } from "@/lib/socket/notify";

// POST /api/admin/ads/[id]/approve-free — a store owner's ad at their own store goes live without payment
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdmin();
    const { id } = await params;
    const result = await approveFreeAd(id, (session.user as any).id as string);
    if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: result.code });
    const { ad } = result;

    const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, ad.userId)).limit(1);
    const [location] = await db
      .select({
        storeName: locations.storeName, storeNumber: locations.storeNumber, slug: locations.slug,
        addressLine1: locations.addressLine1, cityName: cities.name, stateCode: states.code, postalCode: postalCodes.code,
      })
      .from(locations)
      .innerJoin(cities, eq(locations.cityId, cities.id))
      .innerJoin(states, eq(locations.stateId, states.id))
      .innerJoin(postalCodes, eq(locations.postalCodeId, postalCodes.id))
      .where(eq(locations.id, ad.locationId))
      .limit(1);

    pushDisplayRefresh(location.slug).catch(console.error);
    pushDashboardUpdate({ adId: id, status: "approved", locationSlug: location.slug }).catch(console.error);

    // The ad is already live: a notice that fails to send mustn't report the approval as failed
    try {
      await notifyAdApproved(id, ad.userId, ad.title, ad.endedAt, { free: true });
      const email = await sendAdApprovedEmail({
        to: user.email,
        userName: user.name,
        adTitle: ad.title,
        locationName: formatLocationLabel(location),
        locationSlug: location.slug,
        adId: id,
        startedAt: ad.startedAt.toLocaleDateString("en-US", { dateStyle: "long" }),
        endedAt: ad.endedAt.toLocaleDateString("en-US", { dateStyle: "long" }),
        free: true,
      });
      if (!email.success) console.error("[approve-free] approval email failed", email.error);
    } catch (err) {
      console.error("[approve-free] notice failed", err);
    }

    return NextResponse.json({
      success: true,
      data: { status: ad.status, paymentStatus: ad.paymentStatus, startedAt: ad.startedAt, endedAt: ad.endedAt },
    });
  } catch (error: any) {
    console.error("[POST /api/admin/ads/[id]/approve-free]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
