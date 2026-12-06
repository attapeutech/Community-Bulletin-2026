import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { approveFreeAd } from "@/lib/free-ads";

// POST /api/admin/ads/[id]/approve-free — a store owner's ad at their own store goes live without payment
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdmin();
    const { id } = await params;
    const result = await approveFreeAd(id, (session.user as any).id as string);
    if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: result.code });
    const { ad } = result;
    return NextResponse.json({
      success: true,
      data: { status: ad.status, paymentStatus: ad.paymentStatus, startedAt: ad.startedAt, endedAt: ad.endedAt },
    });
  } catch (error: any) {
    console.error("[POST /api/admin/ads/[id]/approve-free]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
