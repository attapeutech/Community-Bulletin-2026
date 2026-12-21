"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useDashboardSocket } from "@/lib/socket/client";
import { Check, X, RefreshCw, Trash2, MonitorPlay, Pencil, Link2, Copy, MessageSquare } from "lucide-react";
import { smsHref } from "@/lib/proposals";

import { hasQr, qrOffer } from "@/lib/ad-templates";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { AddUserPanel, TempPasswordNotice, type IssuedCredential } from "./UserCredentials";
import { AdvertiseSlideCard } from "./AdvertiseSlideCard";
import { DisplayDesignCard } from "./DisplayDesignCard";

const STATUS_BADGE_CLASS: Record<string, string> = {
  pending:   "bg-amber-100 text-amber-900 border-amber-300",
  approved:  "bg-green-100 text-green-800 border-green-300",
  denied:    "bg-red-100 text-red-800 border-red-300",
  expired:   "bg-slate-100 text-slate-600 border-slate-300",
  cancelled: "bg-slate-100 text-slate-600 border-slate-300",
};

// Payment status: its own colour and dot, so "unpaid" stands out in the All Ads list
const PAYMENT_BADGE: Record<string, { label: string; cls: string; dot: string }> = {
  unpaid:         { label: "Unpaid",         cls: "bg-orange-50 text-orange-800 border-orange-300", dot: "bg-orange-500 animate-pulse" },
  paid:           { label: "Paid",           cls: "bg-emerald-50 text-emerald-800 border-emerald-300", dot: "bg-emerald-500" },
  refund_pending: { label: "Refund pending", cls: "bg-violet-50 text-violet-800 border-violet-300", dot: "bg-violet-500 animate-pulse" },
  refunded:       { label: "Refunded",       cls: "bg-violet-50 text-violet-700 border-violet-200", dot: "bg-violet-400" },
  failed:         { label: "Payment failed", cls: "bg-red-50 text-red-800 border-red-300", dot: "bg-red-500" },
  free:           { label: "Free · store owner", cls: "bg-sky-50 text-sky-800 border-sky-300", dot: "bg-sky-500" },
  community:      { label: "Community · no charge", cls: "bg-teal-50 text-teal-800 border-teal-300", dot: "bg-teal-500" },
};

function PaymentBadge({ status, community }: { status: string; community?: boolean }) {
  const b = PAYMENT_BADGE[community && status === "free" ? "community" : status] ?? { label: status, cls: "bg-slate-50 text-slate-600 border-slate-200", dot: "bg-slate-400" };
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[11px] font-semibold border rounded-full px-2.5 py-0.5", b.cls)}>
      <span className={cn("inline-block w-1.5 h-1.5 rounded-full", b.dot)} aria-hidden="true" />
      {b.label}
    </span>
  );
}

const ROLE_BADGE_CLASS: Record<string, string> = {
  user:        "bg-slate-100 text-slate-600 border-slate-200",
  store_owner: "bg-blue-100 text-blue-800 border-blue-200",
  approver:    "bg-yellow-100 text-yellow-800 border-yellow-200",
  admin:       "bg-red-100 text-red-800 border-red-200",
};

const ROLE_LABEL: Record<string, string> = {
  user: "User",
  store_owner: "Store Owner",
  approver: "Approver",
  admin: "Admin",
};

type Stats = {
  totalAds: number;
  pendingAds: number;
  approvedAds: number;
  deniedAds: number;
  totalUsers: number;
  totalLocations: number;
  totalRevenueCents: number;
  cbKeepsCents: number;
  totalViews: number;
  totalWebsiteClicks: number;
};

type User = {
  id: string;
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  lastLogoutAt: string | null;
  banned: boolean;
  banReason: string | null;
};

type Ad = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  status: string;
  paymentStatus: string;
  communityOrg: string | null;   // a community ad, posted free for this nonprofit
  reviewNote: string | null;
  startedAt: string;
  endedAt: string;
  createdAt: string;
  contactPhone: string | null;
  contactAddress: string | null;
  contactWebsite: string | null;
  showPhone: boolean;
  showAddress: boolean;
  showWebsite: boolean;
  viewCount: number;
  websiteClickCount: number;
  qrScanCount: number;
  directionsClickCount: number;
  callClickCount: number;
  user: { id: string; name: string; email: string; phone?: string | null; role: string };
  location: { id: string; storeName: string; storeNumber: string | null; slug: string; storeOwnerId: string };
};

const PAGE_SIZE = 10;

function Paginator({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  const totalPages = Math.ceil(total / PAGE_SIZE);
  if (totalPages <= 1) return null;

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
    .reduce<(number | "…")[]>((acc, p, i, arr) => {
      if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push("…");
      acc.push(p);
      return acc;
    }, []);

  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-[#D8E4EE] bg-[#F7F9FC]">
      <span className="text-[11px] text-[#4A6B82]">
        {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(page - 1)} disabled={page === 1}
          className="px-2.5 py-1 rounded border text-[11px] disabled:opacity-35 disabled:cursor-not-allowed border-[#D8E4EE] text-[#4A6B82] hover:border-[#4A90C4] hover:text-[#1A3A5C] bg-white cursor-pointer"
        >← Prev</button>
        {pages.map((p, i) =>
          p === "…"
            ? <span key={`d${i}`} className="px-1 text-[11px] text-[#9DB8CC]">…</span>
            : <button key={p} onClick={() => onChange(p as number)}
                className={cn("min-w-[28px] h-7 rounded border text-[11px] font-semibold",
                  page === p
                    ? "bg-[#1A3A5C] border-[#1A3A5C] text-white"
                    : "border-[#D8E4EE] text-[#4A6B82] hover:border-[#4A90C4] hover:text-[#1A3A5C] bg-white cursor-pointer"
                )}>{p}</button>
        )}
        <button
          onClick={() => onChange(page + 1)} disabled={page === totalPages}
          className="px-2.5 py-1 rounded border text-[11px] disabled:opacity-35 disabled:cursor-not-allowed border-[#D8E4EE] text-[#4A6B82] hover:border-[#4A90C4] hover:text-[#1A3A5C] bg-white cursor-pointer"
        >Next →</button>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, accentClass, onClick }: { label: string; value: string | number; sub?: string; accentClass?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "flex-1 basis-40 bg-white rounded-xl border border-[#D8E4EE] px-6 py-5 transition-colors",
        onClick && "cursor-pointer hover:border-[#4A90C4] hover:bg-[#F7FAFD]"
      )}
    >
      <div className="text-[11px] font-semibold text-[#4A6B82] uppercase tracking-[0.05em] mb-2">{label}</div>
      <div className={cn("text-[28px] font-bold leading-none", accentClass ?? "text-[#1A3A5C]")}>{value}</div>
      {sub && <div className="text-xs text-[#4A6B82] mt-1">{sub}</div>}
      {onClick && <div className="text-[10px] text-[#5B7D96] mt-2">Click to view →</div>}
    </div>
  );
}

// ─── Admin Edit Dialog ────────────────────────────────────────────────────────────────────────────────

type EditDraft = {
  title: string;
  description: string;
  status: string;
  paymentStatus: string;
  startedAt: string;
  endedAt: string;
  displayOrder: number;
  contactPhone: string;
  contactAddress: string;
  contactWebsite: string;
  showPhone: boolean;
  showAddress: boolean;
  showWebsite: boolean;
};

function toDatetimeLocal(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function AdminEditAdDialog({
  ad,
  onClose,
  onSaved,
}: {
  ad: Ad;
  onClose: () => void;
  onSaved: (updated: Partial<Ad>) => void;
}) {
  const [draft, setDraft] = useState<EditDraft>({
    title:          ad.title,
    description:    ad.description    ?? "",
    status:         ad.status,
    paymentStatus:  ad.paymentStatus,
    startedAt:      toDatetimeLocal(ad.startedAt),
    endedAt:        toDatetimeLocal(ad.endedAt),
    displayOrder:   0,
    contactPhone:   ad.contactPhone   ?? "",
    contactAddress: ad.contactAddress ?? "",
    contactWebsite: ad.contactWebsite ?? "",
    showPhone:      ad.showPhone,
    showAddress:    ad.showAddress,
    showWebsite:    ad.showWebsite,
  });
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [newImageUrl, setNewImageUrl] = useState<string | null>(null);
  const [uploading,   setUploading]   = useState(false);
  const [uploadErr,   setUploadErr]   = useState<string | null>(null);

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "ads");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? "Upload failed");
      setNewImageUrl(json.data.publicUrl);
    } catch (e: any) {
      setUploadErr(e.message ?? "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  const set = (k: keyof EditDraft, v: string | number | boolean) => {
    setDraft(d => ({ ...d, [k]: v }));
    setFieldErrors(e => { const n = { ...e }; delete n[k as string]; return n; });
  };

  const fe = (k: string) => fieldErrors[k]
    ? <p className="text-[11px] text-red-600 mt-1">{fieldErrors[k]}</p>
    : null;

  async function save() {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    try {
      const res = await fetch(`/api/admin/ads/${ad.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title:          draft.title.trim(),
          description:    draft.description.trim() || null,
          status:         draft.status,
          paymentStatus:  draft.paymentStatus,
          startedAt:      new Date(draft.startedAt).toISOString(),
          endedAt:        new Date(draft.endedAt).toISOString(),
          displayOrder:   Number(draft.displayOrder),
          ...(newImageUrl ? { imageUrl: newImageUrl } : {}),
          contactPhone:   draft.contactPhone.trim()   || null,
          contactAddress: draft.contactAddress.trim() || null,
          contactWebsite: draft.contactWebsite.trim() || null,
          showPhone:      draft.showPhone,
          showAddress:    draft.showAddress,
          showWebsite:    draft.showWebsite,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        if (json.details?.length) {
          const fe: Record<string, string> = {};
          for (const d of json.details) {
            const field = d.path?.[0] as string | undefined;
            if (field) fe[field] = d.message;
          }
          setFieldErrors(fe);
          throw new Error("Please fix the highlighted fields.");
        }
        throw new Error(json.error ?? "Save failed");
      }
      toast.success("Ad updated successfully");
      onSaved({
        title:          draft.title.trim(),
        description:    draft.description.trim() || null,
        status:         draft.status as Ad["status"],
        paymentStatus:  draft.paymentStatus as Ad["paymentStatus"],
        startedAt:      new Date(draft.startedAt).toISOString(),
        endedAt:        new Date(draft.endedAt).toISOString(),
        ...(newImageUrl ? { imageUrl: newImageUrl } : {}),
        contactPhone:   draft.contactPhone.trim()   || null,
        contactAddress: draft.contactAddress.trim() || null,
        contactWebsite: draft.contactWebsite.trim() || null,
        showPhone:      draft.showPhone,
        showAddress:    draft.showAddress,
        showWebsite:    draft.showWebsite,
      });
      onClose();
    } catch (e: any) {
      setError(e.message ?? "Unknown error");
    } finally {
      setSaving(false);
    }
  }

  const labelCls = "text-[11px] font-semibold text-[#4A6B82] uppercase tracking-wide mb-1 block";
  const inputCls = "w-full border border-[#D8E4EE] rounded-lg px-3 py-2 text-sm text-[#1A3A5C] bg-[#FAFCFF] outline-none focus:border-[#4A90C4]";
  const selectCls = `${inputCls} appearance-none cursor-pointer`;

  return (
    <>
      {/* Backdrop */}
      <div onClick={onClose} className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" />

      {/* Dialog */}
      <div className="fixed z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(96vw,520px)] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-[#1A3A5C] px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Pencil size={15} className="text-white/70" />
            <span className="font-serif font-bold text-white text-[16px]">Edit Ad (Admin)</span>
          </div>
          <button onClick={onClose} className="text-white/50 hover:text-white text-xl leading-none bg-transparent border-none cursor-pointer">×</button>
        </div>

        {/* Ad thumbnail + id */}
        <div className="flex items-center gap-3 px-6 py-3 border-b border-[#EDF2F7] bg-[#F7FAFC] shrink-0">
          <label className="relative group cursor-pointer shrink-0" title="Click to replace image">
            <img src={newImageUrl ?? ad.imageUrl} alt="" className="w-12 h-9 object-cover rounded-md" />
            <div className="absolute inset-0 bg-black/50 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              {uploading
                ? <span className="text-white text-[9px] font-bold">…</span>
                : <span className="text-white text-[9px] font-bold leading-tight text-center">Replace</span>
              }
            </div>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleImageChange} disabled={uploading} />
          </label>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1A3A5C] truncate max-w-[280px]">{ad.title}</div>
            <div className="text-[10px] text-[#9DB8CC] font-mono">ID: {ad.id}</div>
            {newImageUrl && <div className="text-[10px] text-green-600 font-semibold mt-0.5">✓ New image ready to save</div>}
            {uploadErr  && <div className="text-[10px] text-red-600 mt-0.5">{uploadErr}</div>}
          </div>
          <span className="ml-auto text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 font-semibold shrink-0">Testing only — no emails sent</span>
        </div>

        {/* Form */}
        <div className="overflow-y-auto p-6 flex flex-col gap-4">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
          )}

          {/* Title */}
          <div>
            <label className={labelCls}>Title</label>
            <input className={`${inputCls} ${fieldErrors.title ? "border-red-400" : ""}`} value={draft.title} onChange={e => set("title", e.target.value)} />
            {fe("title")}
          </div>

          {/* Description */}
          <div>
            <label className={labelCls}>Description <span className="normal-case text-[#9DB8CC] font-normal">(optional)</span></label>
            <textarea className={`${inputCls} resize-none ${fieldErrors.description ? "border-red-400" : ""}`} rows={2} value={draft.description} onChange={e => set("description", e.target.value)} />
            {fe("description")}
          </div>

          {/* Contact fields */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={labelCls + " mb-0"}>Phone <span className="normal-case text-[#9DB8CC] font-normal">(optional)</span></label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[#4A6B82]">
                <input type="checkbox" checked={draft.showPhone} onChange={e => set("showPhone", e.target.checked)} className="accent-[#4A90C4]" />
                Show on display
              </label>
            </div>
            <input className={`${inputCls} ${fieldErrors.contactPhone ? "border-red-400" : ""}`} placeholder="e.g. (555) 123-4567" value={draft.contactPhone} onChange={e => {
              set("contactPhone", e.target.value);
              if (e.target.value.trim()) setDraft(d => ({ ...d, showPhone: true }));
            }} />
            {fe("contactPhone")}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={labelCls + " mb-0"}>Address <span className="normal-case text-[#9DB8CC] font-normal">(optional)</span></label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[#4A6B82]">
                <input type="checkbox" checked={draft.showAddress} onChange={e => set("showAddress", e.target.checked)} className="accent-[#4A90C4]" />
                Show on display
              </label>
            </div>
            <input className={`${inputCls} ${fieldErrors.contactAddress ? "border-red-400" : ""}`} placeholder="e.g. 123 Main St, City, State" value={draft.contactAddress} onChange={e => {
              set("contactAddress", e.target.value);
              if (e.target.value.trim()) setDraft(d => ({ ...d, showAddress: true }));
            }} />
            {fe("contactAddress")}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={labelCls + " mb-0"}>Website URL <span className="normal-case text-[#9DB8CC] font-normal">(optional)</span></label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-[#4A6B82]">
                <input type="checkbox" checked={draft.showWebsite} onChange={e => set("showWebsite", e.target.checked)} className="accent-[#4A90C4]" />
                Show on display
              </label>
            </div>
            <input className={`${inputCls} ${fieldErrors.contactWebsite ? "border-red-400" : ""}`} placeholder="https://example.com" value={draft.contactWebsite} onChange={e => {
              set("contactWebsite", e.target.value);
              if (e.target.value.trim()) setDraft(d => ({ ...d, showWebsite: true }));
            }} />
            {fe("contactWebsite")}
          </div>

          {/* Status + Payment status */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Status</label>
              <select className={`${selectCls} ${fieldErrors.status ? "border-red-400" : ""}`} value={draft.status} onChange={e => set("status", e.target.value)}>
                {["pending","approved","denied","expired","cancelled"].map(s => (
                  <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                ))}
              </select>
              {fe("status")}
            </div>
            <div>
              <label className={labelCls}>Payment Status</label>
              <select className={`${selectCls} ${fieldErrors.paymentStatus ? "border-red-400" : ""}`} value={draft.paymentStatus} onChange={e => set("paymentStatus", e.target.value)}>
                {["unpaid","paid","refunded","refund_pending","failed", ...(ad.paymentStatus === "free" ? ["free"] : [])].map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              {fe("paymentStatus")}
            </div>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Start date</label>
              <input type="datetime-local" className={`${inputCls} ${fieldErrors.startedAt ? "border-red-400" : ""}`} value={draft.startedAt} onChange={e => set("startedAt", e.target.value)} />
              {fe("startedAt")}
            </div>
            <div>
              <label className={labelCls}>End date</label>
              <input type="datetime-local" className={`${inputCls} ${fieldErrors.endedAt ? "border-red-400" : ""}`} value={draft.endedAt} onChange={e => set("endedAt", e.target.value)} />
              {fe("endedAt")}
            </div>
          </div>

          {/* Display order */}
          <div className="w-32">
            <label className={labelCls}>Display order</label>
            <input type="number" min={0} className={`${inputCls} ${fieldErrors.displayOrder ? "border-red-400" : ""}`} value={draft.displayOrder} onChange={e => set("displayOrder", Number(e.target.value))} />
            {fe("displayOrder")}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#EDF2F7] flex justify-end gap-3 shrink-0 bg-[#FAFCFF]">
          <Button variant="outline" size="sm" onClick={onClose} className="h-auto px-4 py-2 text-sm font-semibold border-[#D8E4EE] text-[#4A6B82]">
            Cancel
          </Button>
          <Button size="sm" disabled={saving} onClick={save} className="h-auto px-5 py-2 text-sm font-semibold bg-[#1A3A5C] hover:bg-[#14304d] text-white">
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────────

export default function AdminPanelClient({
  initialStats,
  initialUsers,
  initialAds,
  currentUserId,
}: {
  initialStats: Stats;
  initialUsers: User[];
  initialAds: Ad[];
  currentUserId: string;
}) {
  const [activeTab, setActiveTab] = useState<"overview" | "users" | "ads">("overview");
  const [stats] = useState<Stats>(initialStats);

  // Users state
  const [users, setUsers] = useState<User[]>(initialUsers);
  const [roleChanging, setRoleChanging] = useState<string | null>(null);
  const [userToast, setUserToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [banning, setBanning] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [issuedCredential, setIssuedCredential] = useState<IssuedCredential | null>(null);
  const [confirmReset, setConfirmReset] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [banReasonInput, setBanReasonInput] = useState<Record<string, string>>({});
  const [confirmBan, setConfirmBan] = useState<string | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);

  // Pagination
  const [userPage, setUserPage] = useState(1);
  const [adPage,   setAdPage]   = useState(1);

  // Ads state
  const [ads, setAds] = useState<Ad[]>(initialAds);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [userListSearch, setUserListSearch] = useState<string>("");
  const [adSearch, setAdSearch] = useState<string>("");
  const [overriding, setOverriding] = useState<string | null>(null);
  const [adToast, setAdToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [overrideNote, setOverrideNote] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [editingAd, setEditingAd] = useState<Ad | null>(null);
  // Pay link for an unpaid ad: the sales team texts or copies it; the advertiser pays with no sign-in
  const [payLink, setPayLink] = useState<{ adId: string; url: string; days: number } | null>(null);
  const [makingPayLink, setMakingPayLink] = useState<string | null>(null);

  async function makePayLink(adId: string) {
    setMakingPayLink(adId);
    try {
      const res = await fetch(`/api/admin/ads/${adId}/pay-link`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!json?.success) throw new Error(json?.error ?? "Couldn't make the pay link");
      setPayLink({ adId, url: json.data.url, days: json.data.days });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setMakingPayLink(null);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  }

  const payLinkMessage = (ad: Ad, url: string) =>
    `Hi ${ad.user.name.split(" ")[0]}, your ad "${ad.title}" for the Community Bulletin screen at ${ad.location.storeName} is ready. Pay here in a minute, no sign-in needed: ${url}`;

  // Force-refresh display screens
  const [refreshingSlug, setRefreshingSlug] = useState<string | null>(null);
  const uniqueLocations = [...new Map(ads.map(a => [a.location.slug, a.location])).values()];

  function showUserToast(msg: string, ok: boolean) {
    setUserToast({ msg, ok });
    setTimeout(() => setUserToast(null), 3500);
  }

  function showAdToast(msg: string, ok: boolean) {
    setAdToast({ msg, ok });
    setTimeout(() => setAdToast(null), 3500);
  }

  async function changeRole(userId: string, role: string) {
    setRoleChanging(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role } : u));
      showUserToast(`Role updated to ${ROLE_LABEL[role]}`, true);
    } catch (e: any) {
      showUserToast(e.message || "Failed to update role", false);
    } finally {
      setRoleChanging(null);
    }
  }

  async function resetUserPassword(u: User) {
    setResetting(u.id);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/reset-password`, { method: "POST" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setIssuedCredential({ name: u.name, email: u.email, tempPassword: json.data.tempPassword, expiresInDays: json.data.expiresInDays, isNewAccount: false });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) {
      showUserToast(e.message || "Failed to reset password", false);
    } finally {
      setResetting(null);
      setConfirmReset(null);
    }
  }

  async function setEmailVerified(userId: string, emailVerified: boolean) {
    setVerifying(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}/email-verified`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailVerified }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, emailVerified } : u));
      showUserToast(emailVerified ? "Email marked as confirmed" : "Email marked as unconfirmed", true);
    } catch (e: any) {
      showUserToast(e.message || "Failed to update email status", false);
    } finally {
      setVerifying(null);
    }
  }

  async function banUser(userId: string, banned: boolean) {
    setBanning(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}/ban`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ banned, banReason: banReasonInput[userId] ?? "" }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setUsers(prev => prev.map(u => u.id === userId
        ? { ...u, banned, banReason: banned ? (banReasonInput[userId] ?? null) : null }
        : u
      ));
      showUserToast(banned ? "User banned" : "User unbanned", true);
    } catch (e: any) {
      showUserToast(e.message || "Failed to update ban status", false);
    } finally {
      setBanning(null);
      setConfirmBan(null);
      setBanReasonInput(r => { const n = { ...r }; delete n[userId]; return n; });
    }
  }

  async function deleteUser(userId: string) {
    setDeletingUser(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setUsers(prev => prev.filter(u => u.id !== userId));
      setAds(prev => prev.filter(a => a.user.id !== userId));
      showUserToast("User and all related data deleted", true);
    } catch (e: any) {
      showUserToast(e.message || "Failed to delete user", false);
    } finally {
      setDeletingUser(null);
      setConfirmDeleteUser(null);
    }
  }

  async function overrideAdStatus(adId: string, status: string) {
    if ((status === "denied" || status === "cancelled") && !(overrideNote[adId] ?? "").trim()) {
      showAdToast(`A review note is required when ${status === "denied" ? "denying" : "cancelling"} an ad.`, false);
      return;
    }
    setOverriding(adId);
    try {
      const res = await fetch("/api/admin/ads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adId, status, reviewNote: overrideNote[adId] ?? "" }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setAds(prev => prev.map(a => a.id === adId ? { ...a, status, reviewNote: overrideNote[adId] ?? a.reviewNote } : a));
      showAdToast("Ad status overridden", true);
    } catch (e: any) {
      showAdToast(e.message || "Override failed", false);
    } finally {
      setOverriding(null);
    }
  }

  // A store owner's ad at their own store, or a community ad: live with no payment
  async function approveFree(ad: Ad) {
    const ends = new Date(ad.endedAt).toLocaleDateString("en-US", { dateStyle: "medium" });
    if (!window.confirm(ad.communityOrg
      ? `Approve the community ad "${ad.title}" for ${ad.communityOrg} at ${ad.location.storeName}?\n\nNo charge. It goes live now until ${ends}, in spots paying advertisers haven't taken.`
      : `Approve "${ad.title}" free for ${ad.user.name} at ${ad.location.storeName}?\n\nNo payment. It goes live now and keeps running while the store has open spots.`)) return;
    setOverriding(ad.id);
    try {
      const res = await fetch(`/api/admin/ads/${ad.id}/approve-free`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!json?.success) throw new Error(json?.error ?? "Couldn't approve the ad");
      setAds(prev => prev.map(a => a.id === ad.id ? { ...a, ...json.data, reviewNote: null } : a));
      setPayLink(p => (p?.adId === ad.id ? null : p));
      toast.success(ad.communityOrg ? "Community ad approved. It's live." : "Approved free. The ad is live.");
    } catch (e: any) {
      toast.error(e.message, { duration: 10000 });
    } finally {
      setOverriding(null);
    }
  }

  async function endAd(adId: string) {
    try {
      const res = await fetch(`/api/ads/${adId}/end`, { method: "PATCH" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setAds(prev => prev.map(a => a.id === adId ? { ...a, status: "cancelled" } : a));
      showAdToast("Ad ended", true);
    } catch (e: any) {
      showAdToast(e.message || "Failed to end ad", false);
    }
  }

  async function renewAd(adId: string) {
    try {
      const res = await fetch(`/api/ads/${adId}/renew`, { method: "PATCH" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setAds(prev => prev.map(a => a.id === adId
        ? { ...a, status: "pending", paymentStatus: json.data.paymentStatus, reviewNote: null }
        : a
      ));
      showAdToast(json.data.paymentStatus === "free" ? "Ad renewed, free for the store owner. Approve it to go live." : "Ad renewed — owner must complete payment to go live", true);
    } catch (e: any) {
      showAdToast(e.message || "Failed to renew ad", false);
    }
  }

  async function deleteAd(adId: string) {
    setDeleting(adId);
    try {
      const res = await fetch(`/api/ads/${adId}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setAds(prev => prev.filter(a => a.id !== adId));
      showAdToast("Ad deleted", true);
    } catch (e: any) {
      showAdToast(e.message || "Failed to delete ad", false);
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  }

  const fetchAllAds = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/ads");
      const json = await res.json();
      if (json.success) setAds(json.data);
    } catch { }
  }, []);

  // Auto-poll every 30s when the Ads tab is open
  useEffect(() => {
    if (activeTab !== "ads") return;
    const id = setInterval(fetchAllAds, 30_000);
    return () => clearInterval(id);
  }, [activeTab, fetchAllAds]);

  // Socket: when a new ad arrives (unknown adId) refresh the full list
  useDashboardSocket(useCallback(({ adId }: { adId: string; status: string; locationSlug: string }) => {
    setAds(prev => {
      if (prev.some(a => a.id === adId)) return prev; // existing ad — status change handled elsewhere
      fetchAllAds(); // new submission — reload list
      return prev;
    });
  }, [fetchAllAds]));

  async function forceRefresh(slug: string) {
    setRefreshingSlug(slug);
    try {
      const res = await fetch("/api/admin/display/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      showAdToast(`Refresh sent to display:${slug}`, true);
    } catch (e: any) {
      showAdToast(e.message || "Failed to send refresh", false);
    } finally {
      setRefreshingSlug(null);
    }
  }

  const filteredAds = ads.filter(a => {
    const matchStatus = statusFilter === "all" || a.status === statusFilter;
    const q = adSearch.trim().toLowerCase();
    const matchSearch = !q || [a.title, a.id, a.location.storeName, a.location.storeNumber ?? "", a.user.name, a.user.email]
      .some(v => v.toLowerCase().includes(q));
    return matchStatus && matchSearch;
  });

  const filteredUsers = users.filter(u => {
    const q = userListSearch.trim().toLowerCase();
    return !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  // Reset pages when filters/data change
  useEffect(() => { setAdPage(1);   }, [statusFilter, adSearch]);
  useEffect(() => { setUserPage(1); }, [users.length, userListSearch]);

  const pagedUsers = filteredUsers.slice((userPage - 1) * PAGE_SIZE, userPage * PAGE_SIZE);
  const pagedAds   = filteredAds.slice((adPage - 1) * PAGE_SIZE, adPage * PAGE_SIZE);

  return (
    <div className="w-full">
      {/* Toasts */}
      {userToast && (
        <Alert
          className={cn(
            "fixed top-6 right-6 z-[9999] w-auto max-w-xs shadow-lg border-0 text-white",
            userToast.ok ? "bg-green-800" : "bg-red-800"
          )}
        >
          <AlertDescription className="text-white font-medium">{userToast.msg}</AlertDescription>
        </Alert>
      )}
      {adToast && (
        <Alert
          className={cn(
            "fixed top-[68px] right-6 z-[9999] w-auto max-w-xs shadow-lg border-0 text-white",
            adToast.ok ? "bg-green-800" : "bg-red-800"
          )}
        >
          <AlertDescription className="text-white font-medium">{adToast.msg}</AlertDescription>
        </Alert>
      )}

      {/* Header */}
      <div className="mb-7">
        <h1 className="font-serif text-[26px] font-bold text-[#1A3A5C] mb-1.5">Admin Panel</h1>
        <p className="text-[#4A6B82] text-sm">Platform-wide oversight — users, ads, and revenue.</p>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "overview" | "users" | "ads")}>
        <TabsList className="mb-7 bg-[#F0F5FA] rounded-[10px] p-1 h-auto gap-1.5">
          <TabsTrigger
            value="overview"
            className="rounded-lg text-[13px] px-[18px] py-2 data-[state=active]:bg-[#1A3A5C] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-[#4A6B82] data-[state=inactive]:bg-transparent"
          >
            Overview
          </TabsTrigger>
          <TabsTrigger
            value="users"
            className="rounded-lg text-[13px] px-[18px] py-2 data-[state=active]:bg-[#1A3A5C] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-[#4A6B82] data-[state=inactive]:bg-transparent"
          >
            Users ({users.length})
          </TabsTrigger>
          <TabsTrigger
            value="ads"
            className="rounded-lg text-[13px] px-[18px] py-2 data-[state=active]:bg-[#1A3A5C] data-[state=active]:text-white data-[state=active]:shadow-none data-[state=inactive]:text-[#4A6B82] data-[state=inactive]:bg-transparent"
          >
            {/* From the loaded list, so it updates after deletes and refreshes */}
            All Ads ({ads.length})
          </TabsTrigger>
        </TabsList>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="mt-0">
          {/* Stat cards */}
          <div className="flex flex-wrap gap-4 mb-8">
            <StatCard label="Total Revenue" value={`$${(stats.totalRevenueCents / 100).toFixed(2)}`} sub="ad sales, before tax" accentClass="text-green-800" />
            <StatCard label="CB Keeps" value={`$${(stats.cbKeepsCents / 100).toFixed(2)}`} sub="after store shares, Stripe & tax" accentClass="text-green-800" onClick={() => { window.location.href = "/dashboard/admin/revenue?m=all"; }} />
            <StatCard label="Total Ads" value={ads.length} onClick={() => { setStatusFilter("all"); setAdSearch(""); setActiveTab("ads"); }} />
            <StatCard label="Pending Review" value={stats.pendingAds} accentClass={stats.pendingAds > 0 ? "text-yellow-800" : "text-[#1A3A5C]"} onClick={() => { setStatusFilter("pending"); setAdSearch(""); setActiveTab("ads"); }} />
            <StatCard label="Approved" value={stats.approvedAds} accentClass="text-green-800" onClick={() => { setStatusFilter("approved"); setAdSearch(""); setActiveTab("ads"); }} />
            <StatCard label="Denied" value={stats.deniedAds} accentClass="text-red-800" onClick={() => { setStatusFilter("denied"); setAdSearch(""); setActiveTab("ads"); }} />
            <StatCard label="Users" value={users.length} onClick={() => setActiveTab("users")} />
            <StatCard label="Locations" value={stats.totalLocations} onClick={() => { window.location.href = "/dashboard/store-owner"; }} />
            <StatCard label="Screen Views" value={stats.totalViews.toLocaleString()} sub="times ads were shown in stores" />
            <StatCard label="Website Visits" value={stats.totalWebsiteClicks.toLocaleString()} sub="QR scans and link clicks" accentClass="text-[#4A90C4]" />
          </div>

          {/* Quick links */}
          <Card className="rounded-xl border-[#D8E4EE] overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-[#D8E4EE]">
              <CardTitle className="font-serif text-[17px] text-[#1A3A5C]">Quick Actions</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3 p-6">
              <Button
                variant="outline"
                className="bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100 text-[13px] font-semibold h-auto px-5 py-2.5"
                onClick={() => setActiveTab("users")}
              >
                Manage Users
              </Button>
              <Button
                variant="outline"
                className="bg-green-50 text-green-800 border-green-200 hover:bg-green-100 text-[13px] font-semibold h-auto px-5 py-2.5"
                onClick={() => setActiveTab("ads")}
              >
                Review All Ads
              </Button>
              <Button variant="outline" className="bg-[#F0F5FA] text-[#1A3A5C] border-[#D8E4EE] hover:bg-[#E8EFF6] text-[13px] font-semibold h-auto px-5 py-2.5" asChild>
                <Link href="/dashboard/store-owner">All Store Locations</Link>
              </Button>
              <Button variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 text-[13px] font-semibold h-auto px-5 py-2.5" asChild>
                <Link href="/dashboard/approver">Approver Queue</Link>
              </Button>
            </CardContent>
          </Card>

          {/* Display screen force-refresh */}
          {uniqueLocations.length > 0 && (
            <Card className="rounded-xl border-[#D8E4EE] overflow-hidden mt-5">
              <CardHeader className="px-6 py-4 border-b border-[#D8E4EE]">
                <CardTitle className="font-serif text-[17px] text-[#1A3A5C] flex items-center gap-2">
                  <MonitorPlay size={17} className="text-[#4A90C4]" />
                  Display Screens
                </CardTitle>
                <p className="text-xs text-[#4A6B82] mt-1">Force-push a refresh to all display screens at a location.</p>
              </CardHeader>
              <CardContent className="p-5 flex flex-wrap gap-3">
                {uniqueLocations.map(loc => (
                  <div key={loc.slug} className="flex items-center gap-2 bg-[#F7F9FC] border border-[#D8E4EE] rounded-lg px-4 py-2.5">
                    <span className="text-[13px] font-semibold text-[#1A3A5C]">{loc.storeName}</span>
                    <span className="text-[11px] text-[#4A6B82]">{loc.slug}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={refreshingSlug === loc.slug}
                      onClick={() => forceRefresh(loc.slug)}
                      className="ml-2 h-auto px-3 py-1 text-[11px] font-semibold border-[#4A90C4] text-[#4A90C4] bg-blue-50 hover:bg-blue-100"
                    >
                      <RefreshCw size={11} className={cn("mr-1", refreshingSlug === loc.slug && "animate-spin")} />
                      {refreshingSlug === loc.slug ? "Sending…" : "Force Refresh"}
                    </Button>
                    <Link
                      href={`/display/${loc.slug}`}
                      target="_blank"
                      className="text-[11px] text-[#4A90C4] no-underline hover:underline"
                    >
                      Preview ↗
                    </Link>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <AdvertiseSlideCard />
          <DisplayDesignCard />
        </TabsContent>

        {/* USERS TAB */}
        <TabsContent value="users" className="mt-0">
          {/* Filter bar */}
          <div className="flex gap-2 mb-4 flex-wrap items-center">
            <div className="relative">
              <Input
                placeholder="Filter by name or email…"
                value={userListSearch}
                onChange={e => setUserListSearch(e.target.value)}
                className="h-[30px] w-56 text-xs border-[#D8E4EE] bg-white pl-3 pr-7"
              />
              {userListSearch && (
                <button
                  onClick={() => setUserListSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#4A6B82] hover:text-[#1A3A5C] text-xs leading-none"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="ml-auto" />
            <AddUserPanel
              onCreated={(user, credential) => {
                setUsers(prev => [user as User, ...prev]);
                setIssuedCredential(credential);
              }}
            />
          </div>

          {issuedCredential && (
            <div className="mb-4">
              <TempPasswordNotice credential={issuedCredential} onDismiss={() => setIssuedCredential(null)} />
            </div>
          )}

          <Card className="rounded-xl border-[#D8E4EE] overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-[#D8E4EE]">
              <CardTitle className="font-serif text-[18px] text-[#1A3A5C]">All Users</CardTitle>
              <p className="text-xs text-[#4A6B82] mt-1">
                {userListSearch ? `${filteredUsers.length} of ${users.length}` : users.length} registered accounts
              </p>
            </CardHeader>
            <CardContent className="p-0">
              <div className="divide-y divide-[#D8E4EE]">
                {pagedUsers.map(u => {
                  const badgeClass = ROLE_BADGE_CLASS[u.role] ?? ROLE_BADGE_CLASS.user;
                  const isSelf = u.id === currentUserId;
                  const adCount = ads.filter(a => a.user.id === u.id).length;
                  return (
                    <div key={u.id} className="px-5 py-4 flex flex-col gap-3">
                      {/* Top row: identity + role */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span className="font-semibold text-sm text-[#1A3A5C]">{u.name}</span>
                            {isSelf && <span className="text-[10px] text-[#4A6B82]">(you)</span>}
                            {u.twoFactorEnabled && <span title="2FA enabled" className="text-[10px] text-green-700 font-semibold">2FA</span>}
                            {u.banned && <span className="text-[10px] font-semibold text-white bg-red-500 rounded px-1.5 py-0.5">Banned</span>}
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs text-[#4A6B82] truncate">{u.email}</span>
                            {u.emailVerified ? (
                              <span title="Email confirmed" className="shrink-0 text-[10px] font-semibold text-green-800 bg-green-50 border border-green-200 rounded-full px-1.5 py-px">✓ Confirmed</span>
                            ) : (
                              <span title="Email not confirmed yet" className="shrink-0 text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-px">Unconfirmed</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#9DB8CC] mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>Joined {new Date(u.createdAt).toLocaleDateString()}</span>
                            {u.lastLoginAt && <span>Login {new Date(u.lastLoginAt).toLocaleString()}</span>}
                            {u.lastLogoutAt && <span>Logout {new Date(u.lastLogoutAt).toLocaleString()}</span>}
                          </div>
                        </div>
                        <Badge variant="outline" className={cn("text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0", badgeClass)}>
                          {ROLE_LABEL[u.role] ?? u.role}
                        </Badge>
                      </div>

                      {/* Bottom row: actions */}
                      <div className="flex flex-wrap items-center gap-2">
                        {adCount > 0 && (
                          <button
                            onClick={() => { setAdSearch(u.email); setStatusFilter("all"); setActiveTab("ads"); }}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold hover:bg-blue-200 cursor-pointer border-0"
                          >
                            {adCount} ad{adCount !== 1 ? "s" : ""}
                          </button>
                        )}
                        {/* Store owners: their stores, in the store owner dashboard */}
                        {u.role === "store_owner" && (
                          <Link
                            href={`/dashboard/store-owner?owner=${u.id}`}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold hover:bg-blue-200 no-underline"
                          >
                            Stores →
                          </Link>
                        )}
                        <label className={cn("inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-[#D8E4EE] bg-[#F7F9FC] text-[11px] font-semibold text-[#4A6B82] cursor-pointer", verifying === u.id && "opacity-60")}>
                          <Switch
                            checked={u.emailVerified}
                            disabled={verifying === u.id}
                            onCheckedChange={v => setEmailVerified(u.id, v)}
                            className="scale-75 -mx-1"
                          />
                          Email confirmed
                        </label>
                        {!isSelf && (
                          <Select value={u.role} disabled={roleChanging === u.id} onValueChange={v => changeRole(u.id, v)}>
                            <SelectTrigger className={cn("h-7 w-28 text-xs text-[#1A3A5C] border-[#D8E4EE] bg-[#F7F9FC]", roleChanging === u.id && "opacity-60")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="user">User</SelectItem>
                              <SelectItem value="store_owner">Store Owner</SelectItem>
                              <SelectItem value="approver">Approver</SelectItem>
                              <SelectItem value="admin">Admin</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                        {!isSelf && (u.banned ? (
                          <div className="flex flex-col gap-1">
                            {u.banReason && <span className="text-[11px] text-red-600 italic">"{u.banReason}"</span>}
                            <Button variant="outline" size="sm" disabled={banning === u.id} onClick={() => banUser(u.id, false)}
                              className="h-7 px-3 text-[11px] font-semibold border-green-300 text-green-700 bg-green-50 hover:bg-green-100">
                              {banning === u.id ? "…" : "Unban"}
                            </Button>
                          </div>
                        ) : confirmBan === u.id ? (
                          <div className="flex flex-col gap-1.5">
                            <Input placeholder="Reason (optional)" value={banReasonInput[u.id] ?? ""}
                              onChange={e => setBanReasonInput(r => ({ ...r, [u.id]: e.target.value }))}
                              className="h-7 text-xs border-[#D8E4EE] bg-[#F7F9FC] w-40" />
                            <div className="flex gap-1">
                              <Button variant="outline" size="sm" disabled={banning === u.id} onClick={() => banUser(u.id, true)}
                                className="h-7 px-2.5 text-[11px] font-semibold border-red-300 text-red-700 bg-red-50 hover:bg-red-100">
                                {banning === u.id ? "…" : "Confirm"}
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => setConfirmBan(null)}
                                className="h-7 px-2.5 text-[11px] font-semibold border-[#D8E4EE] text-[#4A6B82] bg-white">
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setConfirmBan(u.id)}
                            className="h-7 px-3 text-[11px] font-semibold border-red-200 text-red-600 bg-red-50 hover:bg-red-100">
                            Ban
                          </Button>
                        ))}
                        {!isSelf && (confirmReset === u.id ? (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-[#1A3A5C] font-semibold">Issue a new temporary password?</span>
                            <Button variant="outline" size="sm" disabled={resetting === u.id} onClick={() => resetUserPassword(u)}
                              className="h-7 px-2.5 text-[11px] font-semibold border-[#1A3A5C] text-[#1A3A5C] bg-[#F0F5FA] hover:bg-[#E3ECF5]">
                              {resetting === u.id ? "…" : "Confirm"}
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setConfirmReset(null)}
                              className="h-7 px-2.5 text-[11px] font-semibold border-[#D8E4EE] text-[#4A6B82] bg-white">
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setConfirmReset(u.id)}
                            className="h-7 px-3 text-[11px] font-semibold border-[#D8E4EE] text-[#1A3A5C] bg-white hover:bg-[#F0F5FA]">
                            Reset password
                          </Button>
                        ))}
                        {!isSelf && (confirmDeleteUser === u.id ? (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-red-700 font-semibold">Delete user + all data?</span>
                            <Button variant="outline" size="sm" disabled={deletingUser === u.id}
                              onClick={() => deleteUser(u.id)}
                              className="h-7 px-2.5 text-[11px] font-semibold border-red-400 text-red-700 bg-red-100 hover:bg-red-200">
                              {deletingUser === u.id ? "…" : "Confirm"}
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteUser(null)}
                              className="h-7 px-2.5 text-[11px] font-semibold border-[#D8E4EE] text-[#4A6B82] bg-white">
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setConfirmDeleteUser(u.id)}
                            className="h-7 px-3 text-[11px] font-semibold border-red-300 text-red-700 bg-white hover:bg-red-50">
                            Delete
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <div className="py-8 text-center text-[#4A6B82] text-sm">No users found.</div>
                )}
              </div>
              <Paginator page={userPage} total={filteredUsers.length} onChange={setUserPage} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ADS TAB */}
        <TabsContent value="ads" className="mt-0">
          {/* Filter bar */}
          <div className="flex gap-2 mb-4 flex-wrap items-center">
            {["all", "pending", "approved", "denied", "expired", "cancelled"].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "px-3.5 py-1.5 rounded-full border text-xs transition-colors",
                  statusFilter === s
                    ? "bg-[#1A3A5C] border-[#1A3A5C] text-white font-semibold"
                    : "bg-white border-[#D8E4EE] text-[#4A6B82] font-normal hover:border-[#1A3A5C] cursor-pointer"
                )}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
                {s !== "all" && (
                  <span className="ml-1 opacity-75">
                    ({ads.filter(a => a.status === s).length})
                  </span>
                )}
              </button>
            ))}
            <div className="relative">
              <Input
                placeholder="Filter by ad, store, store # or user…"
                value={adSearch}
                onChange={e => setAdSearch(e.target.value)}
                className="h-[30px] w-64 text-xs border-[#D8E4EE] bg-white pl-3 pr-7"
              />
              {adSearch && (
                <button
                  onClick={() => setAdSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#4A6B82] hover:text-[#1A3A5C] text-xs leading-none"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              onClick={fetchAllAds}
              className="ml-auto px-3.5 py-1.5 rounded-full border text-xs bg-white border-[#D8E4EE] text-[#4A6B82] hover:border-[#1A3A5C] hover:text-[#1A3A5C] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={11} />
              Refresh
            </button>
          </div>

          <Card className="rounded-xl border-[#D8E4EE] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8E4EE]">
              <span className="text-[13px] text-[#4A6B82]">{filteredAds.length} ads</span>
            </div>
            {filteredAds.length === 0 ? (
              <div className="py-8 text-center text-[#4A6B82] text-sm">No ads match this filter.</div>
            ) : (
              pagedAds.map((ad, idx) => {
                const statusClass = STATUS_BADGE_CLASS[ad.status] ?? STATUS_BADGE_CLASS.pending;
                return (
                  <div key={ad.id} className={cn(idx > 0 && "border-t border-[#D8E4EE]", "px-5 py-3.5")}>
                    <div className="flex gap-3.5 items-start">
                      <img src={ad.imageUrl} alt={ad.title} className="w-[72px] h-[50px] object-cover rounded-md shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-semibold text-sm text-[#1A3A5C]">{ad.title}</span>
                          <Badge variant="outline" className={cn("text-[11px] font-semibold px-2.5 py-0.5 rounded-full", statusClass)}>
                            {ad.status.charAt(0).toUpperCase() + ad.status.slice(1)}
                          </Badge>
                          <PaymentBadge status={ad.paymentStatus} community={!!ad.communityOrg} />
                        </div>
                        {ad.communityOrg && (
                          <div className="text-xs text-teal-800 mb-0.5">For <span className="font-semibold">{ad.communityOrg}</span> (community ad)</div>
                        )}
                        <div className="text-xs text-[#4A6B82] mb-0.5 flex items-center gap-1 flex-wrap">
                          <button
                            onClick={() => setAdSearch(ad.user.email)}
                            className="font-semibold text-[#4A90C4] hover:underline cursor-pointer bg-transparent border-0 p-0 text-xs"
                            title={ad.user.email}
                          >
                            {ad.user.name}
                          </button>
                          <span>· {ad.location.storeName}{ad.location.storeNumber && <span className="text-[#E8563A] ml-1">#{ad.location.storeNumber}</span>} · submitted {new Date(ad.createdAt).toLocaleDateString()}</span>
                        </div>
                        {(ad.status === "approved" || ad.status === "expired" || ad.status === "cancelled") && (
                          <div className="text-[11px] text-[#4A6B82] mb-0.5">
                            {ad.status === "approved" ? "Runs" : "Ran"}{" "}
                            {new Date(ad.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                            {ad.status === "approved" && ad.paymentStatus === "free" && !ad.communityOrg
                              ? " on, while the store has open spots"
                              : <>{" – "}{new Date(ad.endedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</>}
                          </div>
                        )}
                        <div className="flex items-center gap-3 mb-1">
                          <span className="text-[11px] text-[#4A6B82]">
                            👁 <span className="font-semibold text-[#1A3A5C]">{ad.viewCount.toLocaleString()}</span> screen views
                          </span>
                          {ad.showWebsite && ad.contactWebsite && (
                            <span className="text-[11px] text-[#4A6B82]">
                              🌐 <span className="font-semibold text-[#1A3A5C]">{ad.websiteClickCount.toLocaleString()}</span> website visits
                            </span>
                          )}
                          {/* QR page counts: always for ads with a QR code on the screen, even at 0 */}
                          {(hasQr(qrOffer(ad)) || ad.qrScanCount > 0 || ad.directionsClickCount > 0 || ad.callClickCount > 0) && (
                            <span className="text-[11px] text-[#4A6B82]">
                              📷 <span className="font-semibold text-[#1A3A5C]">{ad.qrScanCount.toLocaleString()}</span> scans
                              {" · "}📍 <span className="font-semibold text-[#1A3A5C]">{ad.directionsClickCount.toLocaleString()}</span> directions
                              {" · "}📞 <span className="font-semibold text-[#1A3A5C]">{ad.callClickCount.toLocaleString()}</span> calls
                            </span>
                          )}
                        </div>
                        {ad.reviewNote && (
                          <div className="text-xs text-yellow-800 bg-yellow-50 rounded px-2 py-0.5 inline-block">
                            Note: {ad.reviewNote}
                          </div>
                        )}
                        {/* Override controls */}
                        <div className="mt-2.5 flex gap-2 items-start flex-wrap">
                          {/* End / Renew quick actions */}
                          {ad.status === "approved" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => endAd(ad.id)}
                              className="px-2.5 py-1 h-auto rounded-md text-[11px] font-semibold border-red-200 text-red-700 bg-red-50 hover:bg-red-100"
                            >
                              End Ad
                            </Button>
                          )}
                          {(ad.status === "expired" || ad.status === "cancelled") && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => renewAd(ad.id)}
                              className="px-2.5 py-1 h-auto rounded-md text-[11px] font-semibold border-green-200 text-green-700 bg-green-50 hover:bg-green-100"
                            >
                              Renew
                            </Button>
                          )}
                          <Input
                            placeholder="Review note (required to deny/cancel)"
                            value={overrideNote[ad.id] ?? ""}
                            onChange={e => setOverrideNote(n => ({ ...n, [ad.id]: e.target.value }))}
                            className="h-[30px] w-full sm:w-[220px] text-xs text-[#1A3A5C] border-[#D8E4EE] bg-[#F7F9FC]"
                          />
                          {["approved", "denied", "pending", "expired", "cancelled"]
                            .filter(s => s !== ad.status)
                            .map(targetStatus => {
                              const tc = STATUS_BADGE_CLASS[targetStatus] ?? STATUS_BADGE_CLASS.pending;
                              return (
                                <Button
                                  key={targetStatus}
                                  variant="outline"
                                  size="sm"
                                  disabled={overriding === ad.id}
                                  onClick={() => overrideAdStatus(ad.id, targetStatus)}
                                  className={cn(
                                    "px-2.5 py-1 h-auto rounded-md text-[11px] font-semibold border",
                                    overriding === ad.id && "opacity-60 cursor-not-allowed",
                                    tc
                                  )}
                                >
                                  → {targetStatus}
                                </Button>
                              );
                            })}
                          {ad.status === "pending" && (ad.paymentStatus === "unpaid" || ad.paymentStatus === "free")
                            && (ad.communityOrg || ad.user.role === "store_owner" || ad.user.id === ad.location.storeOwnerId) && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={overriding === ad.id}
                              onClick={() => approveFree(ad)}
                              className="px-2.5 py-1 h-auto rounded-md text-[11px] font-semibold border-sky-300 text-sky-800 bg-sky-50 hover:bg-sky-100"
                              title={ad.communityOrg ? "Community ad: live with no charge until its end date" : "For the store's owner, at their own store: live with no payment"}
                            >
                              {ad.communityOrg ? "Approve community ad" : "Approve free"}
                            </Button>
                          )}
                          {ad.paymentStatus === "unpaid" && ad.status === "pending" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={makingPayLink === ad.id}
                              onClick={() => (payLink?.adId === ad.id ? setPayLink(null) : makePayLink(ad.id))}
                              className="px-2.5 py-1 h-auto rounded-md text-[11px] font-semibold border-[#E8563A]/40 text-[#E8563A] bg-[#FDF0EC] hover:bg-[#FBE1D9]"
                              title="A link the advertiser can pay with, no sign-in"
                            >
                              <Link2 size={12} className="mr-1" />
                              {makingPayLink === ad.id ? "…" : "Pay link"}
                            </Button>
                          )}
                          <Link href={`/dashboard/user/ads/${ad.id}`} className="text-xs text-[#4A90C4] no-underline px-2 py-1">
                            Details ↗
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingAd(ad)}
                            className="px-2 py-0.5 h-auto rounded text-[11px] font-semibold border-[#4A90C4] text-[#4A90C4] bg-blue-50 hover:bg-blue-100"
                            title="Edit ad (admin)"
                          >
                            <Pencil size={11} className="mr-1" />
                            Edit
                          </Button>
                          {/* Delete — two-step inline confirmation */}
                          {confirmDelete === ad.id ? (
                            <span className="flex items-center gap-1 ml-1">
                              <span className="text-[11px] text-red-700 font-semibold">Delete?</span>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={deleting === ad.id}
                                onClick={() => deleteAd(ad.id)}
                                className="px-2 py-0.5 h-auto rounded text-[11px] font-semibold border-red-300 text-red-700 bg-red-50 hover:bg-red-100"
                              >
                                {deleting === ad.id ? "…" : "Yes"}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={deleting === ad.id}
                                onClick={() => setConfirmDelete(null)}
                                className="px-2 py-0.5 h-auto rounded text-[11px] font-semibold border-[#D8E4EE] text-[#4A6B82] bg-white hover:bg-[#F0F5FA]"
                              >
                                No
                              </Button>
                            </span>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDelete(ad.id)}
                              className="ml-1 px-1.5 py-0.5 h-auto text-[#5B7D96] hover:text-red-600 hover:bg-red-50"
                              title="Delete ad"
                            >
                              <Trash2 size={13} />
                            </Button>
                          )}
                        </div>
                        {payLink?.adId === ad.id && (
                          <div className="mt-3 rounded-lg border border-[#D8E4EE] bg-[#F7F9FC] p-3 flex flex-col gap-2 max-w-[640px]">
                            <div className="text-[12px] text-[#1A3A5C]">
                              <b>Pay link for {ad.user.name}</b> · works for {payLink.days} days, until the ad is paid. After paying, the ad goes to review as usual.
                            </div>
                            <div className="text-[12px] text-[#1A3A5C] bg-white border border-[#D8E4EE] rounded px-2 py-1.5 break-words">{payLinkMessage(ad, payLink.url)}</div>
                            <div className="flex gap-2 flex-wrap">
                              <a
                                href={smsHref(ad.user.phone ?? null, payLinkMessage(ad, payLink.url))}
                                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#E8563A] text-white text-[12px] font-semibold no-underline"
                              >
                                <MessageSquare size={13} /> Text it{ad.user.phone ? ` to ${ad.user.phone}` : ""}
                              </a>
                              <button type="button" onClick={() => copyText(payLinkMessage(ad, payLink.url), "Message")} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-[#D8E4EE] bg-white text-[12px] text-[#1A3A5C] hover:bg-[#F0F5FA]">
                                <Copy size={13} /> Copy message
                              </button>
                              <button type="button" onClick={() => copyText(payLink.url, "Link")} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-[#D8E4EE] bg-white text-[12px] text-[#1A3A5C] hover:bg-[#F0F5FA]">
                                <Copy size={13} /> Copy link
                              </button>
                              <a href={payLink.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center h-8 px-3 rounded-md border border-[#D8E4EE] bg-white text-[12px] text-[#1A3A5C] no-underline hover:bg-[#F0F5FA]">
                                Open it
                              </a>
                            </div>
                            <div className="text-[11px] text-[#4A6B82]">&ldquo;Text it&rdquo; opens your phone&apos;s messages app. On a computer, copy the message instead.</div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <Paginator page={adPage} total={filteredAds.length} onChange={setAdPage} />
          </Card>
        </TabsContent>
      </Tabs>

      {editingAd && (
        <AdminEditAdDialog
          ad={editingAd}
          onClose={() => setEditingAd(null)}
          onSaved={(updated) => {
            setAds(prev => prev.map(a => a.id === editingAd.id ? { ...a, ...updated } : a));
            setEditingAd(null);
          }}
        />
      )}
    </div>
  );
}
