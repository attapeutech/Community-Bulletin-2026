"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isPhone, screenNameFor } from "@/lib/screen-names";

export type ScreenRow = {
  id: string;
  ip: string | null;
  userAgent: string | null;
  currentPath: string | null;
  label: string | null;
  locationId: string | null;
  locationName: string | null;
  locationAddress: string | null;
  assignedBy: string | null;
  showingSince: string | null;
  signedIn: boolean;
  checkins: number;
  firstSeenAt: string;
  lastSeenAt: string;
};

type LocationOption = { id: string; storeName: string; displayName: string | null; storeNumber: string | null; slug: string };

/** "Windows · Chrome", "Linux · Chrome", "iPhone · Safari" */
function deviceSummary(ua: string | null) {
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /CrOS/.test(ua) ? "ChromeOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac"
    : /Linux/.test(ua) ? "Linux" : "Other";
  const browser = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${browser}`;
}

function ago(fromIso: string, nowIso: string) {
  const mins = Math.max(0, Math.round((Date.parse(nowIso) - Date.parse(fromIso)) / 60_000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

function duration(fromIso: string, toIso: string) {
  const mins = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h ${mins % 60} min`;
  return `${Math.floor(hours / 24)} days`;
}

function ScreenCard({ screen, locations, nowIso }: { screen: ScreenRow; locations: LocationOption[]; nowIso: string }) {
  const router = useRouter();
  const [locationId, setLocationId] = useState(screen.locationId ?? "");
  const [label, setLabel] = useState(screen.label ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = locationId !== (screen.locationId ?? "") || label !== (screen.label ?? "");
  const online = Date.parse(nowIso) - Date.parse(screen.lastSeenAt) < 3 * 60_000;

  // Not assigned, but showing one store's page: offer that store in one click
  const showing = screen.locationId ? null : locations.find((l) => screen.currentPath === `/display/${l.slug}` || screen.currentPath === `/display/${l.id}`);
  const person = screen.signedIn ? "Someone is signed in on this browser, so it's probably a computer, not the store's TV."
    : isPhone(screen.userAgent) ? "This is a phone, not the store's TV." : null;

  // Choosing a store fills in the name, unless one was typed
  function pickStore(id: string) {
    const before = locations.find((l) => l.id === locationId);
    const next = locations.find((l) => l.id === id);
    if (!label.trim() || (before && label === screenNameFor(before))) setLabel(next ? screenNameFor(next) : "");
    setLocationId(id);
  }

  async function save(to = { locationId, label }) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/screens/${encodeURIComponent(screen.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locationId: to.locationId || null, label: to.label || null }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      const store = locations.find((l) => l.id === to.locationId);
      setLocationId(to.locationId);
      setLabel(to.label);
      toast.success(store ? `Assigned to ${store.storeName}. The screen switches within a minute.` : "Saved");
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-[#D8E4EE] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-block w-2 h-2 rounded-full ${online ? "bg-green-500" : "bg-slate-300"}`} />
            <span className="font-semibold text-[#1A3A5C] text-sm">{screen.label || deviceSummary(screen.userAgent)}</span>
            {screen.locationName && (
              <span className="text-[11px] font-semibold text-green-800 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
                {screen.locationName}
              </span>
            )}
            {screen.locationId && screen.assignedBy === "auto" && <span className="text-[11px] text-[#4A6B82]">added automatically</span>}
          </div>
          <div className="text-xs text-[#4A6B82] mt-1">
            {screen.label ? `${deviceSummary(screen.userAgent)} · ` : ""}Showing{" "}
            {/* Reported by the screen itself, so only same-site paths become links */}
            {screen.currentPath && /^\/(?!\/)/.test(screen.currentPath) ? (
              <a href={screen.currentPath} target="_blank" rel="noopener noreferrer" className="text-[#4A90C4] hover:underline">
                <code className="text-[11px]">{screen.currentPath}</code> ↗
              </a>
            ) : (
              <code className="text-[11px]">{screen.currentPath ?? "—"}</code>
            )}{" "}
            · IP {screen.ip ?? "—"}
          </div>
          {/* The assigned store's location: opens Google Maps */}
          {screen.locationAddress && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${screen.locationName ?? ""}, ${screen.locationAddress}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in Maps"
              className="mt-1.5 inline-flex items-start gap-1 text-xs text-[#1A3A5C] hover:underline"
            >
              <MapPin size={13} className="text-[#E8563A] shrink-0 mt-px" aria-hidden="true" />
              {screen.locationAddress}
            </a>
          )}
        </div>
        <div className="text-right text-xs text-[#4A6B82]">
          <div><strong className="text-[#1A3A5C]">{online ? "Online" : `Last seen ${ago(screen.lastSeenAt, nowIso)}`}</strong></div>
          {screen.showingSince && <div>On this page for {duration(screen.showingSince, screen.lastSeenAt)} without a break</div>}
          <div>First seen {new Date(screen.firstSeenAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })} · {screen.checkins.toLocaleString()} check-ins</div>
        </div>
      </div>
      {person && !screen.locationId && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-0 mb-3">{person}</p>}
      {showing && !person && (
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <Button onClick={() => save({ locationId: showing.id, label: label.trim() || screenNameFor(showing) })} disabled={saving} className="h-9 text-[13px] bg-green-700 hover:bg-green-800 text-white">
            This is the {screenNameFor(showing)}
          </Button>
          <span className="text-xs text-[#4A6B82]">Assigns and names it in one click</span>
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <select
          aria-label="Store"
          value={locationId}
          onChange={(e) => pickStore(e.target.value)}
          className="h-9 rounded-md border border-[#D1DDE8] bg-[#F7F9FC] px-2.5 text-sm text-[#1A3A5C] min-w-[200px]"
        >
          <option value="">Not assigned</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>{l.storeName}{l.storeNumber ? ` #${l.storeNumber.replace(/^#/, "")}` : ""}</option>
          ))}
        </select>
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          aria-label="Screen name"
          placeholder="Name (e.g. Fast Eddies TV)"
          maxLength={80}
          className="h-9 text-sm bg-[#F7F9FC] border-[#D1DDE8] w-56"
        />
        <Button onClick={() => save()} disabled={!dirty || saving} className="h-9 text-[13px] bg-[#1A3A5C] hover:bg-[#15304d] text-white">
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

export default function ScreensClient({ screens, locations, nowIso }: { screens: ScreenRow[]; locations: LocationOption[]; nowIso: string }) {
  if (!screens.length) {
    return (
      <div className="bg-white rounded-xl border border-[#D8E4EE] p-10 text-center text-sm text-[#4A6B82]">
        No screens have checked in yet. Screens report in about once a minute after the latest version is deployed.
      </div>
    );
  }
  // Store TVs first; everything else is mostly people looking at a screen page
  const groups = [
    { title: "Store TVs", note: null, rows: screens.filter((s) => s.locationId) },
    {
      title: "Other browsers",
      note: "Not assigned to a store. Most are people looking at a screen on their computer or phone, so you can ignore them.",
      rows: screens.filter((s) => !s.locationId),
    },
  ].filter((g) => g.rows.length);
  return (
    <div className="flex flex-col gap-8">
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="font-serif text-lg font-bold text-[#1A3A5C] m-0">{g.title} <span className="font-sans text-sm font-normal text-[#4A6B82]">({g.rows.length})</span></h2>
          {g.note && <p className="text-xs text-[#4A6B82] mt-1 mb-0">{g.note}</p>}
          <div className="flex flex-col gap-3 mt-3">
            {g.rows.map((s) => <ScreenCard key={`${s.id}:${s.locationId}:${s.label}`} screen={s} locations={locations} nowIso={nowIso} />)}
          </div>
        </section>
      ))}
    </div>
  );
}
