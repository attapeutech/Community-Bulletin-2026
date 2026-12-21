import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { ads, users, locations, payments } from "@/lib/db/schema";
import { eq, and, desc, count, sum, sql } from "drizzle-orm";
import { loadCbRevenue, sumCbRevenue } from "@/lib/cb-revenue";
import { listedAd } from "@/lib/ad-filters";
import AdminPanelClient from "./AdminPanelClient";

export default async function AdminDashboard() {
  const session = await requireAdmin();
  const currentUserId = (session.user as any).id as string;

  // Sales work in progress (demo ads, unpaid proposal copies) is left out of the panel
  // (the same as /api/admin/ads, which the panel's refresh uses)
  const notDemo = listedAd;

  // Fetch stats
  const [
    totalAdsRow,
    pendingAdsRow,
    approvedAdsRow,
    deniedAdsRow,
    totalUsersRow,
    totalLocationsRow,
    revenueRow,
    viewsRow,
    clicksRow,
  ] = await Promise.all([
    db.select({ count: count() }).from(ads).where(notDemo),
    db.select({ count: count() }).from(ads).where(and(eq(ads.status, "pending"), notDemo)),
    db.select({ count: count() }).from(ads).where(and(eq(ads.status, "approved"), eq(ads.isTest, false))),
    db.select({ count: count() }).from(ads).where(and(eq(ads.status, "denied"), notDemo)),
    db.select({ count: count() }).from(users),
    db.select({ count: count() }).from(locations),
    db.select({ total: sql<number>`sum(${payments.amountCents} - ${payments.taxCents})` })  // revenue excludes sales tax
      .from(payments).where(eq(payments.status, "paid")),
    db.select({ total: sum(ads.viewCount) }).from(ads).where(notDemo),
    db.select({ total: sum(ads.websiteClickCount) }).from(ads).where(notDemo),
  ]);

  const stats = {
    totalAds: totalAdsRow[0].count,
    pendingAds: pendingAdsRow[0].count,
    approvedAds: approvedAdsRow[0].count,
    deniedAds: deniedAdsRow[0].count,
    totalUsers: totalUsersRow[0].count,
    totalLocations: totalLocationsRow[0].count,
    totalRevenueCents: Number(revenueRow[0].total ?? 0),
    // What CB keeps after store shares, Stripe and sales tax (Revenue page)
    cbKeepsCents: sumCbRevenue(await loadCbRevenue()).keepsCents,
    totalViews: Number(viewsRow[0].total ?? 0),
    totalWebsiteClicks: Number(clicksRow[0].total ?? 0),
  };

  // Fetch all users
  const allUsers = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      emailVerified: users.emailVerified,
      twoFactorEnabled: users.twoFactorEnabled,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      lastLogoutAt: users.lastLogoutAt,
      banned: users.banned,
      banReason: users.banReason,
    })
    .from(users)
    .orderBy(desc(users.createdAt));

  // Fetch all ads with user + location
  const allAds = await db
    .select({
      id: ads.id,
      title: ads.title,
      description: ads.description,
      imageUrl: ads.imageUrl,
      status: ads.status,
      paymentStatus: ads.paymentStatus,
      communityOrg: ads.communityOrg,
      reviewNote: ads.reviewNote,
      startedAt: ads.startedAt,
      endedAt: ads.endedAt,
      createdAt: ads.createdAt,
      contactPhone: ads.contactPhone,
      contactAddress: ads.contactAddress,
      contactWebsite: ads.contactWebsite,
      showPhone: ads.showPhone,
      showAddress: ads.showAddress,
      showWebsite: ads.showWebsite,
      viewCount: ads.viewCount,
      websiteClickCount: ads.websiteClickCount,
      qrScanCount: ads.qrScanCount,
      directionsClickCount: ads.directionsClickCount,
      callClickCount: ads.callClickCount,
      user: { id: users.id, name: users.name, email: users.email, phone: users.defaultPhone, role: users.role },
      location: { id: locations.id, storeName: locations.storeName, storeNumber: locations.storeNumber, slug: locations.slug, storeOwnerId: locations.storeOwnerId },
    })
    .from(ads)
    .innerJoin(users, eq(ads.userId, users.id))
    .innerJoin(locations, eq(ads.locationId, locations.id))
    .where(notDemo)
    .orderBy(desc(ads.createdAt))
    .limit(300);

  // Serialize dates
  const serializedUsers = allUsers.map(u => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    lastLogoutAt: u.lastLogoutAt?.toISOString() ?? null,
  }));

  const serializedAds = allAds.map(a => ({
    ...a,
    startedAt: a.startedAt.toISOString(),
    endedAt: a.endedAt.toISOString(),
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <AdminPanelClient
      initialStats={stats}
      initialUsers={serializedUsers}
      initialAds={serializedAds}
      currentUserId={currentUserId}
    />
  );
}
