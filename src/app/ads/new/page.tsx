"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Home } from "lucide-react";
import { LOCAL_AD_RADIUS_MILES, MAX_FREE_ADS_PER_STORE, MAX_COMMUNITY_ADS_PER_STORE, MAX_COMMUNITY_AD_DAYS } from "@/types";
import { PosterSlide } from "@/components/display/PosterSlide";
import { SaleTemplate } from "@/components/display/templates/SaleTemplate";
import { EMPTY_SALE, POSTER_TITLE, SALE_LIMITS, hasQr, qrCaption, qrLabel, qrOffer, readSaleData, saleTemplateSchema, saleTitle, type SaleTemplateData } from "@/lib/ad-templates";
import { useRouter } from "next/navigation";
import { useDropzone, type FileRejection } from "react-dropzone";
import { costPerThousandCents, formatCostPerThousand, formatShoppers } from "@/lib/traffic";
import { formatTaxRate, taxCentsFor } from "@/lib/sales-tax";

// ─── Types ───────────────────────────────────────────────────────────────────
type Location = {
  id: string;
  storeName: string;
  storeNumber?: string | null;
  pricePerRunCents: number;
  taxRateBps?: number | null;     // the store's sales tax (added at checkout)
  taxAreaName?: string | null;
  dailyCustomers?: number | null;
  slug: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: { name: string };
  state: { code: string };
  postalCode: { code: string };
};

type Contact = { phone?: string | null; address?: string | null; website?: string | null };
type StoreOwner = Contact & { id: string; name: string; email: string; left: number; storeId: string };

type Step = 1 | 2 | 3 | 4;

/** "~500 shoppers a day · $28.57 per 1,000 shoppers" (store-reported traffic) */
function ShopperReach({ loc }: { loc: Location }) {
  const cpm = costPerThousandCents(loc.pricePerRunCents, loc.dailyCustomers);
  return (
    <div style={{ fontSize: 12, color: "#15803D", fontWeight: 600, marginTop: 3 }}>
      ~{formatShoppers(loc.dailyCustomers!)} shoppers a day
      {cpm !== null && <span style={{ color: "#4A6B82", fontWeight: 400 }}> · {formatCostPerThousand(cpm)} per 1,000 shoppers</span>}
    </div>
  );
}

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}
/** Always with cents ("$10.50", "$110.50"): tax amounts and totals */
function formatCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function StoreNumber({ value }: { value: string }) {
  return (
    <span style={{ color: "#E8563A", fontWeight: 600, marginLeft: 6 }}>
      · Store #{value.replace(/^#/, "")}
    </span>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const ACCENT = "#1A3A5C";
const RED = "#E8563A";

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: ACCENT, marginBottom: 6 }}>
      {children}
    </label>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      style={{
        width: "100%",
        padding: "10px 14px",
        border: "1px solid #D8E4EE",
        borderRadius: 8,
        fontSize: 14,
        color: "#1A3A5C",
        background: "#fff",
        outline: "none",
        boxSizing: "border-box",
        ...props.style,
      }}
    />
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <div onClick={() => onChange(!checked)} style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer", userSelect: "none" }}>
      <div style={{
        width: 36, height: 20, borderRadius: 10,
        background: checked ? ACCENT : "#D8E4EE",
        position: "relative", transition: "background 0.2s", flexShrink: 0,
      }}>
        <div style={{
          position: "absolute", top: 2, left: checked ? 16 : 2,
          width: 16, height: 16, borderRadius: "50%",
          background: "#fff", transition: "left 0.2s",
          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        }} />
      </div>
      <span style={{ fontSize: 12, color: checked ? ACCENT : "#4A6B82", fontWeight: checked ? 600 : 400 }}>
        {label}
      </span>
    </div>
  );
}

function Btn({
  children,
  onClick,
  disabled,
  secondary,
  type,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  secondary?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type ?? "button"}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "10px 24px",
        borderRadius: 8,
        border: "none",
        cursor: disabled ? "not-allowed" : "pointer",
        fontSize: 14,
        fontWeight: 600,
        background: secondary ? "#E8EFF6" : ACCENT,
        color: secondary ? ACCENT : "#fff",
        opacity: disabled ? 0.6 : 1,
        transition: "opacity 0.15s",
      }}
    >
      {children}
    </button>
  );
}

// ─── Step indicator ───────────────────────────────────────────────────────────
// The image is added on the Details step, so there's no separate image step
const STEPS: { label: string; step: Step }[] = [
  { label: "Location", step: 1 }, { label: "Details & image", step: 2 }, { label: "Review", step: 4 },
];

function StepBar({ current }: { current: Step }) {
  const steps = STEPS;
  return (
    <div style={{ display: "flex", gap: 0, marginBottom: 32 }}>
      {steps.map(({ label, step }, i) => {
        const num = i + 1;
        const done = current > step;
        const active = current === step;
        return (
          <div key={label} style={{ flex: 1, display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1 }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                background: done ? "#16a34a" : active ? ACCENT : "#D8E4EE",
                color: done || active ? "#fff" : "#4A6B82",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 13, fontWeight: 700,
              }}>
                {done ? "✓" : num}
              </div>
              <div style={{ fontSize: 11, marginTop: 4, color: active ? ACCENT : "#4A6B82", fontWeight: active ? 600 : 400 }}>
                {label}
              </div>
            </div>
            {i < steps.length - 1 && (
              <div style={{ flex: 1, height: 2, background: done ? "#16a34a" : "#D8E4EE", marginBottom: 20 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

const IMAGE_ACCEPT = { "image/jpeg": [], "image/png": [], "image/webp": [] };
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Best image size for the store screens. A finished design is shown whole on a landscape TV; the Sale
 * template crops its photo to a tall area on the right (46% of the width, see SaleTemplate).
 * show: "both" before a design is chosen (step 1)
 */
function ImageSizeGuide({ show }: { show: "both" | "own" | "template" }) {
  const line = (shape: { w: number; h: number }, title: string, size: string, note: string) => (
    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
      <div style={{ width: 36, flexShrink: 0, display: "grid", placeItems: "center" }} aria-hidden="true">
        <div style={{ width: shape.w, height: shape.h, border: "2px solid #4A90C4", borderRadius: 3, background: "#fff" }} />
      </div>
      <div style={{ fontSize: 12, color: "#4A6B82", lineHeight: 1.45 }}>
        <div style={{ fontSize: 13, color: "#1A3A5C" }}>{title}: <strong style={{ whiteSpace: "nowrap" }}>{size}</strong></div>
        {note}
      </div>
    </div>
  );
  return (
    <div style={{ background: "#F0F7FF", border: "1px solid #C9DFF2", borderRadius: 10, padding: "12px 14px", marginTop: 12, display: "grid", gap: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#1A3A5C" }}>📐 Best image size</div>
      {show !== "template" && line({ w: 36, h: 20 }, "Your own flyer or design", "1920 × 1080 px", "Landscape (16:9), like a TV. Other shapes still show in full, with a blurred background filling the sides.")}
      {show !== "own" && line({ w: 22, h: 27 }, "Photo for our Sale template", "1080 × 1350 px", "Portrait (4:5). Keep the subject in the middle; the edges may be trimmed.")}
      <div style={{ fontSize: 11, color: "#4A6B82" }}>JPEG, PNG or WebP, up to 10 MB</div>
    </div>
  );
}

/**
 * Wraps the screen preview so it doubles as the image upload: click to browse or drop an image on it.
 * Each preview has its own dropzone (the desktop panel and the phone preview are both mounted).
 */
function PreviewDropTarget({ onDrop, onDropRejected, hasImage, uploading, failed, children }: {
  onDrop: (files: File[]) => void;
  onDropRejected: (rejections: FileRejection[]) => void;
  hasImage: boolean;
  uploading: boolean;
  failed: boolean;
  children: React.ReactNode;
}) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, onDropRejected, accept: IMAGE_ACCEPT, maxFiles: 1, maxSize: MAX_IMAGE_BYTES });
  const [hover, setHover] = useState(false);
  const pill: React.CSSProperties = {
    position: "absolute", left: "50%", transform: "translateX(-50%)", zIndex: 6, pointerEvents: "none",
    background: "rgba(10,26,46,0.85)", color: "#fff", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap",
    padding: "8px 16px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.25)", backdropFilter: "blur(4px)",
  };
  return (
    <div
      {...getRootProps({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        style: {
          position: "relative", cursor: "pointer", borderRadius: 10,
          outline: isDragActive ? "3px dashed #E8563A" : "none", outlineOffset: 3,
        },
      })}
      aria-label={hasImage ? "Click or drop an image to replace it" : "Click to upload or drag and drop your image"}
    >
      <input {...getInputProps()} />
      {children}
      {isDragActive ? (
        <div style={{ position: "absolute", inset: 0, zIndex: 7, borderRadius: 10, background: "rgba(232,86,58,0.25)", display: "grid", placeItems: "center", pointerEvents: "none" }}>
          <span style={{ ...pill, position: "static", transform: "none", background: "#E8563A", border: "none" }}>Drop to upload</span>
        </div>
      ) : uploading ? (
        <span style={{ ...pill, bottom: 14 }}>Uploading…</span>
      ) : failed ? (
        <span style={{ ...pill, bottom: 14, background: "rgba(153,27,27,0.9)" }}>Upload failed. Click to try another image</span>
      ) : !hasImage ? (
        <span style={{ ...pill, top: "50%", marginTop: -18, background: "#1A3A5C" }}>⬆ Click to upload or drag &amp; drop your image here</span>
      ) : hover ? (
        <span style={{ ...pill, bottom: 14 }}>Click or drop to replace the image</span>
      ) : null}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function NewAdPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Close preview on Escape
  useEffect(() => {
    if (!showPreview) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setShowPreview(false); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [showPreview]);

  // Form state
  const [locations, setLocations] = useState<Location[]>([]);   // search results
  const [allLocations, setAllLocations] = useState<Location[] | null>(null); // every active store, shown before searching
  const [locSearch, setLocSearch] = useState("");
  const [localConfirmed, setLocalConfirmed] = useState(false); // "my business is near this store", required before paying
  const [isAdmin, setIsAdmin] = useState(false);
  const [asTest, setAsTest] = useState(false); // admin: post as a test ad (no payment, preview screens only)
  const [demo, setDemo] = useState<{ id: string; name: string; leadId: string } | null>(null); // ?demo=<id>: a sales demo ad
  const [editingAdId, setEditingAdId] = useState<string | null>(null); // ?demo=<id>&edit=<ad id>: change an existing demo ad
  // ?swap=<ad id>: a new version of a running paid ad (same business), reviewed, no payment
  const [swapping, setSwapping] = useState<{ adId: string; endedAt: string } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locSearched, setLocSearched] = useState(false);
  // Stores picked, in the order picked. Several = one ad per store, paid in one checkout (new ads only;
  // demo ads, edits and swaps stay single-store). The first store leads the preview and payment page.
  const [picked, setPicked] = useState<Location[]>([]);
  const selectedLocation = picked[0] ?? null;
  const setSelectedLocation = (loc: Location | null) => setPicked(loc ? [loc] : []);
  const multiStore = !demo && !swapping && !editingAdId;
  // A store owner's own stores: free ads left at each (store id → count), so those skip payment
  const [freeSpots, setFreeSpots] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch("/api/ads/free-stores").then(r => r.json()).then(j => { if (j.success) setFreeSpots(j.data); }).catch(() => {});
  }, []);
  // Admin, one store picked: can post the ad for that store's owner (their account, free, then review)
  const [storeOwner, setStoreOwner] = useState<StoreOwner | null>(null);
  const [forOwnerOf, setForOwnerOf] = useState<string | null>(null);   // the store it was ticked for
  const onlyStoreId = isAdmin && multiStore && picked.length === 1 ? picked[0].id : null;
  useEffect(() => {
    setStoreOwner(null);
    if (!onlyStoreId) return;
    let current = true;
    fetch(`/api/admin/locations/${onlyStoreId}/owner`).then(r => r.json())
      .then(j => { if (current && j.success && j.data) setStoreOwner({ ...j.data, storeId: onlyStoreId }); }).catch(() => {});
    return () => { current = false; };
  }, [onlyStoreId]);
  const forOwner = storeOwner && storeOwner.left > 0 && storeOwner.storeId === onlyStoreId && forOwnerOf === onlyStoreId ? storeOwner : null;
  // Admin: a community ad for a nonprofit, no charge, until an end date (picked on the Review step)
  const [communityOn, setCommunityOn] = useState(false);
  const [communityOrg, setCommunityOrg] = useState("");
  const [communityEnds, setCommunityEnds] = useState("");
  const community = isAdmin && multiStore && !forOwner && !asTest && communityOn;
  const communityReady = communityOrg.trim().length >= 2 && !!communityEnds;
  const pacificDay = (plusDays = 0) => {
    const d = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + plusDays);
    return d.toISOString().slice(0, 10);
  };
  const fmtDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
  const isFreeStore = (l: Location) => multiStore && (community || forOwner?.storeId === l.id || (freeSpots[l.id] ?? 0) > 0);
  const payable = picked.filter((l) => !isFreeStore(l));
  const allFree = picked.length > 0 && payable.length === 0;
  const totalCents = payable.reduce((sum, l) => sum + l.pricePerRunCents, 0);
  // Sales tax by each store's rate (ads are taxed where they're shown), as checkout will add it
  const taxTotalCents = payable.reduce((sum, l) => sum + taxCentsFor(l.pricePerRunCents, l.taxRateBps), 0);
  const togglePick = (loc: Location) =>
    setPicked((prev) => (prev.some((l) => l.id === loc.id) ? prev.filter((l) => l.id !== loc.id) : [...prev, loc]));
  // Where the advertiser came from (?from=home | stores | store, or a screen QR code), for the breadcrumb
  const [cameFrom, setCameFrom] = useState<"home" | "stores" | "store" | "screen" | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const from = q.get("from");
    if (from === "home" || from === "stores" || from === "store") setCameFrom(from);
    else if (q.get("src") === "screen") setCameFrom("screen");
  }, []);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  // Ad design: the built-in Sale template (default) or the advertiser's own image
  const [design, setDesign] = useState<"template" | "own">("template");
  const [sale, setSale] = useState<SaleTemplateData>(EMPTY_SALE);
  const setSaleField = (k: keyof SaleTemplateData, v: string) => setSale(prev => ({ ...prev, [k]: v }));
  // The live preview follows the fields a moment after typing stops, so the animation isn't restarted per keystroke
  const [previewSale, setPreviewSale] = useState<SaleTemplateData>(EMPTY_SALE);
  useEffect(() => { const t = setTimeout(() => setPreviewSale(sale), 600); return () => clearTimeout(t); }, [sale]);
  const [replay, setReplay] = useState(0);
  const isTemplate = design === "template";
  // Own design = a poster ad: its name is optional (only for lists and emails, not shown on the screen)
  const adTitle = isTemplate ? saleTitle(sale) : (title.trim() || POSTER_TITLE);

  // Contact info
  const [contactPhone,   setContactPhone]   = useState("");
  const [contactAddress, setContactAddress] = useState("");
  const [contactWebsite, setContactWebsite] = useState("");
  const [showPhone,   setShowPhone]   = useState(false);
  const [showAddress, setShowAddress] = useState(false);
  const [showWebsite, setShowWebsite] = useState(false);
  // Our QR code on the screen; off when their own flyer already has a QR code
  const [showQr, setShowQr] = useState(true);

  // Posting for the owner: their saved contact details instead of the admin's (anything typed in stays)
  const myContact = useRef<Contact>({});
  const filledContact = useRef<Contact>({});
  useEffect(() => {
    const from = filledContact.current, to: Contact = forOwner ?? myContact.current;
    if (from === to) return;
    const swap = (was?: string | null, now?: string | null) => (v: string) => (v === (was ?? "") ? now ?? "" : v);
    setContactPhone(swap(from.phone, to.phone));
    setContactAddress(swap(from.address, to.address));
    setContactWebsite(swap(from.website, to.website));
    filledContact.current = to;
  }, [forOwner]);

  // Pre-fill contact info from user profile (not on a demo ad: that's the prospect's business, not the admin's;
  // not on a swap: it starts from the running ad's details)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const forDemo = q.has("demo") || q.has("swap");
    fetch("/api/users/me")
      .then(r => r.json())
      .then(j => {
        if (j.success && !forDemo) {
          if (j.data.phone)   setContactPhone(j.data.phone);
          if (j.data.address) setContactAddress(j.data.address);
          if (j.data.website) setContactWebsite(j.data.website);
          myContact.current = filledContact.current = { phone: j.data.phone, address: j.data.address, website: j.data.website };
        }
        if (j.success) setIsAdmin(j.data.role === "admin");
      })
      .catch(() => {});
  }, []);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadedImageKey, setUploadedImageKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Adding an ad to a sales demo (from an advertiser lead in Sales): the store is the demo's, so start at the
  // details step, filled in from the lead. With &edit=<ad id>, filled in from that demo ad instead.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const demoId = q.get("demo");
    const editId = q.get("edit");
    if (!demoId) return;
    (async () => {
      const dj = await fetch(`/api/admin/demos/${encodeURIComponent(demoId)}`).then(r => r.json()).catch(() => null);
      if (!dj?.success) { setError(dj?.error ?? "Couldn't load the demo."); return; }
      const lj = await fetch(`/api/locations?slug=${encodeURIComponent(dj.data.locationSlug)}`).then(r => r.json()).catch(() => null);
      const loc = lj?.success ? lj.data?.[0] : null;
      if (!loc) { setError("The demo's store isn't available."); return; }
      const d = dj.data;
      setDemo({ id: d.id, name: d.businessName, leadId: d.leadId });
      setSelectedLocation(loc);
      setAsTest(true);
      setStep(2);

      if (editId) {
        const aj = await fetch(`/api/admin/demos/${encodeURIComponent(demoId)}/ads/${encodeURIComponent(editId)}`).then(r => r.json()).catch(() => null);
        if (!aj?.success) { setError(aj?.error ?? "Couldn't load the demo ad."); return; }
        const a = aj.data;
        setEditingAdId(a.id);
        if (a.template === "sale") {
          const t = readSaleData(a.templateData);
          setDesign("template"); setSale(t); setPreviewSale(t);
        } else {
          setDesign("own"); setTitle(a.title === POSTER_TITLE ? "" : a.title); setDescription(a.description ?? "");
        }
        setUploadedImageUrl(a.imageUrl); setUploadedImageKey(a.imageKey);
        setContactPhone(a.contactPhone ?? ""); setContactAddress(a.contactAddress ?? ""); setContactWebsite(a.contactWebsite ?? "");
        setShowPhone(a.showPhone); setShowAddress(a.showAddress); setShowWebsite(a.showWebsite); setShowQr(a.showQr !== false);
        return;
      }

      setSaleField("businessName", d.businessName.slice(0, SALE_LIMITS.businessName));
      setTitle(d.businessName.slice(0, 120));
      if (d.phone) { setContactPhone(d.phone); setShowPhone(true); }
      const address = [d.address, d.city].filter(Boolean).join(", ");
      if (address) { setContactAddress(address); setShowAddress(true); }
    })();
  }, []);

  // Swapping a running ad: the store stays, so start at the details step, filled in from the current ad
  useEffect(() => {
    const swapId = new URLSearchParams(window.location.search).get("swap");
    if (!swapId) return;
    (async () => {
      const aj = await fetch(`/api/ads/${encodeURIComponent(swapId)}/swap`).then(r => r.json()).catch(() => null);
      if (!aj?.success) { setError(aj?.error ?? "Couldn't load your ad."); return; }
      const a = aj.data;
      if (!a.canSwap) { setError("Only a paid ad that's running can be swapped."); return; }
      if (a.pending) { setError(`A new version ("${a.pending.title}") is already waiting for review. Withdraw it in My Ads to send a different one.`); return; }
      const lj = await fetch(`/api/locations?slug=${encodeURIComponent(a.locationSlug)}`).then(r => r.json()).catch(() => null);
      const loc = lj?.success ? lj.data?.[0] : null;
      if (!loc) { setError("This ad's store isn't available."); return; }
      setSwapping({ adId: a.id, endedAt: a.endedAt });
      setSelectedLocation(loc);
      setStep(2);
      if (a.template === "sale") {
        const t = readSaleData(a.templateData);
        setDesign("template"); setSale(t); setPreviewSale(t);
      } else {
        setDesign("own"); setTitle(a.title === POSTER_TITLE ? "" : a.title); setDescription(a.description ?? "");
      }
      setUploadedImageUrl(a.imageUrl); setUploadedImageKey(a.imageKey);
      setContactPhone(a.contactPhone ?? ""); setContactAddress(a.contactAddress ?? ""); setContactWebsite(a.contactWebsite ?? "");
      setShowPhone(a.showPhone); setShowAddress(a.showAddress); setShowWebsite(a.showWebsite); setShowQr(a.showQr !== false);
    })();
  }, []);

  // ── Step 1: Location search ─────────────────────────────────────────────────
  // Arriving from a display screen's "Advertise here" QR code: ?location=<store slug> pre-selects the store
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("location");
    if (!slug) return;
    fetch(`/api/locations?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then(json => {
        const loc = json.success ? json.data?.[0] : null;
        if (loc) setSelectedLocation(loc);
      })
      .catch(() => {});
  }, []);

  // Show every active store up front, so advertisers can pick without knowing what to search for
  useEffect(() => {
    fetch("/api/locations")
      .then(r => r.json())
      .then(json => {
        if (json.success) setAllLocations([...json.data].sort((a: Location, b: Location) => a.storeName.localeCompare(b.storeName)));
        else setAllLocations([]);
      })
      .catch(() => setAllLocations([]));
  }, []);

  const handleLocSearch = (val: string) => {
    setLocSearch(val);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (val.trim().length < 2) { setLocations([]); setLocSearched(false); return; }
    searchTimeout.current = setTimeout(async () => {
      setLocLoading(true);
      setLocSearched(false);
      try {
        const res = await fetch(`/api/locations?search=${encodeURIComponent(val.trim())}`);
        const json = await res.json();
        if (json.success) setLocations(json.data);
      } catch { /* ignore */ } finally {
        setLocLoading(false);
        setLocSearched(true);
      }
    }, 350);
  };

  // A search (2+ letters) narrows the list; otherwise every store is shown
  const searching = locSearch.trim().length >= 2;
  const shownLocations = searching ? locations : allLocations ?? [];

  // ── Step 3: Image upload via R2 presigned URL ───────────────────────────────
  // Uploads as soon as an image is chosen. Each upload gets a number, so if another image is
  // picked mid-upload, the older upload's late result is ignored.
  const uploadSeq = useRef(0);

  const uploadImage = useCallback(async (file: File) => {
    const seq = ++uploadSeq.current;
    setUploading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "ads");

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      if (seq !== uploadSeq.current) return;
      setUploadedImageUrl(json.data.publicUrl);
      setUploadedImageKey(json.data.key);
    } catch (e: any) {
      if (seq === uploadSeq.current) setError(e.message || "Image upload failed");
    } finally {
      if (seq === uploadSeq.current) setUploading(false);
    }
  }, []);

  const onDrop = useCallback((accepted: File[]) => {
    if (!accepted.length) return;
    const file = accepted[0];
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setUploadedImageUrl(null);
    setUploadedImageKey(null);
    uploadImage(file);
  }, [uploadImage]);

  // Wrong type or over 10 MB: say why instead of silently ignoring the file
  const onDropRejected = useCallback((rejections: FileRejection[]) => {
    const code = rejections[0]?.errors[0]?.code;
    setError(code === "file-too-large" ? "That image is over 10 MB. Please choose a smaller one."
      : code === "file-invalid-type" ? "Please choose a JPEG, PNG or WebP image."
      : "That file can't be used. Please choose a JPEG, PNG or WebP image under 10 MB.");
  }, []);

  // ── Step 4: Submit ad ───────────────────────────────────────────────────────
  const submitAd = async () => {
    if (!selectedLocation || !uploadedImageUrl || !uploadedImageKey) return;
    setLoading(true);
    setError("");
    try {
      // Editing a demo ad saves over it; a swap goes to review; everything else posts a new ad
      const res = await fetch(swapping ? `/api/ads/${swapping.adId}/swap` : editingAdId && demo ? `/api/admin/demos/${demo.id}/ads/${editingAdId}` : "/api/ads", {
        method: editingAdId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocation.id,
          ...(multiStore && picked.length > 1 ? { locationIds: picked.map((l) => l.id) } : {}),
          title: adTitle,
          description: isTemplate ? sale.details || undefined : undefined,
          template: isTemplate ? "sale" : "poster",
          templateData: isTemplate ? sale : undefined,
          imageUrl: uploadedImageUrl,
          imageKey: uploadedImageKey,
          // A poster keeps only the website, shown as a QR code
          contactPhone:   isTemplate ? contactPhone   || undefined : undefined,
          contactAddress: contactAddress.trim() || undefined,  // posters: optional, for "Get directions"
          contactWebsite: contactWebsite.trim() || undefined,
          showPhone:   isTemplate ? showPhone : false,
          showAddress: isTemplate ? showAddress : !!contactAddress.trim(),
          showWebsite: isTemplate ? showWebsite : !!contactWebsite.trim(),
          showQr,
          isTest: asTest || undefined,
          demoId: demo?.id,
          forOwnerId: forOwner?.id,
          community: community ? { org: communityOrg.trim(), endsOn: communityEnds } : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      // A swap goes back to My Ads (waiting for review); a demo ad goes back to the demo;
      // a test ad skips payment: open the store's preview screen on it
      router.push(swapping ? "/dashboard/user" : demo ? `/dashboard/sales/${demo.leadId}#demos` : asTest
        ? `/display/${selectedLocation.slug}?preview=brand&ad=${json.data.id}`
        // Posted for the store owner, or a community ad: on to Review Ads to approve it
        : forOwner || community ? "/dashboard/approver"
        // A store owner's free ad has nothing to pay: back to My Ads, where it's waiting for review
        : json.data.payAdId ? `/ads/${json.data.payAdId}/payment` : "/dashboard/user?sent=free");
    } catch (e: any) {
      setError(e.message || "Failed to submit ad");
      setLoading(false);
    }
  };

  // The screen preview doubles as the image upload on the Details step (and in the desktop panel)
  const droppablePreview = (node: React.ReactNode) => (
    <PreviewDropTarget
      onDrop={onDrop}
      onDropRejected={onDropRejected}
      hasImage={!!(uploadedImageUrl ?? imagePreview)}
      uploading={uploading}
      failed={!!imageFile && !uploading && !uploadedImageUrl}
    >
      {node}
    </PreviewDropTarget>
  );

  // What the screen's QR code will offer (deal link, directions), for the previews' QR and its label
  const previewOffer = isTemplate
    ? qrOffer({ contactWebsite, contactAddress, contactPhone, showWebsite, showAddress, showPhone })
    : qrOffer({ contactWebsite, contactAddress, showWebsite: !!contactWebsite.trim(), showAddress: !!contactAddress.trim() });
  const previewQr = showQr && hasQr(previewOffer) ? (contactWebsite.trim() || contactAddress.trim()) : null;

  // "Show our QR code" switch (both designs)
  const qrSwitch = (
    <label style={{ display: "flex", gap: 10, alignItems: "flex-start", background: showQr ? "#F0F7FF" : "#FFF7ED", border: `1px solid ${showQr ? "#C9DFF2" : "#FCD9A8"}`, borderRadius: 10, padding: "12px 14px", marginBottom: 14, cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={showQr}
        onChange={(e) => setShowQr(e.target.checked)}
        style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#1A3A5C" }}
      />
      <span style={{ fontSize: 13, color: "#1A3A5C", lineHeight: 1.5 }}>
        <strong>Show the Community Bulletin QR code on the screen</strong>
        <span style={{ display: "block", fontSize: 12, color: "#4A6B82" }}>
          {showQr
            ? "Shoppers scan it for your website and directions, and you see how many scanned. Turn it off if your flyer already has its own QR code."
            : "Off: no QR code from us on the screen (your flyer's own QR code stays). Your website and address are still saved."}
        </span>
      </span>
    </label>
  );

  // The ad as it will look on a store screen: the animated template, the advertiser's own image
  // (with contact details beside it when turned on), or a placeholder until there's something to show
  // showFullscreen: the "Preview on display screen" button on the image (the desktop panel has its own in its header)
  const screenPreview = ({ showFullscreen = true }: { showFullscreen?: boolean } = {}): React.ReactNode => {
    const placeholder = (text: string) => (
      <div style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 10, background: "#0A1A2E", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
        <div style={{ color: "#9DC4E0", fontSize: 14, lineHeight: 1.5 }}>
          {text && <><div style={{ fontSize: 30, marginBottom: 8 }}>🖼️</div>{text}</>}
        </div>
      </div>
    );
    const templateStarted = !!(previewSale.offerBig || previewSale.headline || previewSale.businessName || uploadedImageUrl || imagePreview);
    // Step 1: nothing to show yet, so say what size to bring
    if (step === 1 && !templateStarted) return placeholder("Your ad will show here. Best fit: 1920 × 1080 px (landscape, 16:9)");
    if (isTemplate && !templateStarted) return placeholder("");
    if (isTemplate) {
      return (
        <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 10, overflow: "hidden", background: "#0A1A2E" }}>
          <SaleTemplate
            key={replay}
            data={previewSale}
            photoUrl={uploadedImageUrl ?? imagePreview}
            qrValue={previewQr}
            qrLabel={qrLabel(previewOffer)}
            address={showAddress && contactAddress ? contactAddress : null}
            phone={showPhone && contactPhone ? contactPhone : null}
            website={showWebsite && contactWebsite ? contactWebsite : null}
            play
          />
        </div>
      );
    }
    const img = uploadedImageUrl ?? imagePreview;
    if (!img) return placeholder("");
    // Own design: the poster fills the screen, with the website as a corner QR code
    return (
      <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 8, overflow: "hidden", background: "#0A1A2E" }}>
        <PosterSlide imageUrl={img} title={adTitle} qrValue={previewQr} qrLabel={qrCaption(previewOffer)} compact />
        {showFullscreen && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowPreview(true); }}
            style={{
              position: "absolute", top: 10, right: 10,
              background: "rgba(10,26,46,0.75)", color: "#fff",
              border: "none", borderRadius: 6, padding: "6px 12px",
              fontSize: 12, fontWeight: 600, cursor: "pointer",
              backdropFilter: "blur(4px)", display: "flex", alignItems: "center", gap: 6,
            }}
          >
            <span>⛶</span> Preview on display screen
          </button>
        )}
      </div>
    );

  };

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100vh", background: "#F4F7FB", display: "flex", flexDirection: "column", alignItems: "center", padding: "40px 16px" }}>
      {/* Header + form: wide on desktop (form left, screen preview right); one column on phones */}
      <div style={{ width: "100%", maxWidth: 1400 }}>
        <Breadcrumb
          trail={
            demo ? [{ label: "Sales", href: "/dashboard/sales" }, { label: demo.name, href: `/dashboard/sales/${demo.leadId}` }]
            : swapping ? [{ label: "My Ads", href: "/dashboard/user" }]
            : cameFrom === "store" || cameFrom === "stores" ? [
                { label: "Home", href: "/" },
                { label: "Stores", href: "/stores" },
                ...(cameFrom === "store" && selectedLocation ? [{ label: selectedLocation.storeName.trim(), href: `/stores/${selectedLocation.slug}` }] : []),
              ]
            : cameFrom === "home" || cameFrom === "screen" ? [{ label: "Home", href: "/" }]
            : [{ label: "Dashboard", href: "/dashboard/user" }]
          }
          current={demo ? (editingAdId ? "Edit demo ad" : "Demo ad") : swapping ? "Swap your ad" : "Post a New Ad"}
        />
        <h1 style={{ fontFamily: "Georgia,serif", fontSize: 28, fontWeight: 700, color: ACCENT, marginBottom: 4 }}>
          {demo ? `${editingAdId ? "Edit demo ad" : "Demo ad"} · ${demo.name}` : swapping ? "Swap your ad" : "Post a New Ad"}
        </h1>
        <p style={{ color: "#4A6B82", fontSize: 14, marginBottom: 32, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          {demo
            ? `${selectedLocation?.storeName ?? ""} · Shown only on this demo's private link, never on the store TV. No payment.`
            : swapping
            ? `${selectedLocation?.storeName ?? ""} · Replace your running ad with a new one for the same business, e.g. the next car for sale. No payment; your current ad keeps running until the new one is approved.`
            : <>{community ? "Community ad · no charge" : forOwner ? "Free for the store's owner" : allFree ? "Free at your own store" : selectedLocation ? `${formatPrice((payable[0] ?? selectedLocation).pricePerRunCents)} + tax / 4 weeks` : "Priced per store · 4 weeks"} · Displayed on in-store screens at your chosen location.</>}
          {/* Where the store is (one store picked): tap to open the map */}
          {selectedLocation && picked.length === 1 && (() => {
            const place = [selectedLocation.addressLine1?.trim(), selectedLocation.city?.name, [selectedLocation.state?.code, selectedLocation.postalCode?.code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
            return (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selectedLocation.storeName}, ${place}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Open in Maps"
                style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 6, fontSize: 13, color: "#4A90C4", textDecoration: "none" }}
                className="hover:underline"
              >
                <span aria-hidden="true">📍</span> {selectedLocation.storeName} · {place}
              </a>
            );
          })()}
        </p>

        <StepBar current={step} />

        <div className="grid gap-6 items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Always a white card, so give it dark text too (the inherited colour is light in dark mode) */}
        <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #D8E4EE", padding: "clamp(18px, 4vw, 32px)", minWidth: 0, color: ACCENT }}>
          {error && (
            <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 8, padding: "10px 14px", marginBottom: 20, fontSize: 13, color: "#b91c1c" }}>
              {error}
            </div>
          )}

          {/* ── STEP 1: Location ── */}
          {step === 1 && (
            <div>
              <h2 style={{ fontFamily: "Georgia,serif", fontSize: 20, color: ACCENT, marginBottom: 4 }}>{multiStore ? "Choose your stores" : "Choose a location"}</h2>
              <p style={{ fontSize: 13, color: "#4A6B82", marginBottom: 24 }}>
                {multiStore
                  ? <>Tick one or more stores where your ad will be displayed, or search by name, city or ZIP. Several stores are paid in <strong>one checkout</strong>.</>
                  : "Pick the store where your ad will be displayed, or search by name, city or ZIP."}
              </p>

              <div style={{ marginBottom: 8 }}>
                <Label>Search locations</Label>
                <Input
                  placeholder="Store name, store #, city, state, or ZIP code…"
                  value={locSearch}
                  onChange={(e) => handleLocSearch(e.target.value)}
                  autoComplete="off"
                />
              </div>

              {locLoading && (
                <p style={{ fontSize: 13, color: "#4A6B82", margin: "8px 0" }}>Searching…</p>
              )}

              {!locLoading && locSearched && locations.length === 0 && (
                <div style={{ fontSize: 13, color: "#4A6B82", background: "#F4F7FB", border: "1px solid #D8E4EE", borderRadius: 8, padding: "12px 16px", margin: "8px 0" }}>
                  No locations found for &ldquo;{locSearch}&rdquo;. Try a different store name or city.
                </div>
              )}

              {!searching && allLocations === null && (
                <p style={{ fontSize: 13, color: "#4A6B82", margin: "8px 0" }}>Loading stores…</p>
              )}

              {shownLocations.length > 0 && (
                <div style={{ border: "1px solid #D8E4EE", borderRadius: 8, overflow: "hidden", margin: "8px 0", maxHeight: 380, overflowY: "auto" }}>
                  {/* Several stores: count, total, Select all (the stores shown, e.g. a search) and Clear; stays on top while scrolling */}
                  {multiStore && (() => {
                    const allShownPicked = shownLocations.every((l) => picked.some((p) => p.id === l.id));
                    return (
                      <div style={{ position: "sticky", top: 0, zIndex: 1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", padding: "8px 12px", background: "#F4F7FB", borderBottom: "1px solid #D8E4EE" }}>
                        <span style={{ fontSize: 12, color: "#4A6B82" }}>
                          <strong style={{ color: ACCENT }}>{picked.length}</strong> of {shownLocations.length}{locSearch.trim() ? " shown" : ""} selected
                          {picked.length > 0 && <> · {allFree ? <strong style={{ color: "#166534" }}>Free</strong> : <><strong style={{ color: "#E8563A" }}>{formatPrice(totalCents)}</strong> + tax</>}</>}
                        </span>
                        <span style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setPicked((prev) => allShownPicked
                              ? prev.filter((l) => !shownLocations.some((s) => s.id === l.id))
                              : [...prev, ...shownLocations.filter((l) => !prev.some((p) => p.id === l.id))])}
                            style={{ fontSize: 12, fontWeight: 600, color: "#fff", background: "#4A90C4", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
                          >
                            {allShownPicked ? "Unselect these" : locSearch.trim() ? `Select all ${shownLocations.length} shown` : `Select all ${shownLocations.length}`}
                          </button>
                          {picked.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPicked([])}
                              style={{ fontSize: 12, fontWeight: 600, color: "#4A6B82", background: "#fff", border: "1px solid #D8E4EE", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
                            >
                              Clear
                            </button>
                          )}
                        </span>
                      </div>
                    );
                  })()}
                  {shownLocations.map((loc, i) => {
                    const isPicked = picked.some((l) => l.id === loc.id);
                    return (
                    <button
                      key={loc.id}
                      onClick={() => {
                        if (multiStore) togglePick(loc);
                        else { setSelectedLocation(loc); setLocations([]); setLocSearch(""); setLocSearched(false); }
                      }}
                      aria-pressed={isPicked}
                      style={{
                        width: "100%",
                        padding: "12px 16px",
                        textAlign: "left",
                        background: isPicked ? "#E3F0FB" : "#fff",
                        border: "none",
                        borderBottom: i < shownLocations.length - 1 ? "1px solid #D8E4EE" : "none",
                        // Picked store: blue outline drawn inside the row so the list doesn't shift
                        boxShadow: isPicked ? "inset 0 0 0 2px #4A90C4" : "none",
                        cursor: "pointer",
                        fontSize: 14,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <span style={{ fontWeight: 600, color: ACCENT, display: "inline-flex", alignItems: "center", gap: 8 }}>
                          {multiStore && (
                            <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 4, border: isPicked ? "none" : "2px solid #B8CCDD", background: isPicked ? "#4A90C4" : "#fff", color: "#fff", fontSize: 12, fontWeight: 700, display: "inline-grid", placeItems: "center", flexShrink: 0 }}>
                              {isPicked ? "✓" : ""}
                            </span>
                          )}
                          {loc.storeName}
                          {isPicked && !multiStore && (
                            <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: "#fff", background: "#4A90C4", borderRadius: 999, padding: "2px 8px", verticalAlign: "middle" }}>
                              ✓ Selected
                            </span>
                          )}
                        </span>
                        {isFreeStore(loc) ? (
                          <span style={{ fontWeight: 700, color: "#166534", whiteSpace: "nowrap" }}>Free<span style={{ fontWeight: 400, fontSize: 12, color: "#4A6B82" }}> · {forOwner?.storeId === loc.id ? "for the owner" : "your store"}</span></span>
                        ) : (
                          <span style={{ fontWeight: 700, color: "#E8563A", whiteSpace: "nowrap" }}>{formatPrice(loc.pricePerRunCents)}<span style={{ fontWeight: 400, fontSize: 12, color: "#4A6B82" }}> + tax / 4 weeks</span></span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "#4A6B82" }}>
                        {loc.addressLine1}, {loc.city.name}, {loc.state.code} {loc.postalCode?.code}
                        {loc.storeNumber && <StoreNumber value={loc.storeNumber} />}
                      </div>
                      {loc.dailyCustomers ? <ShopperReach loc={loc} /> : null}
                      {multiStore && freeSpots[loc.id] === 0 && (
                        <div style={{ fontSize: 12, color: "#92400E" }}>You&apos;re using all {MAX_FREE_ADS_PER_STORE} free ads at your store, so this one is paid. End one to post free.</div>
                      )}
                    </button>
                    );
                  })}
                </div>
              )}

              <p style={{ fontSize: 12, color: "#4A6B82", margin: "10px 0 0", lineHeight: 1.5 }}>
                📍 Screens are for <strong>local businesses</strong>: choose a store within about {LOCAL_AD_RADIUS_MILES} miles of your business, or one whose area you serve. Ads for businesses farther away may be declined and refunded.
              </p>

              {/* Several stores: what's picked and the total */}
              {multiStore && picked.length > 0 && (
                <div style={{ background: "#F0F7FF", border: "1px solid #4A90C4", borderRadius: 8, padding: "12px 16px", marginTop: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, fontWeight: 700, color: "#1A3A5C" }}>
                    <span>{picked.length} store{picked.length === 1 ? "" : "s"} selected</span>
                    {allFree
                      ? <span style={{ color: "#166534" }}>Free</span>
                      : <span style={{ color: "#E8563A" }}>{formatPrice(totalCents)}<span style={{ fontWeight: 400, fontSize: 12, color: "#4A6B82" }}> + tax / 4 weeks</span></span>}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {picked.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => togglePick(l)}
                        title="Remove"
                        style={{ fontSize: 12, color: "#1A3A5C", background: "#fff", border: "1px solid #C9DFF2", borderRadius: 999, padding: "3px 10px", cursor: "pointer" }}
                      >
                        {l.storeName} ✕
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Only when the picked store isn't in the list on screen (e.g. while searching for another) */}
              {storeOwner && storeOwner.storeId === onlyStoreId && (
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 8, padding: "12px 14px", marginTop: 12, fontSize: 13, color: "#1A3A5C", cursor: storeOwner.left > 0 ? "pointer" : "default", lineHeight: 1.5 }}>
                  <input
                    type="checkbox"
                    checked={!!forOwner}
                    disabled={storeOwner.left === 0}
                    onChange={e => { setForOwnerOf(e.target.checked ? onlyStoreId : null); if (e.target.checked) setAsTest(false); }}
                    style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#166534" }}
                  />
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                    <strong>Post for the store owner</strong> (admins only): {storeOwner.name}, {storeOwner.email}.{" "}
                    {storeOwner.left > 0
                      ? <>The ad goes in their account with no payment. You then approve it in Review Ads.</>
                      : <>They&apos;re using all {MAX_FREE_ADS_PER_STORE} free ads at this store. End one first.</>}
                  </span>
                </label>
              )}

              {!multiStore && selectedLocation && !shownLocations.some(l => l.id === selectedLocation.id) && (
                <div style={{ background: "#F0F7FF", border: "1px solid #4A90C4", borderRadius: 8, padding: "12px 16px", marginTop: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#1A3A5C" }}>Selected: {selectedLocation.storeName}</div>
                  <div style={{ fontSize: 12, color: "#4A6B82" }}>
                    {selectedLocation.addressLine1}, {selectedLocation.city.name}, {selectedLocation.state.code} {selectedLocation.postalCode?.code}
                    {selectedLocation.storeNumber && <StoreNumber value={selectedLocation.storeNumber} />}
                  </div>
                  {selectedLocation.dailyCustomers ? <ShopperReach loc={selectedLocation} /> : null}
                </div>
              )}

              {/* Phones have no preview panel on this step */}
              <div className="lg:hidden"><ImageSizeGuide show="both" /></div>

              <div style={{ marginTop: 24, display: "flex", justifyContent: "flex-end" }}>
                <Btn onClick={() => { if (!selectedLocation) { setError(multiStore ? "Please select at least one store." : "Please select a location."); return; } setError(""); setStep(2); }} disabled={!selectedLocation}>
                  Next: Ad Details →
                </Btn>
              </div>
            </div>
          )}

          {/* ── STEP 2: Details ── */}
          {step === 2 && (
            <div>
              <h2 style={{ fontFamily: "Georgia,serif", fontSize: 20, color: ACCENT, marginBottom: 4 }}>Ad details</h2>
              <p style={{ fontSize: 13, color: "#4A6B82", marginBottom: 16 }}>Use our template and we&apos;ll design and animate your ad, or upload your own design.</p>

              {/* Design choice */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 22 }}>
                {([
                  { v: "template", t: "✨ Use the Sale template", d: "Sharp, animated and easy to read from across the store. Just fill in your offer." },
                  { v: "own", t: "🖼️ Upload your own design", d: "Already have a flyer or graphic? Upload it as an image." },
                ] as const).map(o => (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() => setDesign(o.v)}
                    style={{
                      textAlign: "left", padding: "12px 14px", borderRadius: 10, cursor: "pointer",
                      border: design === o.v ? "2px solid #4A90C4" : "1px solid #D8E4EE",
                      background: design === o.v ? "#E3F0FB" : "#fff",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14, color: ACCENT }}>{o.t}</div>
                    <div style={{ fontSize: 12, color: "#4A6B82", marginTop: 3, lineHeight: 1.45 }}>{o.d}</div>
                  </button>
                ))}
              </div>

              {isTemplate && (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px 14px" }}>
                    {([
                      { k: "businessName", label: "Business name *", ph: "Joe's Pizza" },
                      { k: "headline", label: "Headline *", ph: "any large pizza" },
                      { k: "offerBig", label: "Offer, big *", ph: "20%  ·  $5  ·  BOGO" },
                      { k: "offerSmall", label: "Offer, small", ph: "OFF" },
                      { k: "details", label: "Details", ph: "Dine-in or takeout · this week only" },
                      { k: "ends", label: "Ends", ph: "Ends Nov 9" },
                    ] as const).map(f => (
                      <div key={f.k}>
                        <Label>{f.label}</Label>
                        <Input
                          placeholder={f.ph}
                          value={sale[f.k]}
                          maxLength={SALE_LIMITS[f.k]}
                          onChange={e => setSaleField(f.k, e.target.value)}
                        />
                        <div style={{ fontSize: 11, color: "#4A6B82", marginTop: 3, textAlign: "right" }}>{sale[f.k].length}/{SALE_LIMITS[f.k]}</div>
                      </div>
                    ))}
                  </div>
                  <div className="lg:hidden">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "14px 0 6px" }}>
                      <Label>Live preview · photo *</Label>
                      <button type="button" onClick={() => setReplay(r => r + 1)} style={{ fontSize: 12, fontWeight: 600, color: "#4A90C4", background: "none", border: "none", cursor: "pointer" }}>↻ Replay</button>
                    </div>
                    {droppablePreview(screenPreview())}
                    <ImageSizeGuide show="template" />
                  </div>
                  <p style={{ fontSize: 11, color: "#5B7D96", marginTop: 6 }}>
                    Add your photo by clicking the screen preview or dropping it there. Below, the address appears on the ad. Shoppers who scan the QR code can open the website (the deal) and get directions to the address.
                  </p>
                </div>
              )}

              {!isTemplate && (<>
              <div style={{ marginBottom: 20 }}>
                <Label>Ad name (optional)</Label>
                <Input
                  placeholder="e.g. Grand Opening flyer"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                />
                <div style={{ fontSize: 11, color: "#4A6B82", marginTop: 4, display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>Just for your records; it isn&apos;t shown on the screen.</span>
                  <span>{title.length}/120</span>
                </div>
              </div>

              <p style={{ fontSize: 11, color: "#5B7D96", marginBottom: 16 }}>
                Add your flyer or poster by clicking the screen preview or dropping it there. It fills the whole screen, so put everything shoppers need (phone, address, offer) on the design itself.
              </p>
              <div className="lg:hidden" style={{ marginBottom: 20 }}>
                <Label>Live preview · image *</Label>
                <div style={{ marginTop: 6 }}>{droppablePreview(screenPreview())}</div>
                <ImageSizeGuide show="own" />
              </div>
              </>)}

              {/* Own design: only the website, which becomes a QR code on the poster */}
              {!isTemplate && (
                <div style={{ borderTop: "1px solid #D8E4EE", paddingTop: 20, marginBottom: 20 }}>
                  {qrSwitch}
                  <div style={{ marginBottom: 14, background: "#FFF7F3", borderRadius: 10, padding: "12px 14px", border: "1px solid #F6C9B8" }}>
                    <Label>🔳 Website for the QR code <span style={{ color: RED, fontWeight: 700 }}>· important</span></Label>
                    <p style={{ fontSize: 12, color: "#4A6B82", margin: "4px 0 8px" }}>
                      Shown as a <strong>QR code in the corner of your poster</strong>. Shoppers scan it with their phone to visit your website, menu or booking page. Leave it empty (and no address below) for no QR code.
                    </p>
                    <Input
                      type="url"
                      placeholder="https://yourwebsite.com"
                      value={contactWebsite}
                      onChange={(e) => setContactWebsite(e.target.value)}
                      maxLength={200}
                    />
                  </div>
                  <div style={{ marginBottom: 14, background: "#F7F9FC", borderRadius: 10, padding: "12px 14px", border: "1px solid #D8E4EE" }}>
                    <Label>📍 Store address for directions (optional)</Label>
                    <p style={{ fontSize: 12, color: "#4A6B82", margin: "4px 0 8px" }}>
                      Add it and scanning the QR code offers <strong>Get directions</strong>{" "}too, opening the shopper&apos;s maps app. It isn&apos;t printed on the screen.
                    </p>
                    <Input
                      placeholder="123 Main St, Everett, WA"
                      value={contactAddress}
                      onChange={(e) => setContactAddress(e.target.value)}
                      maxLength={200}
                    />
                  </div>
                </div>
              )}

              {/* Contact info (Sale template) */}
              {isTemplate && (
              <div style={{ borderTop: "1px solid #D8E4EE", paddingTop: 20, marginBottom: 20 }}>
                <div style={{ fontFamily: "Georgia,serif", fontSize: 15, fontWeight: 700, color: ACCENT, marginBottom: 4 }}>
                  Contact Information
                </div>
                <p style={{ fontSize: 12, color: "#4A6B82", marginBottom: 16 }}>
                  Optional — toggle each field to show it on the display screen with your ad. Great if you don't have a designed flyer.
                </p>
                {[
                  { label: "Phone", value: contactPhone, set: setContactPhone, show: showPhone, setShow: setShowPhone, placeholder: "(555) 123-4567", icon: "📞" },
                  { label: "Address", value: contactAddress, set: setContactAddress, show: showAddress, setShow: setShowAddress, placeholder: "123 Main St, Seattle, WA", icon: "📍" },
                  { label: "Website URL", value: contactWebsite, set: setContactWebsite, show: showWebsite, setShow: setShowWebsite, placeholder: "https://yourwebsite.com", icon: "🌐" },
                ].map(({ label, value, set, show, setShow, placeholder, icon }) => (
                  <div key={label} style={{ marginBottom: 14, background: "#F7F9FC", borderRadius: 10, padding: "12px 14px", border: "1px solid #D8E4EE" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <Label>{icon} {label}</Label>
                      <Toggle checked={show} onChange={setShow} label="Show on display" />
                    </div>
                    <Input
                      placeholder={placeholder}
                      value={value}
                      onChange={(e) => set(e.target.value)}
                    />
                  </div>
                ))}
                {!demo && (
                <p style={{ fontSize: 11, color: "#5B7D96", marginTop: 4 }}>
                  Contact info is saved to your profile and pre-filled on future ads.
                </p>
                )}
                <div style={{ marginTop: 14 }}>{qrSwitch}</div>
              </div>
              )}

              <div style={{ display: "flex", gap: 12, justifyContent: "space-between" }}>
                <Btn secondary onClick={() => (demo ? router.push(`/dashboard/sales/${demo.leadId}`) : swapping ? router.push("/dashboard/user") : setStep(1))}>← Back</Btn>
                <Btn onClick={() => {
                  if (isTemplate) {
                    const check = saleTemplateSchema.safeParse(sale);
                    if (!check.success) { setError(check.error.issues[0]?.message ?? "Please fill in the template."); return; }
                  } else if (title.trim() && title.trim().length < 3) { setError("The ad name should be at least 3 characters, or leave it empty."); return; }
                  if (uploading) { setError("Your image is still uploading. One moment."); return; }
                  if (!uploadedImageUrl) { setError(`Please add your ${isTemplate ? "photo" : "image"}: click the screen preview or drop it there.`); return; }
                  setError(""); setStep(4);
                }}>
                  {demo || swapping || allFree ? "Next: Review →" : <>Next: Review &amp; Pay →</>}
                </Btn>
              </div>
            </div>
          )}

          {/* ── STEP 4: Review ── */}
          {step === 4 && (
            <div>
              <h2 style={{ fontFamily: "Georgia,serif", fontSize: 20, color: ACCENT, marginBottom: 4 }}>Review & submit</h2>
              <p style={{ fontSize: 13, color: "#4A6B82", marginBottom: 24 }}>
                {demo
                  ? <>Confirm the demo ad. No payment: it shows only on this demo&apos;s private link.</>
                  : swapping
                  ? <>Confirm the new version. We&apos;ll review it; once approved it replaces your current ad. No payment.</>
                  : community
                  ? <>Confirm the community ad. No charge. Next, approve it in Review Ads.</>
                  : forOwner
                  ? <>Confirm the ad. It goes in <strong>{forOwner.name}</strong>&apos;s account with no payment. Next, approve it in Review Ads.</>
                  : allFree
                  ? <>Confirm your ad details. It&apos;s free at your own store, so there&apos;s no payment. We&apos;ll review it before it goes live.</>
                  : <>Confirm your ad details. Payment of <strong>{formatPrice(totalCents + taxTotalCents)}</strong>{taxTotalCents > 0 ? " (with sales tax)" : ""}{payable.length > 1 ? ` for ${payable.length} stores` : ""} is collected on the next step.</>}
              </p>

              {/* Summary */}
              <div style={{ background: "#F4F7FB", borderRadius: 12, padding: 20, marginBottom: 24 }}>
                {/* Phones: the screen preview sits here; on desktop it's pinned in the right column */}
                {uploadedImageUrl && <div className="lg:hidden" style={{ marginBottom: 16 }}>{screenPreview()}</div>}
                {/* Own text colour: the page's inherited text colour is light in dark mode, on this light box */}
                <div style={{ display: "grid", gap: 10, fontSize: 14, color: ACCENT }}>
                  {picked.length > 1 ? (
                    <div>
                      <span style={{ color: "#4A6B82" }}>Stores ({picked.length}):</span>
                      <div style={{ display: "grid", gap: 4, marginTop: 4 }}>
                        {picked.map((l) => (
                          <div key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                            <span>📍 <strong>{l.storeName}</strong>{l.storeNumber && <StoreNumber value={l.storeNumber} />}</span>
                            <span>{community ? "No charge" : isFreeStore(l) ? "Free · your store" : formatPrice(l.pricePerRunCents)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div><span style={{ color: "#4A6B82" }}>Location:</span> <strong>{selectedLocation?.storeName}</strong>{selectedLocation?.storeNumber && <StoreNumber value={selectedLocation.storeNumber} />}</div>
                  )}
                  <div><span style={{ color: "#4A6B82" }}>{isTemplate ? "Title" : "Name"}:</span> <strong>{adTitle}</strong><span style={{ color: "#4A6B82" }}> · {isTemplate ? "Sale template" : "Your own design (full screen)"}</span></div>
                  {demo ? (
                    <div><span style={{ color: "#4A6B82" }}>Shown:</span> on the demo link only, until it expires · no payment</div>
                  ) : swapping ? (
                    <div><span style={{ color: "#4A6B82" }}>Runs:</span> from approval until <strong>{new Date(swapping.endedAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</strong> (same end date) · no payment</div>
                  ) : community ? (
                    <>
                      <div style={{ overflowWrap: "anywhere" }}><span style={{ color: "#4A6B82" }}>For:</span> <strong>{communityOrg.trim() || "(organization name)"}</strong> · community ad</div>
                      <div><span style={{ color: "#4A6B82" }}>Price:</span> <strong style={{ color: "#0F766E" }}>No charge</strong></div>
                      <div><span style={{ color: "#4A6B82" }}>Runs:</span> from approval until <strong>{communityEnds ? fmtDay(communityEnds) : "the end date"}</strong> (end of day), in spots paying advertisers haven&apos;t taken</div>
                    </>
                  ) : allFree ? (
                    <>
                      {forOwner && <div style={{ overflowWrap: "anywhere" }}><span style={{ color: "#4A6B82" }}>Posted for:</span> <strong>{forOwner.name}</strong> · {forOwner.email}</div>}
                      <div><span style={{ color: "#4A6B82" }}>Price:</span> <strong style={{ color: "#166534" }}>Free</strong> · {forOwner ? "the owner's store" : "your own store"}</div>
                      <div><span style={{ color: "#4A6B82" }}>Runs:</span> from approval, while {forOwner ? "the" : "your"} screen has open spots. Paying advertisers come first.</div>
                    </>
                  ) : (
                    <>
                      <div><span style={{ color: "#4A6B82" }}>Duration:</span> 4 weeks (28 days)</div>
                      <div><span style={{ color: "#4A6B82" }}>Price:</span> <strong>{formatPrice(totalCents)}</strong> <span style={{ color: "#4A6B82" }}>/ 4 weeks{payable.length > 1 ? ` · ${payable.length} stores` : ""}</span></div>
                      {taxTotalCents > 0 && (
                        <div>
                          <span style={{ color: "#4A6B82" }}>Sales tax:</span> {formatCents(taxTotalCents)}
                          <span style={{ color: "#4A6B82" }}> · {payable.length === 1 && payable[0].taxRateBps
                            ? `${formatTaxRate(payable[0].taxRateBps)}${payable[0].taxAreaName ? `, ${payable[0].taxAreaName}` : ""}`
                            : "each store's local rate"}</span>
                        </div>
                      )}
                      <div><span style={{ color: "#4A6B82" }}>Total:</span> <strong style={{ color: RED }}>{formatCents(totalCents + taxTotalCents)}</strong>{payable.length > 1 && <span style={{ color: "#4A6B82" }}> · one payment</span>}</div>
                    </>
                  )}
                  {!isTemplate && contactWebsite.trim() && (
                    <div><span style={{ color: "#4A6B82" }}>QR code · deal:</span> {contactWebsite.trim()}</div>
                  )}
                  {!isTemplate && contactAddress.trim() && (
                    <div><span style={{ color: "#4A6B82" }}>QR code · directions to:</span> {contactAddress.trim()}</div>
                  )}
                  {isTemplate && (showPhone || showAddress || showWebsite) && (
                    <div style={{ marginTop: 8, borderTop: "1px solid #D8E4EE", paddingTop: 8 }}>
                      <div style={{ fontSize: 12, color: "#4A6B82", marginBottom: 4, fontWeight: 600 }}>Shown on display:</div>
                      {showPhone   && contactPhone   && <div style={{ fontSize: 13 }}>📞 {contactPhone}</div>}
                      {showAddress && contactAddress && <div style={{ fontSize: 13 }}>📍 {contactAddress}</div>}
                      {showWebsite && contactWebsite && <div style={{ fontSize: 13 }}>🌐 {contactWebsite}</div>}
                    </div>
                  )}
                </div>
              </div>

              {isAdmin && multiStore && !forOwner && !asTest && (
                <div style={{ background: "#F0FDFA", border: "1px solid #99F6E4", borderRadius: 8, padding: "12px 14px", marginBottom: 12, fontSize: 13, color: "#1A3A5C", lineHeight: 1.5 }}>
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={communityOn}
                      onChange={e => setCommunityOn(e.target.checked)}
                      style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#0F766E" }}
                    />
                    <span>
                      <strong>Post as a community ad</strong> (admins only): for a nonprofit, at no charge. It runs until the date you pick, only in spots paying advertisers haven&apos;t taken, and doesn&apos;t renew. Up to {MAX_COMMUNITY_ADS_PER_STORE} per store. Ask the store owner first.
                    </span>
                  </label>
                  {communityOn && (
                    <div style={{ display: "grid", gap: 10, marginTop: 12, paddingLeft: 26 }}>
                      <label style={{ display: "grid", gap: 4 }}>
                        <span style={{ fontWeight: 600 }}>Organization</span>
                        <input
                          value={communityOrg}
                          onChange={e => setCommunityOrg(e.target.value)}
                          maxLength={100}
                          placeholder="e.g. Everett Food Bank"
                          style={{ border: "1px solid #C9DFF2", borderRadius: 6, padding: "8px 10px", fontSize: 14, background: "#fff", color: "#1A3A5C" }}
                        />
                      </label>
                      <label style={{ display: "grid", gap: 4 }}>
                        <span style={{ fontWeight: 600 }}>Runs until (the event date)</span>
                        <input
                          type="date"
                          value={communityEnds}
                          min={pacificDay()}
                          max={pacificDay(MAX_COMMUNITY_AD_DAYS)}
                          onChange={e => setCommunityEnds(e.target.value)}
                          style={{ border: "1px solid #C9DFF2", borderRadius: 6, padding: "8px 10px", fontSize: 14, background: "#fff", color: "#1A3A5C", maxWidth: 220 }}
                        />
                        <span style={{ fontSize: 12, color: "#4A6B82" }}>It comes off the screen at the end of that day (Pacific).</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {isAdmin && !demo && !swapping && !forOwner && !community && (
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "#F0F7FF", border: "1px solid #C9DFF2", borderRadius: 8, padding: "12px 14px", marginBottom: 12, fontSize: 13, color: "#1A3A5C", cursor: "pointer", lineHeight: 1.5 }}>
                  <input
                    type="checkbox"
                    checked={asTest}
                    onChange={e => setAsTest(e.target.checked)}
                    style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#1A3A5C" }}
                  />
                  <span>
                    <strong>Post as a test ad</strong> (admins only): no payment or review. It shows only on preview screens (<code>?preview=</code>), never on the store TV, and doesn&apos;t count anywhere.
                  </span>
                </label>
              )}

              {!asTest && !allFree && (
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "12px 14px", marginBottom: 20, fontSize: 13, color: "#1A3A5C", cursor: "pointer", lineHeight: 1.5 }}>
                <input
                  type="checkbox"
                  checked={localConfirmed}
                  onChange={e => setLocalConfirmed(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, accentColor: "#1A3A5C" }}
                />
                {swapping ? (
                  <span>
                    This new ad is for the <strong>same business</strong> as my current ad. I understand a swap for a different business will be declined (my current ad keeps running).
                  </span>
                ) : (
                <span>
                  My business is within about {LOCAL_AD_RADIUS_MILES} miles of <strong>{payable.map((l) => l.storeName).join(", ") || "this store"}</strong>, or serves customers in {payable.length > 1 ? "each store's" : "its"} area. I understand ads for businesses farther away may be declined and refunded.
                </span>
                )}
              </label>
              )}

              <div style={{ display: "flex", gap: 12, justifyContent: "space-between" }}>
                <Btn secondary onClick={() => setStep(2)}>← Back</Btn>
                <Btn onClick={submitAd} disabled={loading || (community && !communityReady) || (!asTest && !allFree && !localConfirmed)}>
                  {loading ? "Submitting…" : editingAdId ? "Save changes →" : swapping ? "Send for review →" : demo ? "Add to demo →" : asTest ? "Post test ad →" : community ? "Post community ad →" : allFree ? "Submit for review →" : "Submit & Pay →"}
                </Btn>
              </div>
            </div>
          )}
        </div>

        {/* Desktop: the screen preview stays in view while the form scrolls */}
        <aside className="hidden lg:block sticky top-6">
          <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #D8E4EE", padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ fontFamily: "Georgia,serif", fontSize: 16, fontWeight: 700, color: ACCENT }}>Screen preview</div>
              {isTemplate ? (
                <button type="button" onClick={() => setReplay(r => r + 1)} style={{ fontSize: 12, fontWeight: 600, color: "#4A90C4", background: "none", border: "none", cursor: "pointer" }}>↻ Replay</button>
              ) : uploadedImageUrl ? (
                <button type="button" onClick={() => setShowPreview(true)} style={{ fontSize: 12, fontWeight: 600, color: "#4A90C4", background: "none", border: "none", cursor: "pointer" }}>⛶ Full screen</button>
              ) : null}
            </div>
            {step >= 2 ? droppablePreview(screenPreview({ showFullscreen: false })) : screenPreview({ showFullscreen: false })}
            <div style={{ fontSize: 12, color: "#4A6B82", marginTop: 10 }}>
              {selectedLocation
                ? picked.length > 1
                  ? <>Showing at <strong style={{ color: ACCENT }}>{picked.length} stores</strong> · {community ? "community ad, no charge" : allFree ? "free" : `${formatPrice(totalCents)} + tax / 4 weeks`}</>
                  : <>Showing at <strong style={{ color: ACCENT }}>{selectedLocation.storeName}</strong> · {community ? "community ad, no charge" : forOwner ? "free, for the owner" : allFree ? "free, your own store" : `${formatPrice(selectedLocation.pricePerRunCents)} + tax / 4 weeks`}</>
                : "Choose a store to see where your ad will run."}
            </div>
            {step < 3 && <ImageSizeGuide show={step === 1 ? "both" : design} />}
          </div>
        </aside>
        </div>
      </div>

      {/* ── Display screen preview modal ── */}
      {showPreview && !isTemplate && uploadedImageUrl && (
        <div
          onClick={() => setShowPreview(false)}
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(90vw, 1100px)", height: "min(56vw, 620px)",
              background: "#0A1A2E", borderRadius: 12, overflow: "hidden", position: "relative",
              boxShadow: "0 0 0 8px #1a1a1a, 0 0 0 12px #333, 0 24px 48px rgba(0,0,0,0.8)",
            }}
          >
            <PosterSlide imageUrl={uploadedImageUrl} title={adTitle} qrValue={previewQr} qrLabel={qrCaption(previewOffer)} />
          </div>
          <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, marginTop: 20 }}>
            This is how your ad will appear on the in-store display screen · Click anywhere or press Esc to close
          </p>
        </div>
      )}
    </div>
  );
}

/** "Home › Stores › Marathon › Post a New Ad": where the advertiser came from, each step a link */
function Breadcrumb({ trail, current }: { trail: { label: string; href: string }[]; current: string }) {
  return (
    <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: "#4A6B82", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 24 }}>
      {trail.map((step, i) => (
        <span key={step.href} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {i === 0 ? (
            // The first step (usually Home) stands out: a pill with a house icon, like the "← Sales" button
            <a
              href={step.href}
              className="group inline-flex items-center gap-1.5 rounded-full border border-[#C9D9E7] bg-white pl-2.5 pr-3 py-1 text-[13px] font-semibold text-[#1A3A5C] no-underline shadow-sm transition-colors hover:border-[#1A3A5C] hover:bg-[#1A3A5C] hover:text-white"
            >
              {step.label === "Home" && <Home size={14} strokeWidth={2.4} className="text-[#E8563A] group-hover:text-white" aria-hidden="true" />}
              {step.label}
            </a>
          ) : (
            <a href={step.href} style={{ color: "#4A6B82", textDecoration: "none", fontWeight: 600 }} className="hover:underline">{step.label}</a>
          )}
          <span aria-hidden="true" style={{ color: "#A0B4C5" }}>›</span>
        </span>
      ))}
      <span aria-current="page" style={{ color: "#1A3A5C", fontWeight: 600 }}>{current}</span>
    </nav>
  );
}
