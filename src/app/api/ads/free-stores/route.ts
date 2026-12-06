import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { freeAdSpots } from "@/lib/free-ads";

// GET /api/ads/free-stores — the signed-in store owner's own stores and how many free ads each has left
export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    const spots = await freeAdSpots((session.user as any).id as string);
    return NextResponse.json({ success: true, data: Object.fromEntries(spots) });
  } catch (error: any) {
    console.error("[GET /api/ads/free-stores]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
