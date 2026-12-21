"use client";

import { useState, useCallback, useEffect } from "react";
import { useDashboardSocket } from "@/lib/socket/client";
import { Check, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { SaleTemplate } from "@/components/display/templates/SaleTemplate";
import { PosterSlide } from "@/components/display/PosterSlide";
import { hasQr, qrCaption, qrLabel, qrOffer, showsQr } from "@/lib/ad-templates";
import { readSaleData } from "@/lib/ad-templates";
import { LOCAL_AD_RADIUS_MILES } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";

type Ad = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  template?: string | null;      // "sale" = drawn by the screen from templateData
  templateData?: unknown;
  showQr?: boolean;
  status: string;
  paymentStatus: string;
  communityOrg?: string | null;   // a community ad (no charge) for this nonprofit
  endedAt?: string;
  createdAt: string;
  contactPhone:   string | null;
  contactAddress: string | null;
  contactWebsite: string | null;
  showPhone:   boolean;
  showAddress: boolean;
  showWebsite: boolean;
  user: { id: string; name: string; email: string };
  location: { id: string; storeName: string; slug: string; addressLine1: string; addressLine2: string | null; cityName: string; stateCode: string; postalCode: string };
  // An ad swap: a new version of this running paid ad (id is then the swap's id)
  swap?: { adId: string; title: string; imageUrl: string; endedAt: string };
};

const fmtLong = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "long" });

export default function ApproverQueueClient({ initialAds }: { initialAds: Ad[] }) {
  const [queue, setQueue] = useState<Ad[]>(initialAds);
  const [selected, setSelected] = useState<Ad | null>(null);
  const [mode, setMode] = useState<"approve" | "deny" | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [previewAd, setPreviewAd] = useState<Ad | null>(null);

  // Close preview on Escape
  useEffect(() => {
    if (!previewAd) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setPreviewAd(null); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [previewAd]);

  const showToast = (msg: string, ok: boolean) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  // Live updates via Socket.io
  const onAdStatusChanged = useCallback(
    (payload: { adId: string; status: string }) => {
      if (payload.status !== "pending") {
        setQueue((prev) => prev.filter((a) => a.id !== payload.adId));
        if (selected?.id === payload.adId) {
          setSelected(null);
          setMode(null);
        }
      }
    },
    [selected]
  );
  useDashboardSocket(onAdStatusChanged);

  // Refresh queue from server (called after action)
  const refreshQueue = useCallback(async () => {
    try {
      const res = await fetch("/api/ads/pending");
      const json = await res.json();
      if (json.success) setQueue(json.data);
    } catch { /* ignore */ }
  }, []);

  const handleApprove = async () => {
    if (!selected) return;
    setLoading(true);
    try {
      const res = selected.swap
        ? await fetch(`/api/ad-swaps/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approve" }) })
        : await fetch(`/api/ads/${selected.id}/approve`, { method: "PATCH" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      showToast(selected.swap ? `"${selected.title}" swapped in and live!` : `"${selected.title}" approved and live!`, true);
      setQueue((prev) => prev.filter((a) => a.id !== selected.id));
      setSelected(null);
      setMode(null);
    } catch (e: any) {
      showToast(e.message || "Approval failed", false);
    } finally {
      setLoading(false);
    }
  };

  const handleDeny = async () => {
    if (!selected || !reviewNote.trim()) return;
    if (reviewNote.trim().length < 10) {
      showToast("Review note must be at least 10 characters", false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(selected.swap ? `/api/ad-swaps/${selected.id}` : `/api/ads/${selected.id}/deny`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selected.swap ? { action: "deny", reviewNote: reviewNote.trim() } : { reviewNote: reviewNote.trim() }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      showToast(selected.swap ? `Swap denied. "${selected.swap.title}" keeps running.` : selected.paymentStatus === "free" ? `"${selected.title}" denied.` : `"${selected.title}" denied. Refund initiated.`, true);
      setQueue((prev) => prev.filter((a) => a.id !== selected.id));
      setSelected(null);
      setMode(null);
      setReviewNote("");
    } catch (e: any) {
      showToast(e.message || "Denial failed", false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {/* Toast */}
      {toast && (
        <Alert
          className={cn(
            "fixed top-6 right-6 z-[9999] w-auto max-w-[380px] shadow-lg border-0 text-white",
            toast.ok ? "bg-green-800" : "bg-red-800"
          )}
        >
          <AlertDescription className="text-white font-medium">{toast.msg}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center justify-between mb-1.5">
        <h1 className="font-serif text-[26px] font-bold text-[#1A3A5C]">
          Review Ads
        </h1>
        <div className="text-[13px] text-[#4A6B82]">
          {queue.length} ad{queue.length !== 1 ? "s" : ""} awaiting review
        </div>
      </div>
      <p className="text-[#4A6B82] text-sm mb-4">
        Ads appear here once they&apos;re paid, or right away for a store owner&apos;s free ad. Review image, title, and content before approving.
      </p>

      {/* How ad swaps work, closed by default */}
      <details className="mb-8 rounded-xl border border-[#D8E4EE] bg-[#F7F9FC] px-4 py-3 text-[13px] text-[#4A6B82] leading-relaxed">
        <summary className="cursor-pointer font-semibold text-[14px] text-[#1A3A5C]">How ad swaps work</summary>
        <ul className="list-disc pl-5 mt-2 mb-0 flex flex-col gap-1">
          <li>A <b className="text-[#1A3A5C]">Swap</b> is a new version of an ad that&apos;s already paid and running (e.g. the advertiser sold the car and wants to show the next one). There&apos;s no new payment.</li>
          <li>The box above the preview shows the ad it replaces and its end date. The current ad keeps playing on the screen while you review.</li>
          <li>Check it like any ad, and also that it&apos;s for the <b className="text-[#1A3A5C]">same business</b>. A different business must post (and pay for) its own ad: deny with the &ldquo;Different business&rdquo; reason.</li>
          <li><b className="text-[#1A3A5C]">Approve:</b> the new version replaces the ad on the screen right away, until the same end date. Payment, store owner earnings, QR link and view counts stay with the ad.</li>
          <li><b className="text-[#1A3A5C]">Deny:</b> no refund (nothing new was paid). The current ad keeps running, and the advertiser gets your note by email and in My Ads and can send another version.</li>
          <li>Advertisers can swap as often as they like, one at a time, and can withdraw a swap before it&apos;s reviewed. If an ad is ended or cancelled, its waiting swap drops off this list.</li>
        </ul>
      </details>

      {queue.length === 0 ? (
        <Card className="rounded-xl border-[#D8E4EE]">
          <CardContent className="py-12 text-center">
            <div className="text-[40px] mb-3">✅</div>
            <h2 className="font-serif text-[18px] text-[#1A3A5C] mb-2">All caught up!</h2>
            <p className="text-[#4A6B82] text-sm">No ads are currently pending review.</p>
          </CardContent>
        </Card>
      ) : (
        <div className={cn("grid gap-4 sm:gap-6", selected ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1")}>
          {/* Queue list */}
          <div className="flex flex-col gap-3">
            {queue.map((ad) => (
              <button
                key={ad.id}
                onClick={() => { setSelected(ad); setMode(null); setReviewNote(""); }}
                className={cn(
                  "w-full text-left flex gap-3.5 items-start p-4 rounded-xl border cursor-pointer transition-colors",
                  selected?.id === ad.id
                    ? "bg-blue-50 border-2 border-[#4A90C4]"
                    : "bg-white border border-[#D8E4EE] hover:border-[#4A90C4]"
                )}
              >
                <img
                  src={ad.imageUrl}
                  alt={ad.title}
                  className="w-20 h-14 object-cover rounded-md shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-[#1A3A5C] mb-0.5">
                    {ad.swap && <span className="mr-1.5 align-middle text-[10px] font-bold uppercase tracking-wide border rounded-full px-2 py-0.5 bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-200 dark:border-violet-400/30">Swap</span>}
                    {ad.title}
                  </div>
                  <div className="text-xs text-[#4A6B82]">{ad.location.storeName}</div>
                  <div className="text-[11px] text-[#5B7D96] mt-1">
                    By {ad.user.name} · {new Date(ad.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Detail panel */}
          {selected && (
            <div className="bg-white rounded-xl border border-[#D8E4EE] p-6 sticky top-6">
              {/* Ad preview: template ads as the screen will draw them */}
              {selected.template === "sale" ? (
                <div className="relative w-full mb-4 rounded-lg overflow-hidden" style={{ aspectRatio: "16 / 9" }}>
                  <SaleTemplate
                    key={selected.id}
                    data={readSaleData(selected.templateData)}
                    photoUrl={selected.imageUrl}
                    qrValue={showsQr(selected) ? (selected.contactWebsite || selected.contactAddress || "directions") : null}
                    qrLabel={qrLabel(qrOffer(selected))}
                    address={selected.showAddress ? selected.contactAddress : null}
                    phone={selected.showPhone ? selected.contactPhone : null}
                    website={selected.showWebsite ? selected.contactWebsite : null}
                    play
                  />
                </div>
              ) : selected.template === "poster" ? (
                /* Own design: full-screen poster, website as a corner QR code (as on the store screen) */
                <div className="relative w-full mb-4 rounded-lg overflow-hidden" style={{ aspectRatio: "16 / 9" }}>
                  <PosterSlide
                    imageUrl={selected.imageUrl}
                    title={selected.title}
                    qrValue={showsQr(selected) ? (selected.contactWebsite || selected.contactAddress || "directions") : null}
                    qrLabel={qrCaption(qrOffer(selected))}
                    compact
                  />
                </div>
              ) : (
              <div
                className="relative cursor-pointer group mb-4"
                onClick={() => setPreviewAd(selected)}
              >
                <img
                  src={selected.imageUrl}
                  alt={selected.title}
                  className="w-full max-h-[220px] object-cover rounded-lg"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 rounded-lg transition-colors flex items-center justify-center">
                  <span className="opacity-0 group-hover:opacity-100 text-white text-sm font-semibold bg-black/60 px-3 py-1.5 rounded-full transition-opacity">
                    ⛶ Preview on display screen
                  </span>
                </div>
              </div>
              )}

              {/* Ad swap: what it replaces (already paid; the current ad keeps running until approved) */}
              {selected.swap && (
                <div className="flex gap-3 items-center mb-4 p-3 rounded-lg border border-violet-200 bg-violet-50 dark:bg-violet-500/10 dark:border-violet-400/30">
                  <img src={selected.swap.imageUrl} alt="" className="w-16 h-11 object-cover rounded shrink-0" />
                  <div className="text-xs text-violet-900 dark:text-violet-100 leading-relaxed">
                    <div className="font-bold uppercase tracking-wide text-[10px]">Swap · replaces the running ad</div>
                    <div>&ldquo;{selected.swap.title}&rdquo; · already paid · runs until {fmtLong(selected.swap.endedAt)}</div>
                    <div>Must be for the same business.</div>
                  </div>
                </div>
              )}

              <h3 className="font-serif text-[18px] text-[#1A3A5C] mb-1">{selected.title}</h3>
              {selected.description && (
                <p className="text-[13px] text-[#4A6B82] mb-3">{selected.description}</p>
              )}

              <Separator className="mb-4" />

              <div className="grid gap-1.5 text-xs mb-5">
                <div><span className="text-[#5B7D96]">Location: </span>{selected.location.storeName}</div>
                <div><span className="text-[#5B7D96]">Address: </span>{selected.location.addressLine1}{selected.location.addressLine2 ? `, ${selected.location.addressLine2}` : ""}, {selected.location.cityName}, {selected.location.stateCode} {selected.location.postalCode}</div>
                <div><span className="text-[#5B7D96]">Submitted by: </span>{selected.user.name} ({selected.user.email})</div>
                {selected.paymentStatus === "free" && (selected.communityOrg
                  ? <div><span className="text-[#5B7D96]">Payment: </span><b className="text-teal-800">Community ad · no charge</b> for {selected.communityOrg}, until {selected.endedAt ? fmtLong(selected.endedAt) : "its end date"}</div>
                  : <div><span className="text-[#5B7D96]">Payment: </span><b className="text-sky-800">Free · store owner</b> (their own store)</div>)}
                <div>
                  <span className="text-[#5B7D96]">Submitted: </span>
                  {new Date(selected.createdAt).toLocaleDateString("en-US", { dateStyle: "long" })}
                </div>
              </div>

              {/* Quick-view display screen */}
              <a
                href={`/display/${selected.location.slug}`}
                target="_blank"
                className="text-xs text-[#4A90C4] no-underline inline-block mb-5"
              >
                Preview display screen ↗
              </a>

              {/* Action buttons */}
              {!mode && (
                <div className="flex gap-3">
                  <Button
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white h-10 text-sm font-semibold"
                    onClick={() => setMode("approve")}
                  >
                    <Check className="w-4 h-4 mr-1.5" />
                    Approve
                  </Button>
                  <Button
                    className="flex-1 bg-red-600 hover:bg-red-700 text-white h-10 text-sm font-semibold"
                    onClick={() => setMode("deny")}
                  >
                    <X className="w-4 h-4 mr-1.5" />
                    Deny
                  </Button>
                </div>
              )}

              {/* Confirm approve */}
              {mode === "approve" && (
                <div className="bg-green-50 border border-green-300 rounded-lg p-4">
                  <p className="text-[13px] text-green-800 mb-3">
                    {selected.swap
                      ? `This version replaces "${selected.swap.title}" on the screen right away. It still ends ${fmtLong(selected.swap.endedAt)}; no payment. The advertiser will be notified.`
                      : selected.communityOrg
                      ? `This community ad will go live immediately until ${selected.endedAt ? fmtLong(selected.endedAt) : "its end date"}, in spots paying advertisers haven't taken. No charge.`
                      : selected.paymentStatus === "free"
                      ? "This ad will go live immediately and keep running while the store has open spots. The store owner will be notified."
                      : "This ad will go live immediately for 4 weeks (28 days). The advertiser will be notified."}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 bg-green-600 hover:bg-green-700 text-white h-10 text-sm font-semibold"
                      onClick={handleApprove}
                      disabled={loading}
                    >
                      {loading ? "Approving…" : "Confirm Approve"}
                    </Button>
                    <Button
                      variant="outline"
                      className="bg-[#E8EFF6] text-[#1A3A5C] border-0 h-10 text-sm hover:bg-[#D8E4EE]"
                      onClick={() => setMode(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {/* Deny form */}
              {mode === "deny" && (
                <div className="bg-red-50 border border-red-300 rounded-lg p-4">
                  <label className="block text-[13px] font-semibold text-red-800 mb-1.5">
                    Reason for denial *
                  </label>
                  {/* One-tap reasons; the text can still be edited before denying */}
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      ...(selected.swap ? ["A swap must advertise the same business as the original ad. For a different business, please post a new ad."] : []),
                      `This business is too far from this store. Screens are for local businesses within about ${LOCAL_AD_RADIUS_MILES} miles; please choose a store closer to your business.`,
                      "The image is too low in resolution to display clearly. Please upload a sharper image (1920×1080 recommended).",
                      "The ad doesn't meet our content guidelines.",
                    ].map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setReviewNote(r)}
                        className="text-[11px] font-semibold text-red-800 bg-white border border-red-300 rounded-full px-2.5 py-0.5 hover:bg-red-100"
                      >
                        {[...(selected.swap ? ["Different business"] : []), "Too far from store", "Low-resolution image", "Content guidelines"][i]}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Explain why the ad is not approved (visible to advertiser)…"
                    rows={3}
                    className="w-full px-3 py-2 border border-red-300 rounded-md text-[13px] resize-y mb-3 box-border bg-white focus:outline-none focus:ring-1 focus:ring-red-400"
                  />
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 bg-red-600 hover:bg-red-700 text-white h-10 text-sm font-semibold disabled:opacity-70"
                      onClick={handleDeny}
                      disabled={loading || reviewNote.trim().length < 10}
                    >
                      {loading ? "Denying…" : selected.swap ? "Confirm Deny (current ad keeps running)" : selected.paymentStatus === "free" ? "Confirm Deny" : "Confirm Deny & Refund"}
                    </Button>
                    <Button
                      variant="outline"
                      className="bg-[#E8EFF6] text-[#1A3A5C] border-0 h-10 text-sm hover:bg-[#D8E4EE]"
                      onClick={() => { setMode(null); setReviewNote(""); }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Display screen preview modal */}
      {previewAd && (() => {
        const hasSplit = !!(previewAd.contactPhone || previewAd.contactAddress || previewAd.contactWebsite);
        const len = previewAd.title.length;
        const titleSize = len <= 20 ? "clamp(28px, 4vw, 58px)" : len <= 40 ? "clamp(20px, 2.8vw, 42px)" : "clamp(15px, 2vw, 30px)";
        return (
          <div
            onClick={() => setPreviewAd(null)}
            style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(90vw, 1100px)", height: "min(56vw, 620px)",
                background: "#0A1A2E", borderRadius: 12, overflow: "hidden",
                position: "relative", display: "flex",
                boxShadow: "0 0 0 8px #1a1a1a, 0 0 0 12px #333, 0 24px 48px rgba(0,0,0,0.8)",
              }}
            >
              {hasSplit ? (
                <>
                  <div style={{ width: "42%", background: "#0A1A2E", display: "flex", flexDirection: "column", justifyContent: "center", padding: "clamp(20px, 4vw, 52px)", position: "relative", flexShrink: 0, borderRight: "1px solid rgba(74,144,196,0.15)" }}>
                    <div style={{ fontFamily: "Georgia,serif", fontSize: titleSize, fontWeight: 700, color: "#fff", lineHeight: 1.15, marginBottom: "clamp(10px, 1.5vw, 20px)" }}>{previewAd.title}</div>
                    {previewAd.description && <div style={{ fontSize: "clamp(11px, 1.2vw, 17px)", color: "rgba(255,255,255,0.65)", lineHeight: 1.6, marginBottom: "clamp(12px, 1.8vw, 24px)" }}>{previewAd.description}</div>}
                    {(previewAd.showPhone || previewAd.showAddress || previewAd.showWebsite) && (
                      <>
                        <div style={{ width: 40, height: 3, background: "#E8563A", borderRadius: 2, marginBottom: "clamp(8px, 1.2vw, 16px)" }} />
                        <div style={{ fontSize: "clamp(9px, 0.8vw, 11px)", fontWeight: 700, letterSpacing: "0.12em", color: "rgba(255,255,255,0.4)", textTransform: "uppercase", marginBottom: "clamp(8px, 1vw, 14px)" }}>Contact Info</div>
                      </>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: "clamp(8px, 1vw, 14px)" }}>
                      {previewAd.showPhone   && previewAd.contactPhone   && <div style={{ fontSize: "clamp(12px, 1.3vw, 18px)", color: "#fff",     fontWeight: 600 }}>📞 {previewAd.contactPhone}</div>}
                      {previewAd.showAddress && previewAd.contactAddress && <div style={{ fontSize: "clamp(12px, 1.3vw, 18px)", color: "#fff",     fontWeight: 600 }}>📍 {previewAd.contactAddress}</div>}
                      {previewAd.showWebsite && previewAd.contactWebsite && <div style={{ fontSize: "clamp(12px, 1.3vw, 18px)", color: "#4A90C4", fontWeight: 600 }}>🌐 {previewAd.contactWebsite}</div>}
                    </div>
                  </div>
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <img src={previewAd.imageUrl} alt={previewAd.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                  </div>
                  <div style={{ position: "absolute", bottom: 12, right: 20, fontSize: "clamp(10px, 0.9vw, 13px)", color: "rgba(255,255,255,0.35)" }}>
                    Ad #{previewAd.id.slice(-6).toUpperCase()}
                  </div>
                </>
              ) : (
                <>
                  <img src={previewAd.imageUrl} alt={previewAd.title} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(10,26,46,0.75) 0%, transparent 18%)" }} />
                  <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "16px 32px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: "clamp(11px, 1.4vw, 18px)", color: "rgba(255,255,255,0.9)", fontWeight: 500 }}>{previewAd.location.storeName}</span>
                    <span style={{ fontSize: "clamp(10px, 1.2vw, 15px)", color: "rgba(255,255,255,0.6)", whiteSpace: "nowrap", marginLeft: 24 }}>Ad #{previewAd.id.slice(-6).toUpperCase()}</span>
                  </div>
                </>
              )}
            </div>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, marginTop: 20 }}>
              This is how the ad will appear on the display screen · Click anywhere or press Esc to close
            </p>
          </div>
        );
      })()}
    </div>
  );
}
