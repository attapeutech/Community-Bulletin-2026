import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { locations, users } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { freeAdSpots } from "@/lib/free-ads";

// GET /api/admin/locations/[id]/owner — for "Post for the store owner": who owns the store, their contact
// defaults and free ads left there. null when the store has no store-owner account (e.g. it's under an admin).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await params;
    const [owner] = await db
      .select({
        id: users.id, name: users.name, email: users.email,
        phone: users.defaultPhone, address: users.defaultAddress, website: users.defaultWebsite,
      })
      .from(locations)
      .innerJoin(users, eq(locations.storeOwnerId, users.id))
      .where(eq(locations.id, id))
      .limit(1);
    const left = owner && (await freeAdSpots(owner.id)).get(id);
    return NextResponse.json({ success: true, data: left === undefined ? null : { ...owner, left } });
  } catch (error) {
    console.error("[GET /api/admin/locations/[id]/owner]", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
