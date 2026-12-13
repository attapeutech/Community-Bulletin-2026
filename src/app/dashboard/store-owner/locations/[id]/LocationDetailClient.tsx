"use client";

import { AUTO_ASSIGN_HOURS } from "@/lib/screen-names";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MIN_PRICE_PER_RUN_CENTS, MAX_PRICE_PER_RUN_CENTS, MAX_SHARE_RATE_BPS, SHARE_OWN_EQUIPMENT_BPS, SHARE_WE_SUPPLY_BPS } from "@/types";
import { costPerThousandCents, formatCostPerThousand, formatShoppers, formatTrafficDate } from "@/lib/traffic";

const editSchema = z.object({
  storeName:         z.string().min(2, "Store name must be at least 2 characters"),
  storeNumber:       z.string().max(50).optional(),
  displayName:       z.string().optional(),
  addressLine1:      z.string().min(5, "Enter a full street address"),
  addressLine2:      z.string().optional(),
  countryId:         z.string().min(1, "Select a country"),
  stateId:           z.string().min(1, "Select a state"),
  cityId:            z.string().min(1, "Select a city"),
  postalCodeId:      z.string().min(1, "Select a postal code"),
  pricePerRunCents: z.number().int()
    .min(MIN_PRICE_PER_RUN_CENTS, `Minimum $${MIN_PRICE_PER_RUN_CENTS / 100} per 4 weeks`)
    .max(MAX_PRICE_PER_RUN_CENTS, `Maximum $${(MAX_PRICE_PER_RUN_CENTS / 100).toLocaleString()} per 4 weeks`),
  shareRateBps:      z.number().int().min(0, "Cannot be negative").max(MAX_SHARE_RATE_BPS, `Maximum ${MAX_SHARE_RATE_BPS / 100}%`),
  equipmentProvided: z.boolean(),
  dailyCustomers:    z.number().int().min(0, "Cannot be negative").max(1_000_000).nullable(),
  description:       z.string().max(1000).optional(),
  category:          z.string().max(100).optional(),
  businessHours:     z.string().max(500).optional(),
  logoUrl:           z.string().optional(),
  storeOwnerId:      z.string().optional(),   // admins only
});
type EditFormData = z.infer<typeof editSchema>;

type Option = { id: string; name: string };

type Ad = {
  id: string; title: string; imageUrl: string; status: string;
  paymentStatus: string; displayOrder: number;
  startedAt: string; endedAt: string; createdAt: string;
  user: { id: string; name: string; email: string };
};

type Location = {
  id: string; storeName: string; storeNumber: string | null;
  addressLine1: string; addressLine2: string | null; displayName: string | null;
  slug: string; currency: string; isActive: boolean;
  pricePerRunCents: number; shareRateBps: number; equipmentProvided: boolean;
  description: string | null; category: string | null;
  logoUrl: string | null; businessHours: string | null;
  countryId: string; stateId: string; cityId: string; postalCodeId: string;
  storeOwnerId: string;
  dailyCustomers: number | null; trafficUpdatedAt: Date | string | null;
  city: { name: string }; state: { code: string }; postalCode: { code: string };
};

const STATUS_BADGE: Record<string, { variant: "outline"; className: string }> = {
  pending:   { variant: "outline", className: "bg-yellow-50 text-yellow-800 border-yellow-200" },
  approved:  { variant: "outline", className: "bg-green-50 text-green-800 border-green-200" },
  denied:    { variant: "outline", className: "bg-red-50 text-red-800 border-red-200" },
  expired:   { variant: "outline", className: "bg-slate-100 text-slate-600 border-slate-200" },
  cancelled: { variant: "outline", className: "bg-slate-100 text-slate-600 border-slate-200" },
};

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <p className="mt-1 text-xs text-red-700">{msg}</p>;
}

function formatCents(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(cents / 100);
}

function DisplayScreenCard({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const displayUrl = `${appUrl}/display/${slug}`;

  function copyUrl() {
    navigator.clipboard.writeText(displayUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Card className="border-[#D8E4EE] mb-6 overflow-hidden">
      <div className="px-6 py-4 border-b border-[#D8E4EE]">
        <h2 className="font-serif text-[18px] text-[#1A3A5C] m-0">Display Screen Setup</h2>
        <p className="text-xs text-[#4A6B82] mt-1 mb-0">
          Open this URL on your TV browser, or scan the QR code to launch the display.
        </p>
      </div>
      <div className="px-6 py-5 flex flex-col sm:flex-row gap-6 items-start sm:items-center">
        {/* QR code */}
        <div className="shrink-0 bg-white dark:bg-white p-3 rounded-xl border border-[#D8E4EE] shadow-sm">
          <QRCodeSVG value={displayUrl} size={128} bgColor="#ffffff" fgColor="#1A3A5C" level="M" />
        </div>
        {/* URL + instructions */}
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-2">Display URL</div>
          <div className="flex items-center gap-2 flex-wrap">
            <code className="flex-1 min-w-0 text-[13px] font-mono text-[#1A3A5C] bg-[#F0F7FF] border border-[#D8E4EE] rounded-lg px-3 py-2 truncate block">
              {displayUrl}
            </code>
            <button
              onClick={copyUrl}
              className="shrink-0 text-xs font-semibold px-3 py-2 rounded-lg border border-[#D1DDE8] bg-white text-[#1A3A5C] hover:bg-[#F0F7FF] transition-colors"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <div className="mt-4 flex flex-col gap-1.5 text-[12px] text-[#4A6B82]">
            <div className="flex items-start gap-2"><span className="text-[#4A90C4] font-bold mt-0.5">1.</span> On your TV, open a web browser (Chrome, Edge, or Firefox)</div>
            <div className="flex items-start gap-2"><span className="text-[#4A90C4] font-bold mt-0.5">2.</span> Navigate to the URL above, or scan the QR code with a phone and follow the link</div>
            <div className="flex items-start gap-2"><span className="text-[#4A90C4] font-bold mt-0.5">3.</span> Press <kbd className="text-[10px] bg-[#F0F7FF] border border-[#D8E4EE] rounded px-1.5 py-0.5 font-mono">F11</kbd> for fullscreen — ads will rotate automatically. F11 stays full screen when the screen updates itself; the on-screen button may not. On a Windows computer, use the full screen setup below so it never needs F11</div>
            <div className="flex items-start gap-2"><span className="text-[#4A90C4] font-bold mt-0.5">4.</span> Leave it on, and don&apos;t sign in on the TV. After about {`${AUTO_ASSIGN_HOURS} hours `}it&apos;s registered as this store&apos;s TV by itself, and ad views start counting</div>
          </div>
        </div>
      </div>
    </Card>
  );
}

// One command, pasted into PowerShell (as administrator) on the store's Windows
// TV computer: downloads public/screen-setup.ps1 and runs it for this store, so
// Chrome opens the screen full screen (kiosk) on every start-up.
function KioskSetupCard({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "https://communitybulletin.com").replace(/\/$/, "");
  // The user's own folder always exists (the Desktop may live in OneDrive instead)
  const file = `"$env:USERPROFILE\\screen-setup.ps1"`;
  const command =
    `Invoke-WebRequest -UseBasicParsing ${appUrl}/screen-setup.ps1 -OutFile ${file}; ` +
    `powershell -ExecutionPolicy Bypass -File ${file} -Slug ${slug} -StartNow -NightlyRestart 04:00`;

  function copyCommand() {
    navigator.clipboard.writeText(command).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const step = "flex items-start gap-2";
  const num = "text-[#4A90C4] font-bold mt-0.5";
  const kbd = "text-[10px] bg-[#F0F7FF] border border-[#D8E4EE] rounded px-1.5 py-0.5 font-mono";

  return (
    <Card className="border-[#D8E4EE] mb-6 overflow-hidden">
      <div className="px-6 py-4 border-b border-[#D8E4EE]">
        <h2 className="font-serif text-[18px] text-[#1A3A5C] m-0">Full screen on the store&apos;s Windows computer</h2>
        <p className="text-xs text-[#4A6B82] mt-1 mb-0">
          If the TV runs from a Windows computer, this makes the screen open full screen by itself every time the
          computer starts, with no clicking. Do it once per computer.
        </p>
      </div>
      <div className="px-6 py-5">
        <div className="flex flex-col gap-1.5 text-[12px] text-[#4A6B82] mb-4">
          <div className={step}><span className={num}>1.</span> On the TV computer (in person or by remote access), sign in as the Windows account the TV uses</div>
          <div className={step}><span className={num}>2.</span> Press Start, type <b>PowerShell</b>, right-click <b>Windows PowerShell</b> and choose <b>Run as administrator</b></div>
          <div className={step}><span className={num}>3.</span> Copy the command below, paste it into PowerShell (right-click pastes) and press <kbd className={kbd}>Enter</kbd>. Green [ok] lines mean it worked, and the screen goes full screen</div>
          <div className={step}><span className={num}>4.</span> If it asks for the Windows password, type it (it stays hidden) so Windows signs in by itself after a restart: the screen only opens once Windows is signed in. Press Enter if the account has no password. Then restart the computer once to check the screen comes back full screen by itself</div>
        </div>
        <div className="flex items-start gap-2">
          <code className="flex-1 min-w-0 text-[12px] font-mono text-[#1A3A5C] bg-[#F0F7FF] border border-[#D8E4EE] rounded-lg px-3 py-2 break-all block">
            {command}
          </code>
          <button
            onClick={copyCommand}
            className="shrink-0 text-xs font-semibold px-3 py-2 rounded-lg border border-[#D1DDE8] bg-white text-[#1A3A5C] hover:bg-[#F0F7FF] transition-colors"
          >
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
        <div className="mt-4 text-[11px] text-[#5B7D96] leading-relaxed">
          To leave full screen while remoted in, press <kbd className={kbd}>Alt</kbd>+<kbd className={kbd}>F4</kbd>; run the command again or restart to bring it back.
          The computer also restarts itself at 4:00 each night so a frozen screen recovers.
          Changed the TV computer&apos;s Windows password? Run the same command with <code className="font-mono">-NewPassword</code> added at the end and type the new password, or the computer stops at the sign-in screen after the next restart.
          To undo everything, run the same command with <code className="font-mono">-Uninstall</code> in place of <code className="font-mono">-StartNow -NightlyRestart 04:00</code>.{" "}
          <a href={`${appUrl}/screen-setup.ps1`} download className="text-[#4A90C4] hover:underline">Download the script</a> to see what it does.
        </div>
      </div>
    </Card>
  );
}

function DangerZoneCard({ location }: { location: Location }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const nameMatches = typed.trim().toLowerCase() === location.storeName.trim().toLowerCase();

  async function toggleActive() {
    setBusy(true);
    try {
      const res = await fetch(`/api/locations/${location.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !location.isActive }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      toast.success(location.isActive ? "Location deactivated" : "Location reactivated");
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteLocation() {
    setBusy(true);
    try {
      const res = await fetch(`/api/locations/${location.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      toast.success(`${location.storeName} deleted`);
      router.push("/dashboard/store-owner");
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || "Delete failed", { duration: 8000 });
      setBusy(false);
    }
  }

  return (
    <Card className="border-red-200 mt-6 overflow-hidden">
      <div className="px-6 py-4 border-b border-red-200 bg-red-50/50">
        <h2 className="font-serif text-[18px] text-red-800 m-0">Danger zone</h2>
        <p className="text-xs text-[#4A6B82] mt-1 mb-0">Admin only.</p>
      </div>
      <div className="px-6 py-4 flex items-start justify-between gap-4 flex-wrap border-b border-[#EDF2F7]">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-[#1A3A5C]">{location.isActive ? "Deactivate location" : "Reactivate location"}</div>
          <p className="text-xs text-[#4A6B82] mt-0.5 mb-0">
            {location.isActive
              ? "Takes it off its display screen and out of Post an Ad. All ads, payments and earnings are kept, and you can reactivate it any time."
              : "This location is inactive: its screen shows nothing and it can't be chosen for new ads."}
          </p>
        </div>
        <Button variant="outline" disabled={busy} onClick={toggleActive} className="text-[13px] border-[#D1DDE8]">
          {location.isActive ? "Deactivate" : "Reactivate"}
        </Button>
      </div>
      <div className="px-6 py-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-[#1A3A5C]">Delete location</div>
            <p className="text-xs text-[#4A6B82] mt-0.5 mb-0">
              Permanently removes the location and any unpaid draft ads. Only possible if it has never had a payment or earnings; otherwise deactivate it.
            </p>
          </div>
          {!confirming && (
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(true)} className="text-[13px] text-red-700 border-red-300 hover:bg-red-50">
              Delete…
            </Button>
          )}
        </div>
        {confirming && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50/50 p-4">
            <Label className="mb-1.5 block text-[12px] text-[#4A5568]">
              Type <strong>{location.storeName}</strong> to confirm
            </Label>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus className="h-10 text-sm bg-white border-[#D1DDE8] max-w-sm" />
            <div className="flex gap-2 mt-3">
              <Button disabled={!nameMatches || busy} onClick={deleteLocation} className="text-[13px] bg-red-600 hover:bg-red-700 text-white">
                {busy ? "Deleting…" : "Delete permanently"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => { setConfirming(false); setTyped(""); }} className="text-[13px]">
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function LocationDetailClient({
  location, initialAds, isAdmin, ownerOptions,
}: {
  location: Location;
  initialAds: Ad[];
  isAdmin: boolean;
  ownerOptions: { id: string; name: string; email: string; role: string }[];
}) {
  const [adList, setAdList] = useState<Ad[]>(initialAds);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const [editMode, setEditMode] = useState(false);
  const [logoUrl, setLogoUrl] = useState(location.logoUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);

  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<EditFormData>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      storeName:         location.storeName,
      storeNumber:       location.storeNumber ?? "",
      displayName:       location.displayName ?? "",
      addressLine1:      location.addressLine1,
      addressLine2:      location.addressLine2 ?? "",
      countryId:         location.countryId,
      stateId:           location.stateId,
      cityId:            location.cityId,
      postalCodeId:      location.postalCodeId,
      pricePerRunCents: location.pricePerRunCents,
      shareRateBps:      location.shareRateBps,
      equipmentProvided: location.equipmentProvided,
      dailyCustomers:    location.dailyCustomers,
      description:       location.description ?? "",
      category:          location.category ?? "",
      businessHours:     location.businessHours ?? "",
      logoUrl:           location.logoUrl ?? "",
      storeOwnerId:      location.storeOwnerId,
    },
  });

  // price in dollars / share in percent for display in inputs
  const priceWatch = watch("pricePerRunCents");
  const shareWatch = watch("shareRateBps");
  const trafficWatch = watch("dailyCustomers");

  // Country → state → city → ZIP dropdowns, loaded only while editing
  const [countries,   setCountries]   = useState<Option[]>([]);
  const [states,      setStates]      = useState<Option[]>([]);
  const [cities,      setCities]      = useState<Option[]>([]);
  const [postalCodes, setPostalCodes] = useState<Option[]>([]);
  const watchedCountry = watch("countryId");
  const watchedState   = watch("stateId");
  const watchedCity    = watch("cityId");

  useEffect(() => {
    if (!editMode || countries.length) return;
    fetch("/api/geo/countries").then(r => r.json()).then(j => j.success && setCountries(j.data));
  }, [editMode, countries.length]);

  useEffect(() => {
    if (!editMode || !watchedCountry) return;
    fetch(`/api/geo/states?countryId=${watchedCountry}`).then(r => r.json()).then(j => j.success && setStates(j.data));
  }, [editMode, watchedCountry]);

  useEffect(() => {
    if (!editMode || !watchedState) return;
    fetch(`/api/geo/cities?stateId=${watchedState}`).then(r => r.json()).then(j => j.success && setCities(j.data));
  }, [editMode, watchedState]);

  useEffect(() => {
    if (!editMode || !watchedCity) return;
    fetch(`/api/geo/postal-codes?cityId=${watchedCity}`).then(r => r.json()).then(j => j.success && setPostalCodes(j.data));
  }, [editMode, watchedCity]);

  // Changing a level clears the levels below it (the current values stay when the form opens)
  function pickGeo(field: "countryId" | "stateId" | "cityId" | "postalCodeId", val: string) {
    const below = { countryId: ["stateId", "cityId", "postalCodeId"], stateId: ["cityId", "postalCodeId"], cityId: ["postalCodeId"], postalCodeId: [] }[field] as ("stateId" | "cityId" | "postalCodeId")[];
    setValue(field, val, { shouldValidate: true });
    for (const f of below) setValue(f, "");
    if (below.includes("stateId")) setStates([]);
    if (below.includes("cityId")) setCities([]);
    if (below.includes("postalCodeId")) setPostalCodes([]);
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "locations");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setLogoUrl(json.data.publicUrl);
      setValue("logoUrl", json.data.publicUrl);
      toast.success("Logo uploaded");
    } catch (e: any) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function moveAd(index: number, dir: -1 | 1) {
    const next = [...adList];
    const swap = index + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[index], next[swap]] = [next[swap], next[index]];
    setAdList(next.map((a, i) => ({ ...a, displayOrder: i })));
  }

  async function saveOrder() {
    setSaving(true);
    try {
      const order = adList.map((a, i) => ({ adId: a.id, displayOrder: i }));
      const res = await fetch(`/api/locations/${location.id}/ads`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      toast.success("Carousel order saved!");
    } catch (e: any) {
      toast.error(e.message || "Failed to save order");
    } finally {
      setSaving(false);
    }
  }

  async function onEditSubmit(data: EditFormData) {
    try {
      const payload = { ...data, logoUrl: logoUrl || null };
      const res = await fetch(`/api/locations/${location.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      toast.success("Location updated!");
      setEditMode(false);
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || "Update failed");
    }
  }

  const approvedAds = adList.filter((a) => a.status === "approved");
  const shareRate = `${location.shareRateBps / 100}%`;

  return (
    <div className="max-w-[800px]">
      {/* Breadcrumb */}
      <div className="mb-6 text-[13px] text-[#4A6B82]">
        <Link href="/dashboard/store-owner" className="text-[#4A6B82] no-underline hover:underline">
          {isAdmin ? "All Locations" : "My Locations"}
        </Link>
        {" › "}
        <span className="text-[#1A3A5C]">{location.storeName}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          {/* Logo */}
          <div className="w-14 h-14 rounded-xl bg-[#F0F7FF] flex items-center justify-center shrink-0 overflow-hidden">
            {location.logoUrl
              ? <img src={location.logoUrl} alt={location.storeName} className="w-full h-full object-cover" />
              : <span className="text-2xl">🏪</span>
            }
          </div>
          <div>
            <h1 className="font-serif text-2xl font-bold text-[#1A3A5C] mb-1">
              {location.storeName}
              {location.storeNumber && <span className="text-[#E8563A] ml-2">#{location.storeNumber.replace(/^#/, "")}</span>}
            </h1>
            <div className="text-[13px] text-[#4A6B82]">
              {location.addressLine1} · {location.city.name}, {location.state.code} {location.postalCode.code}
            </div>
            <div className="text-[11px] text-[#5B7D96] mt-1 font-mono">/display/{location.slug}</div>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button asChild variant="outline" className="text-[13px] text-[#4A90C4] border-[#4A90C4] hover:bg-[#4A90C4]/10">
            <Link href={`/display/${location.slug}`} target="_blank">View Display ↗</Link>
          </Button>
          <Button asChild variant="outline" className="text-[13px]">
            <Link href={`/stores/${location.slug}`} target="_blank">Public Page ↗</Link>
          </Button>
          <Button
            onClick={() => setEditMode(!editMode)}
            className="text-[13px] bg-[#1A3A5C] text-white hover:bg-[#15304d] font-semibold"
          >
            {editMode ? "Cancel Edit" : "Edit Location"}
          </Button>
        </div>
      </div>

      {/* Info cards row */}
      {!editMode && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          <div className="bg-white rounded-xl border border-[#D8E4EE] p-4">
            <div className="text-[10px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-1">Price / 4 Weeks</div>
            <div className="text-lg font-bold text-[#1A3A5C]">{formatCents(location.pricePerRunCents, location.currency)}</div>
          </div>
          <div className="bg-white rounded-xl border border-[#D8E4EE] p-4">
            <div className="text-[10px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-1">Revenue Share</div>
            <div className="text-lg font-bold text-green-700">
              {shareRate}
            </div>
            <div className="text-[10px] text-[#5B7D96] mt-0.5">{location.equipmentProvided ? "owner provides equipment" : "platform equipment"}</div>
          </div>
          <div className="bg-white rounded-xl border border-[#D8E4EE] p-4">
            <div className="text-[10px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-1">Daily Shoppers</div>
            <div className="text-lg font-bold text-[#1A3A5C]">{location.dailyCustomers ? `~${formatShoppers(location.dailyCustomers)}` : "—"}</div>
            <div className="text-[10px] text-[#5B7D96] mt-0.5">
              {location.dailyCustomers
                ? `${formatCostPerThousand(costPerThousandCents(location.pricePerRunCents, location.dailyCustomers)!)} per 1,000 · ${formatTrafficDate(location.trafficUpdatedAt) ?? "store-reported"}`
                : isAdmin ? "Add in Edit" : "Not set"}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#D8E4EE] p-4">
            <div className="text-[10px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-1">Active Ads</div>
            <div className="text-lg font-bold text-[#1A3A5C]">{approvedAds.length}</div>
          </div>
          <div className="bg-white rounded-xl border border-[#D8E4EE] p-4">
            <div className="text-[10px] font-semibold text-[#4A6B82] uppercase tracking-wider mb-1">Category</div>
            <div className="text-sm font-semibold text-[#1A3A5C] truncate">{location.category || "—"}</div>
          </div>
        </div>
      )}

      {/* Display Screen Link + QR Code */}
      {!editMode && (
        <>
          <DisplayScreenCard slug={location.slug} />
          <KioskSetupCard slug={location.slug} />
        </>
      )}

      {/* Edit form */}
      {editMode && (
        <Card className="border-[#D8E4EE] mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="font-serif text-[17px] text-[#1A3A5C]">Edit Location Details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onEditSubmit)} noValidate className="flex flex-col gap-5">

              {/* Logo upload */}
              <div>
                <Label className="mb-2 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">
                  Logo
                </Label>
                <div className="flex items-center gap-4">
                  <div
                    className="w-16 h-16 rounded-xl bg-[#F0F7FF] border-2 border-dashed border-[#D1DDE8] flex items-center justify-center overflow-hidden cursor-pointer hover:border-[#4A90C4] transition-colors"
                    onClick={() => logoRef.current?.click()}
                  >
                    {logoUrl
                      ? <img src={logoUrl} alt="" className="w-full h-full object-cover" />
                      : <span className="text-2xl">🏪</span>
                    }
                  </div>
                  <div>
                    <Button type="button" variant="outline" size="sm" onClick={() => logoRef.current?.click()} disabled={uploading} className="text-xs">
                      {uploading ? "Uploading…" : logoUrl ? "Replace Logo" : "Upload Logo"}
                    </Button>
                    <p className="text-[10px] text-[#5B7D96] mt-1">JPG, PNG or WebP · max 10 MB</p>
                  </div>
                </div>
                <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleLogoChange} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Store name *</Label>
                  <Input {...register("storeName")} className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.storeName && "border-red-300 bg-red-50")} />
                  <FieldError msg={errors.storeName?.message} />
                </div>
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Store number</Label>
                  <Input {...register("storeNumber")} className="h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]" />
                </div>
              </div>

              <div>
                <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Display name (shown on screen)</Label>
                <Input {...register("displayName")} className="h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]" placeholder="Optional — defaults to store name" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Address line 1 *</Label>
                  <Input {...register("addressLine1")} className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.addressLine1 && "border-red-300 bg-red-50")} />
                  <FieldError msg={errors.addressLine1?.message} />
                </div>
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Address line 2</Label>
                  <Input {...register("addressLine2")} className="h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]" placeholder="Suite, floor, etc." />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Country *</Label>
                  <Select value={watch("countryId")} onValueChange={(val) => pickGeo("countryId", val)}>
                    <SelectTrigger className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.countryId && "border-red-300 bg-red-50")}>
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent>{countries.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FieldError msg={errors.countryId?.message} />
                </div>
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">State *</Label>
                  <Select value={watch("stateId")} onValueChange={(val) => pickGeo("stateId", val)} disabled={!states.length}>
                    <SelectTrigger className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.stateId && "border-red-300 bg-red-50")}>
                      <SelectValue placeholder="Select state" />
                    </SelectTrigger>
                    <SelectContent>{states.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FieldError msg={errors.stateId?.message} />
                </div>
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">City *</Label>
                  <Select value={watch("cityId")} onValueChange={(val) => pickGeo("cityId", val)} disabled={!cities.length}>
                    <SelectTrigger className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.cityId && "border-red-300 bg-red-50")}>
                      <SelectValue placeholder="Select city" />
                    </SelectTrigger>
                    <SelectContent>{cities.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FieldError msg={errors.cityId?.message} />
                </div>
                <div>
                  <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Postal code *</Label>
                  <Select value={watch("postalCodeId")} onValueChange={(val) => pickGeo("postalCodeId", val)} disabled={!postalCodes.length}>
                    <SelectTrigger className={cn("h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]", errors.postalCodeId && "border-red-300 bg-red-50")}>
                      <SelectValue placeholder="Select postal code" />
                    </SelectTrigger>
                    <SelectContent>{postalCodes.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <FieldError msg={errors.postalCodeId?.message} />
                </div>
              </div>

              <div>
                <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Category</Label>
                <Input {...register("category")} className="h-10 text-sm bg-[#F7F9FC] border-[#D1DDE8]" placeholder="e.g. Grocery, Coffee Shop, Gym…" />
              </div>

              <div>
                <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Description</Label>
                <textarea
                  {...register("description")}
                  rows={3}
                  placeholder="Brief description of your store, foot traffic, audience…"
                  className="w-full rounded-md border border-[#D1DDE8] bg-[#F7F9FC] px-3 py-2 text-sm text-[#1A3A5C] resize-none focus:outline-none focus:ring-2 focus:ring-[#4A90C4]/40"
                />
              </div>

              <div>
                <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">Business hours</Label>
                <textarea
                  {...register("businessHours")}
                  rows={3}
                  placeholder={"Mon–Fri: 8am–9pm\nSat–Sun: 9am–7pm"}
                  className="w-full rounded-md border border-[#D1DDE8] bg-[#F7F9FC] px-3 py-2 text-sm text-[#1A3A5C] resize-none focus:outline-none focus:ring-2 focus:ring-[#4A90C4]/40"
                />
              </div>

              {/* Pricing & revenue share — set by CommunityBulletin admins */}
              {isAdmin ? (
                <div className="bg-[#F7F9FC] rounded-xl p-4 border border-[#D8E4EE] flex flex-col gap-4">
                  <div className="text-[11px] font-semibold text-[#4A6B82] uppercase tracking-[0.04em]">Owner, Pricing &amp; Revenue Share · admin only</div>
                  <div>
                    <Label htmlFor="storeOwnerId" className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">
                      Store owner
                    </Label>
                    <select
                      id="storeOwnerId"
                      {...register("storeOwnerId")}
                      className="h-10 w-full rounded-md border border-[#D1DDE8] bg-white px-3 text-sm text-[#1A3A5C]"
                    >
                      {ownerOptions.map((o) => (
                        <option key={o.id} value={o.id}>{o.name} ({o.email}){o.role === "admin" ? " · Community Bulletin" : ""}</option>
                      ))}
                    </select>
                    <p className="text-[10px] text-[#5B7D96] mt-1.5">This account manages the store and earns its share of new payments. Earnings already recorded don&apos;t move. Not listed? Make them a store owner in the Admin Panel first.</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">
                        Price per 4 weeks ($) *
                      </Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4A6B82] text-sm">$</span>
                        <Input
                          type="number"
                          min={MIN_PRICE_PER_RUN_CENTS / 100}
                          max={MAX_PRICE_PER_RUN_CENTS / 100}
                          step={1}
                          value={Math.round(priceWatch / 100)}
                          onChange={(e) => setValue("pricePerRunCents", Math.round(Number(e.target.value) * 100), { shouldValidate: true })}
                          className={cn("h-10 pl-6 text-sm bg-white border-[#D1DDE8]", errors.pricePerRunCents && "border-red-300 bg-red-50")}
                        />
                      </div>
                      <FieldError msg={errors.pricePerRunCents?.message} />
                      <p className="text-[10px] text-[#5B7D96] mt-1.5">What advertisers pay for one 4-week run at this store. Applies to new purchases and renewals.</p>
                    </div>
                    <div>
                      <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">
                        Store owner share (%) *
                      </Label>
                      <div className="flex items-center gap-2">
                        <div className="relative w-28">
                          <Input
                            type="number"
                            min={0}
                            max={MAX_SHARE_RATE_BPS / 100}
                            step={0.5}
                            value={shareWatch / 100}
                            onChange={(e) => setValue("shareRateBps", Math.round(Number(e.target.value) * 100), { shouldValidate: true })}
                            className={cn("h-10 pr-7 text-sm bg-white border-[#D1DDE8]", errors.shareRateBps && "border-red-300 bg-red-50")}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A6B82] text-sm">%</span>
                        </div>
                        {[{ pct: 50, hint: "own equipment" }, { pct: 25, hint: "we supply" }].map(({ pct, hint }) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setValue("shareRateBps", pct * 100, { shouldValidate: true })}
                            className={cn(
                              "px-3 py-1.5 rounded-full border text-xs",
                              shareWatch === pct * 100
                                ? "bg-[#1A3A5C] border-[#1A3A5C] text-white font-semibold"
                                : "bg-white border-[#D8E4EE] text-[#4A6B82] hover:border-[#1A3A5C]"
                            )}
                          >
                            {pct}% <span className="opacity-70">· {hint}</span>
                          </button>
                        ))}
                      </div>
                      <FieldError msg={errors.shareRateBps?.message} />
                      <p className="text-[10px] text-[#5B7D96] mt-1.5">Owner earns this % of each ad price after card fees. Changes apply to new payments only.</p>
                    </div>
                  </div>
                  <div>
                    <Label className="mb-1.5 text-[11px] font-semibold text-[#4A5568] uppercase tracking-[0.04em]">
                      Average daily customers
                    </Label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <Input
                        type="number"
                        min={0}
                        step={10}
                        placeholder="e.g. 500"
                        value={trafficWatch ?? ""}
                        onChange={(e) => setValue("dailyCustomers", e.target.value === "" ? null : Math.round(Number(e.target.value)), { shouldValidate: true })}
                        className={cn("h-10 w-36 text-sm bg-white border-[#D1DDE8]", errors.dailyCustomers && "border-red-300 bg-red-50")}
                      />
                      {trafficWatch ? (
                        <span className="text-xs text-[#4A6B82]">
                          ≈ <strong className="text-[#1A3A5C]">{formatCostPerThousand(costPerThousandCents(priceWatch, trafficWatch)!)}</strong> per 1,000 shoppers at {formatCents(priceWatch, location.currency)} per 4 weeks
                        </span>
                      ) : null}
                    </div>
                    <FieldError msg={errors.dailyCustomers?.message} />
                    <p className="text-[10px] text-[#5B7D96] mt-1.5">As reported by the store (e.g. daily register transactions). Shown to advertisers as &ldquo;~500 shoppers a day&rdquo;, dated when you change it. Leave blank to hide.</p>
                  </div>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      {...register("equipmentProvided", {
                        // Who supplies the equipment sets the standard share: 50% theirs, 25% ours
                        onChange: (e) => setValue("shareRateBps", e.target.checked ? SHARE_OWN_EQUIPMENT_BPS : SHARE_WE_SUPPLY_BPS, { shouldValidate: true, shouldDirty: true }),
                      })}
                      className="w-4 h-4 rounded border-[#D1DDE8] accent-[#1A3A5C]"
                    />
                    <span className="text-sm text-[#1A3A5C]">
                      Store owner provides the TV, Wi-Fi &amp; hardware
                      <span className="block text-[11px] text-[#5B7D96]">Changing this sets the share: ticked 50%, unticked (we supply) 25%. Applies to new payments only.</span>
                    </span>
                  </label>
                </div>
              ) : (
                <div className="bg-[#F7F9FC] rounded-xl p-4 border border-[#D8E4EE] text-sm text-[#4A6B82]">
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    <span>Price / 4 weeks: <strong className="text-[#1A3A5C]">{formatCents(location.pricePerRunCents, location.currency)}</strong></span>
                    <span>Your share: <strong className="text-[#1A3A5C]">{location.shareRateBps / 100}%</strong></span>
                  </div>
                  <p className="text-[11px] text-[#5B7D96] mt-1.5 mb-0">Pricing and revenue share are set by CommunityBulletin. Contact us to discuss changes.</p>
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" disabled={isSubmitting} className="bg-green-700 text-white hover:bg-green-800">
                  {isSubmitting ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Carousel order */}
      <Card className="border-[#D8E4EE] mb-6 overflow-hidden">
        <div className="px-6 py-4 flex items-center justify-between border-b border-[#D8E4EE]">
          <div>
            <h2 className="font-serif text-[18px] text-[#1A3A5C] m-0">Carousel Order</h2>
            <p className="text-xs text-[#4A6B82] mt-1 mb-0">
              {approvedAds.length} approved ad{approvedAds.length !== 1 ? "s" : ""} · Use ↑↓ to reorder
            </p>
          </div>
          {approvedAds.length > 1 && (
            <Button onClick={saveOrder} disabled={saving} className="bg-[#1A3A5C] text-white hover:bg-[#15304d] text-[13px] font-semibold">
              {saving ? "Saving…" : "Save Order"}
            </Button>
          )}
        </div>

        {approvedAds.length === 0 ? (
          <div className="p-8 text-center text-[#4A6B82] text-sm">No approved ads at this location yet.</div>
        ) : (
          <div>
            {adList.filter(a => a.status === "approved").map((ad, idx, arr) => (
              <div key={ad.id} className={cn("flex items-center gap-3.5 px-6 py-3", idx < arr.length - 1 && "border-b border-[#D8E4EE]")}>
                <div className="flex flex-col gap-0.5">
                  <button
                    onClick={() => moveAd(adList.indexOf(ad), -1)}
                    disabled={idx === 0}
                    className={cn("w-6 h-6 rounded border border-[#D8E4EE] bg-transparent text-xs leading-none", idx === 0 ? "cursor-not-allowed text-[#D8E4EE]" : "cursor-pointer text-[#1A3A5C] hover:bg-[#F7F9FC]")}
                  >▲</button>
                  <button
                    onClick={() => moveAd(adList.indexOf(ad), 1)}
                    disabled={idx === arr.length - 1}
                    className={cn("w-6 h-6 rounded border border-[#D8E4EE] bg-transparent text-xs leading-none", idx === arr.length - 1 ? "cursor-not-allowed text-[#D8E4EE]" : "cursor-pointer text-[#1A3A5C] hover:bg-[#F7F9FC]")}
                  >▼</button>
                </div>
                <div className="w-6 text-center text-xs text-[#5B7D96] font-semibold">{idx + 1}</div>
                <img src={ad.imageUrl} alt={ad.title} className="w-16 h-11 object-cover rounded-md shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-[#1A3A5C]">{ad.title}</div>
                  <div className="text-xs text-[#4A6B82]">
                    {new Date(ad.startedAt).toLocaleDateString()} – {new Date(ad.endedAt).toLocaleDateString()} · by {ad.user.name}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* All ads */}
      <Card className="border-[#D8E4EE] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D8E4EE]">
          <h2 className="font-serif text-[18px] text-[#1A3A5C] m-0">All Ads at This Location</h2>
          <p className="text-xs text-[#4A6B82] mt-1 mb-0">{adList.length} total</p>
        </div>
        {adList.length === 0 ? (
          <div className="p-8 text-center text-[#4A6B82] text-sm">No ads submitted yet.</div>
        ) : (
          adList.map((ad, idx) => {
            const badgeProps = STATUS_BADGE[ad.status] ?? STATUS_BADGE.pending;
            return (
              <div key={ad.id} className={cn("flex items-center gap-3.5 px-6 py-3", idx < adList.length - 1 && "border-b border-[#D8E4EE]")}>
                <img src={ad.imageUrl} alt={ad.title} className="w-[60px] h-[42px] object-cover rounded-md shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-[#1A3A5C] mb-0.5">{ad.title}</div>
                  <div className="text-xs text-[#4A6B82]">by {ad.user.name} · {new Date(ad.createdAt).toLocaleDateString()}</div>
                </div>
                <Badge variant={badgeProps.variant} className={badgeProps.className}>
                  {ad.status.charAt(0).toUpperCase() + ad.status.slice(1)}
                </Badge>
                <Link href={`/dashboard/user/ads/${ad.id}`} className="text-xs text-[#4A90C4] no-underline hover:underline shrink-0">Details</Link>
              </div>
            );
          })
        )}
      </Card>

      {isAdmin && <DangerZoneCard location={location} />}
    </div>
  );
}
