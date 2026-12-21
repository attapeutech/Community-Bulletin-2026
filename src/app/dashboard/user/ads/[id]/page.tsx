import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { ads, adSwaps, locations, users, payments, cities, states, postalCodes, savedAds } from "@/lib/db/schema";
import { and, count, eq } from "drizzle-orm";
import { canSwap } from "@/lib/ad-swaps";
import { freeAdSpots } from "@/lib/free-ads";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import AdImagePreview from "./AdImagePreview";
import AdActions from "./AdActions";
import DeleteTestAdButton from "./DeleteTestAdButton";
import { ShareButton } from "@/components/ui/ShareButton";

const STATUS_COLORS: Record<string, { bg: string; color: string; label: string }> = {
  pending:   { bg: "#fef9c3", color: "#854d0e", label: "Pending Review" },
  approved:  { bg: "#dcfce7", color: "#166534", label: "Approved & Live" },
  denied:    { bg: "#fee2e2", color: "#991b1b", label: "Denied" },
  expired:   { bg: "#f1f5f9", color: "#475569", label: "Expired" },
  cancelled: { bg: "#f1f5f9", color: "#475569", label: "Cancelled" },
};

const PAY_COLORS: Record<string, { bg: string; color: string; label: string }> = {
  unpaid:        { bg: "#fff7ed", color: "#c2410c", label: "Unpaid" },
  paid:          { bg: "#dcfce7", color: "#166534", label: "Paid" },
  refunded:      { bg: "#e0e7ff", color: "#3730a3", label: "Refunded" },
  refund_pending:{ bg: "#fef9c3", color: "#854d0e", label: "Refund Pending" },
  failed:        { bg: "#fee2e2", color: "#991b1b", label: "Payment Failed" },
  free:          { bg: "#e0f2fe", color: "#075985", label: "Free · store owner" },
};

function Badge({ bg, color, label }: { bg: string; color: string; label: string }) {
  return (
    <span style={{ display: "inline-block", padding: "4px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600, background: bg, color }}>
      {label}
    </span>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 16, padding: "12px 0", borderBottom: "1px solid var(--cb-line)", fontSize: 14 }}>
      <div style={{ width: 160, flexShrink: 0, color: "var(--cb-ink-2)", fontSize: 13 }}>{label}</div>
      <div style={{ flex: 1, color: "var(--cb-ink)" }}>{value}</div>
    </div>
  );
}

export default async function AdDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireAuth();
  const userId = (session.user as any).id as string;
  const role = (session.user as any).role as string;

  // Quick auth check before incrementing — just verify ad exists and user has access
  const [quickCheck] = await db
    .select({ userId: ads.userId })
    .from(ads)
    .where(eq(ads.id, id))
    .limit(1);

  if (!quickCheck) notFound();

  if (
    quickCheck.userId !== userId &&
    role !== "approver" &&
    role !== "admin"
  ) {
    redirect("/dashboard");
  }

  // Views count only times the ad was shown on in-store screens, not opens of this page
  const [row] = await db
    .select({
      ad: ads,
      user: { id: users.id, name: users.name, email: users.email },
      location: {
        id: locations.id,
        storeName: locations.storeName,
        slug: locations.slug,
        pricePerRunCents: locations.pricePerRunCents,
        addressLine1: locations.addressLine1,
        addressLine2: locations.addressLine2,
        cityName: cities.name,
        stateCode: states.code,
        postalCode: postalCodes.code,
      },
    })
    .from(ads)
    .innerJoin(users, eq(ads.userId, users.id))
    .innerJoin(locations, eq(ads.locationId, locations.id))
    .innerJoin(cities, eq(locations.cityId, cities.id))
    .innerJoin(states, eq(locations.stateId, states.id))
    .innerJoin(postalCodes, eq(locations.postalCodeId, postalCodes.id))
    .where(eq(ads.id, id))
    .limit(1);

  if (!row) notFound();

  // How many people have saved (hearted) this ad
  const [{ saves }] = await db.select({ saves: count() }).from(savedAds).where(eq(savedAds.adId, id));

  const adPayments = await db
    .select()
    .from(payments)
    .where(eq(payments.adId, id));

  const { ad, location } = row;
  const adStatus = STATUS_COLORS[ad.status] ?? STATUS_COLORS.pending;
  const basePayStatus = PAY_COLORS[ad.paymentStatus] ?? PAY_COLORS.unpaid;
  // Show the amount actually charged for the current run (latest paid payment)
  const latestPaid = [...adPayments]
    .filter(p => p.status === "paid")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const payStatus = ad.paymentStatus === "paid" && latestPaid
    ? { ...basePayStatus, label: `Paid — $${(latestPaid.amountCents / 100).toFixed(2)}` }
    : basePayStatus;

  // A new version of this ad waiting for review, if any
  const [pendingSwap] = await db.select({ title: adSwaps.title }).from(adSwaps)
    .where(and(eq(adSwaps.adId, id), eq(adSwaps.status, "pending"))).limit(1);

  const isOwner = row.user.id === userId;
  const renewFree = (ad.status === "expired" || ad.status === "cancelled")
    && ((await freeAdSpots(ad.userId)).get(ad.locationId) ?? 0) > 0;
  const needsPayment = ad.paymentStatus === "unpaid" && !ad.isTest;

  return (
    <div style={{ maxWidth: 720 }}>
      {/* Breadcrumb */}
      <div style={{ marginBottom: 24, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--cb-ink-2)" }}>
        <Link href="/dashboard/user" style={{ color: "var(--cb-ink-2)", textDecoration: "none" }}>My Ads</Link>
        <span>›</span>
        <span style={{ color: "var(--cb-ink)" }}>{ad.title}</span>
      </div>

      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "Georgia,serif", fontSize: 24, fontWeight: 700, color: "var(--cb-ink)", marginBottom: 8 }}>
            {ad.title}
          </h1>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {ad.isTest ? <Badge bg="#FEF3C7" color="#92400E" label="Test ad" /> : (<><Badge {...adStatus} /><Badge {...payStatus} /></>)}
          </div>
          {ad.isTest && (
            <div style={{ fontSize: 13, color: "var(--cb-ink-2)", marginTop: 8 }}>
              Shows only on preview screens, never on the store TV, and doesn&apos;t count anywhere.
            </div>
          )}
          {pendingSwap && (
            <div style={{ fontSize: 13, color: "#5B21B6", marginTop: 8 }}>
              🔄 New version &ldquo;{pendingSwap.title}&rdquo; is waiting for review. This ad keeps running until then.
            </div>
          )}
        </div>

        {isOwner && needsPayment && (
          <Link
            href={`/ads/${ad.id}/payment`}
            style={{
              display: "inline-block",
              background: "#E8563A",
              color: "#fff",
              padding: "10px 20px",
              borderRadius: 8,
              textDecoration: "none",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            Complete Payment →
          </Link>
        )}
        {ad.status === "approved" && (
          <Link
            href={ad.isTest ? `/display/${location.slug}?preview=brand&ad=${ad.id}` : `/display/${location.slug}?ad=${ad.id}`}
            target="_blank"
            style={{
              display: "inline-block",
              border: "1px solid #4A90C4",
              color: "#4A90C4",
              padding: "9px 18px",
              borderRadius: 8,
              textDecoration: "none",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {ad.isTest ? "View on preview screen ↗" : "View Live Display ↗"}
          </Link>
        )}
        {/* Replace it with a new version for the same business: reviewed, no payment (hidden while one waits) */}
        {isOwner && canSwap(ad) && !pendingSwap && (
          <Link
            href={`/ads/new?swap=${ad.id}`}
            title="Replace this ad with a new one for the same business. Reviewed, no extra payment."
            style={{ display: "inline-block", background: "#1A3A5C", color: "#fff", padding: "10px 18px", borderRadius: 8, textDecoration: "none", fontSize: 14, fontWeight: 600 }}
          >
            Swap ad
          </Link>
        )}
        {/* Share the ad's public page while it's live */}
        {ad.status === "approved" && (ad.paymentStatus === "paid" || ad.paymentStatus === "free") && (
          <ShareButton adId={ad.id} title={ad.title} text={`At ${location.storeName}`} />
        )}
        {ad.isTest ? (role === "admin" && <DeleteTestAdButton adId={ad.id} />) : <AdActions
          adId={ad.id}
          status={ad.status}
          isOwner={isOwner}
          isAdmin={role === "admin"}
          renewPriceCents={location.pricePerRunCents}
          renewFree={renewFree}
        />}
      </div>

      {/* Ad image — display screen style with preview modal */}
      <AdImagePreview
        imageUrl={ad.imageUrl}
        title={ad.title}
        description={ad.description}
        storeName={location.storeName}
        adId={ad.id}
        contactPhone={ad.contactPhone}
        contactAddress={ad.contactAddress}
        contactWebsite={ad.contactWebsite}
        showPhone={ad.showPhone}
        showAddress={ad.showAddress}
        showWebsite={ad.showWebsite}
      />

      {/* Details */}
      <div style={{ background: "var(--cb-surface)", borderRadius: 12, border: "1px solid var(--cb-line)", padding: "0 24px", marginBottom: 24 }}>
        <Row label="Location" value={<>{location.storeName}<br /><span style={{ fontSize: 12, color: "var(--cb-ink-2)" }}>{location.addressLine1}{location.addressLine2 ? `, ${location.addressLine2}` : ""}, {location.cityName}, {location.stateCode} {location.postalCode}</span></>} />
        <Row label="Title" value={ad.title} />
        {ad.description && <Row label="Description" value={ad.description} />}
        {ad.showWebsite && ad.contactWebsite && (
          <Row label="Website" value={<a href={/^https?:\/\//i.test(ad.contactWebsite) ? ad.contactWebsite : `https://${ad.contactWebsite}`} target="_blank" rel="noopener noreferrer" style={{ color: "#4A90C4" }}>{ad.contactWebsite}</a>} />
        )}
        <Row label="Status" value={<Badge {...adStatus} />} />
        <Row label="Payment" value={<Badge {...payStatus} />} />
        <Row
          label="Run dates"
          value={
            ad.status === "approved" && ad.paymentStatus === "free" && !ad.communityOrg
              ? `Since ${new Date(ad.startedAt).toLocaleDateString("en-US", { dateStyle: "long" })}. Keeps running while the store's screen has open spots; paying advertisers come first.`
              : ad.status === "approved"
              ? `${new Date(ad.startedAt).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "America/Los_Angeles" })} – ${new Date(ad.endedAt).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "America/Los_Angeles" })}`
              : "Set upon approval"
          }
        />
        <Row
          label="Submitted"
          value={new Date(ad.createdAt).toLocaleDateString("en-US", { dateStyle: "long" })}
        />
        {ad.reviewNote && (
          <div style={{ padding: "16px 0" }}>
            <div style={{ fontSize: 13, color: "var(--cb-ink-2)", marginBottom: 8 }}>Reviewer note</div>
            <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#991b1b" }}>
              {ad.reviewNote}
            </div>
          </div>
        )}
      </div>

      {/* Analytics */}
      <div style={{ background: "var(--cb-surface)", borderRadius: 12, border: "1px solid var(--cb-line)", padding: "16px 24px", marginBottom: 24 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--cb-ink-2)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 14 }}>
          Ad Performance
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 16 }}>
          <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{ad.viewCount.toLocaleString()}</div>
            <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>Screen views</div>
            <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>times shown on in-store screens</div>
          </div>
          {ad.showWebsite && ad.contactWebsite && (
            <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{ad.websiteClickCount.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>Website visits</div>
              <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>opened your website (QR or link)</div>
            </div>
          )}
          {(ad.qrScanCount > 0 || (ad.showAddress && ad.contactAddress) || (ad.showWebsite && ad.contactWebsite)) && (
            <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{ad.qrScanCount.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>QR scans</div>
              <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>shoppers who scanned the screen</div>
            </div>
          )}
          {ad.showAddress && ad.contactAddress && (
            <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{ad.directionsClickCount.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>Directions</div>
              <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>opened maps to your address</div>
            </div>
          )}
          {ad.showPhone && ad.contactPhone && (
            <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{ad.callClickCount.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>Calls</div>
              <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>tapped Call after scanning</div>
            </div>
          )}
          <div style={{ background: "var(--cb-surface-2)", borderRadius: 10, padding: "14px 18px" }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "var(--cb-ink)" }}>{saves.toLocaleString()}</div>
            <div style={{ fontSize: 12, color: "var(--cb-ink-2)", marginTop: 2 }}>Saves</div>
            <div style={{ fontSize: 11, color: "var(--cb-ink-3)", marginTop: 1 }}>people who hearted this ad</div>
          </div>
        </div>
      </div>

      {/* Payments */}
      {adPayments.length > 0 && (
        <div style={{ background: "var(--cb-surface)", borderRadius: 12, border: "1px solid var(--cb-line)", overflow: "hidden" }}>
          <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--cb-line)" }}>
            <h2 style={{ fontFamily: "Georgia,serif", fontSize: 16, color: "var(--cb-ink)" }}>Payment History</h2>
          </div>
          <div style={{ padding: "0 24px" }}>
            {adPayments.map((pmt) => (
              <div key={pmt.id} style={{ display: "flex", justifyContent: "space-between", padding: "12px 0", borderBottom: "1px solid var(--cb-line)", fontSize: 13 }}>
                <div>
                  <div style={{ fontWeight: 600, color: "var(--cb-ink)", textTransform: "capitalize" }}>{pmt.provider}</div>
                  <div style={{ color: "var(--cb-ink-2)", fontSize: 11 }}>{pmt.providerTxId}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 600, color: "var(--cb-ink)" }}>
                    ${(pmt.amountCents / 100).toFixed(2)} {pmt.currency}
                  </div>
                  <div style={{ color: "var(--cb-ink-2)", fontSize: 11, textTransform: "capitalize" }}>{pmt.status}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
