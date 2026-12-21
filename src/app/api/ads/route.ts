import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { adOrders, ads, demos, locations, users } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { eq, and, gt, inArray } from "drizzle-orm";
import { AD_DURATION_DAYS, MAX_COMMUNITY_ADS_PER_STORE, MAX_FREE_ADS_PER_STORE } from "@/types";
import { addDays } from "date-fns";
import { communityAdCounts, communityEndError, endOfPacificDay, freeAdSpots } from "@/lib/free-ads";
import { notifyFreeAdToReview } from "@/lib/notifications";
import { pushDashboardUpdate } from "@/lib/socket/notify";
import { AD_TEMPLATES, posterFields, saleTemplateSchema, saleTitle } from "@/lib/ad-templates";

const createAdSchema = z.object({
  locationId: z.string().uuid(),
  // Several stores at once: one ad per store, linked by an order and paid in one checkout
  // (locationId is then the first of them). Not for demo ads.
  locationIds: z.array(z.string().uuid()).min(1).max(25).optional(),
  // Poster ads may leave it blank ("Poster ad" is used); other ads need at least 3 characters
  title: z.string().max(120),
  description: z.string().max(500).optional(),
  imageUrl: z.string().url(),
  imageKey: z.string().min(1),
  contactPhone:   z.string().max(30).optional(),
  contactAddress: z.string().max(200).optional(),
  contactWebsite: z.string().max(200).optional(),
  showPhone:   z.boolean().optional(),
  showAddress: z.boolean().optional(),
  showWebsite: z.boolean().optional(),
  showQr: z.boolean().optional(),   // false: no QR on the screen (their flyer has its own)
  // Admin only: a test ad skips payment and review and shows only on display previews (?preview=)
  isTest: z.boolean().optional(),
  // Admin only: a sales demo ad (a test ad shown only on that demo's private link)
  demoId: z.string().uuid().optional(),
  // Admin only: post for the store's owner. The ad is theirs, free, and waits for review like one they posted
  forOwnerId: z.string().uuid().optional(),
  // Admin only: a community ad for a nonprofit, at no charge, until the end of endsOn (Pacific). Waits for review.
  community: z.object({
    org: z.string().trim().min(2, "Enter the organization's name").max(100),
    endsOn: z.string(),   // YYYY-MM-DD
  }).optional(),
  // Built-in template drawn by the screen (the image is then the template's photo)
  template: z.enum(AD_TEMPLATES).optional(),
  templateData: z.unknown().optional(),
});

// POST /api/ads — create a new ad (status=pending, paymentStatus=unpaid; "free" for a store owner at their own store)
export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    let userId = (session.user as any).id as string;   // whose ad it is

    const body = await req.json();
    const data = createAdSchema.parse(body);
    if ((data.isTest || data.demoId) && (session.user as any).role !== "admin") {
      return NextResponse.json({ success: false, error: "Only admins can post test ads" }, { status: 403 });
    }
    if (data.forOwnerId) {
      if ((session.user as any).role !== "admin") {
        return NextResponse.json({ success: false, error: "Only admins can post for a store owner" }, { status: 403 });
      }
      if (data.isTest || data.demoId || (data.locationIds && data.locationIds.length > 1)) {
        return NextResponse.json({ success: false, error: "An ad for a store owner goes to one store, and can't be a test or demo ad" }, { status: 422 });
      }
      userId = data.forOwnerId;
    }
    if (data.community) {
      if ((session.user as any).role !== "admin") {
        return NextResponse.json({ success: false, error: "Only admins can post community ads" }, { status: 403 });
      }
      if (data.isTest || data.demoId || data.forOwnerId) {
        return NextResponse.json({ success: false, error: "A community ad can't also be a test, demo or store-owner ad" }, { status: 422 });
      }
      const dateError = communityEndError(data.community.endsOn);
      if (dateError) return NextResponse.json({ success: false, error: dateError }, { status: 422 });
    }
    // Demo ad: the demo must still be open, and the ad goes on the demo's store until its link expires
    let demo: { id: string; locationId: string; expiresAt: Date } | null = null;
    if (data.demoId) {
      [demo] = await db.select({ id: demos.id, locationId: demos.locationId, expiresAt: demos.expiresAt }).from(demos)
        .where(and(eq(demos.id, data.demoId), gt(demos.expiresAt, new Date()))).limit(1);
      if (!demo) return NextResponse.json({ success: false, error: "This demo has expired or was deleted" }, { status: 404 });
      data.locationId = demo.locationId;
      data.isTest = true;
    }
    // Template ads: check the fields; the title shown elsewhere is built from them ("20% OFF any large pizza")
    let templateData = null;
    if (data.template === "poster") Object.assign(data, posterFields(data));
    else if (data.template !== "sale" && data.title.trim().length < 3) {
      return NextResponse.json({ success: false, error: "Title must be at least 3 characters." }, { status: 422 });
    }
    if (data.template === "sale") {
      const parsedTemplate = saleTemplateSchema.safeParse(data.templateData);
      if (!parsedTemplate.success) {
        return NextResponse.json({ success: false, error: parsedTemplate.error.issues[0]?.message ?? "Template details are incomplete" }, { status: 422 });
      }
      templateData = parsedTemplate.data;
      data.title = saleTitle(templateData).slice(0, 120);
      data.description = templateData.details || undefined;
    }

    // The stores: one, or several for a multi-store order (the order they were picked in, no repeats)
    const storeIds = !demo && data.locationIds && data.locationIds.length > 1
      ? [...new Set(data.locationIds)]
      : [data.locationId];

    // Verify every store exists and is active
    const found = await db
      .select({ id: locations.id, slug: locations.slug, storeName: locations.storeName })
      .from(locations)
      .where(and(inArray(locations.id, storeIds), eq(locations.isActive, true)));
    if (found.length !== storeIds.length) {
      return NextResponse.json(
        { success: false, error: storeIds.length > 1 ? "One of the stores isn't available anymore. Please pick again." : "Location not found or inactive" },
        { status: 404 }
      );
    }
    const slugOf = new Map(found.map((l) => [l.id, l.slug]));
    // A store owner's ad at their own store skips payment, while they have free ads left there
    const freeSpots = data.isTest || data.community ? new Map<string, number>() : await freeAdSpots(userId);
    if (data.community) {
      const used = await communityAdCounts(storeIds);
      const full = found.filter((l) => (used.get(l.id) ?? 0) >= MAX_COMMUNITY_ADS_PER_STORE);
      if (full.length > 0) {
        return NextResponse.json({
          success: false,
          error: `${full.map((l) => l.storeName).join(", ")} already ${full.length > 1 ? "have" : "has"} ${MAX_COMMUNITY_ADS_PER_STORE} community ads running or waiting for review. End one first.`,
        }, { status: 409 });
      }
    }
    if (data.forOwnerId) {
      const left = freeSpots.get(data.locationId);
      if (!left) {
        return NextResponse.json({
          success: false,
          error: left === 0
            ? `The owner is using all ${MAX_FREE_ADS_PER_STORE} free ads at this store. End one first.`
            : "That person isn't this store's owner anymore. Refresh the page and try again.",
        }, { status: 409 });
      }
    }

    const now = new Date();
    const [order] = storeIds.length > 1
      ? await db.insert(adOrders).values({ userId }).returning({ id: adOrders.id })
      : [null];

    const created = await db
      .insert(ads)
      .values(storeIds.map((storeId) => ({
        userId,
        locationId: storeId,
        orderId: order?.id ?? null,
        title: data.title,
        description: data.description ?? null,
        imageUrl: data.imageUrl,
        imageKey: data.imageKey,
        // Test ads are approved straight away but stay unpaid, so every "paid ads" query (store screens,
        // Live Ads, the public ad page, earnings) ignores them; only display previews include them
        status: (data.isTest ? "approved" : "pending") as "approved" | "pending",
        paymentStatus: (data.community || (freeSpots.get(storeId) ?? 0) > 0 ? "free" : "unpaid") as "free" | "unpaid",
        communityOrg: data.community?.org ?? null,
        isTest: data.isTest ?? false,
        demoId: demo?.id ?? null,
        template: data.template ?? null,
        templateData,
        reviewedBy: data.isTest ? userId : null,
        reviewedAt: data.isTest ? now : null,
        startedAt: now,
        endedAt: demo ? demo.expiresAt : data.community ? endOfPacificDay(data.community.endsOn) : addDays(now, AD_DURATION_DAYS),
        displayOrder: 0,
        contactPhone:   data.contactPhone   ?? null,
        contactAddress: data.contactAddress ?? null,
        contactWebsite: data.contactWebsite ?? null,
        showPhone:   data.showPhone   ?? false,
        showAddress: data.showAddress ?? false,
        showWebsite: data.showWebsite ?? false,
        showQr: data.showQr ?? true,
      })))
      .returning();
    // Keep the picked order (the first store leads the payment page)
    created.sort((a, b) => storeIds.indexOf(a.locationId) - storeIds.indexOf(b.locationId));
    const ad = created[0];

    // Sync contact info back to user profile as defaults for next submission
    // (not from a demo ad or one posted for a store owner: those aren't the admin's details)
    const contactUpdate: Record<string, string | null> = {};
    if (data.contactPhone   !== undefined) contactUpdate.defaultPhone   = data.contactPhone   || null;
    if (data.contactAddress !== undefined) contactUpdate.defaultAddress = data.contactAddress || null;
    if (data.contactWebsite !== undefined) contactUpdate.defaultWebsite = data.contactWebsite || null;
    if (!demo && !data.forOwnerId && !data.community && Object.keys(contactUpdate).length > 0) {
      await db.update(users).set(contactUpdate).where(eq(users.id, userId)).catch(console.error);
    }

    // Notify dashboard so admin sees new submission instantly (when socket is up)
    if (!data.isTest) {
      for (const a of created) pushDashboardUpdate({ adId: a.id, status: "pending", locationSlug: slugOf.get(a.locationId)! }).catch(console.error);
    }

    // Free ads go straight to review (paid ones are announced when the payment comes in).
    // Not community ads: the admin who posted one approves it next.
    const free = created.filter((a) => a.paymentStatus === "free" && !a.communityOrg);
    for (const a of free) await notifyFreeAdToReview(a.id, a.title, found.find((l) => l.id === a.locationId)!.storeName);

    // payAdId: where to pay for what isn't free (null = nothing to pay)
    const payAdId = created.find((a) => a.paymentStatus === "unpaid")?.id ?? null;

    // data: the first store's ad (as before), plus the order when several stores were picked
    return NextResponse.json({ success: true, data: { ...ad, orderId: order?.id ?? null, adIds: created.map((a) => a.id), payAdId } }, { status: 201 });
  } catch (error: any) {
    if (error.name === "ZodError") {
      return NextResponse.json(
        { success: false, error: "Validation failed", details: error.errors },
        { status: 422 }
      );
    }
    console.error("[POST /api/ads]", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
