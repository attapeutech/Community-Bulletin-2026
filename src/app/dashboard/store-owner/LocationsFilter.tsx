"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type LocationItem = { id: string; text: string; active: boolean; node: ReactNode };

type Status = "all" | "active" | "inactive";

const PAGE_SIZE = 10;

// Quick filter over the location cards (rendered on the server and passed in as nodes)
export function LocationsFilter({ items, showStatus }: { items: LocationItem[]; showStatus: boolean }) {
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [page, setPage] = useState(1);
  const topRef = useRef<HTMLDivElement>(null);

  const inactiveCount = items.filter((i) => !i.active).length;
  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => {
      if (status === "active" && !i.active) return false;
      if (status === "inactive" && i.active) return false;
      return words.every((w) => i.text.includes(w));
    });
  }, [items, filter, status]);

  const narrowed = filter.trim() || status !== "all";
  const clear = () => { setFilter(""); setStatus("all"); setPage(1); };

  // 10 cards a page; changing the filter or status goes back to page 1
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const paged = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const goTo = (p: number) => {
    setPage(p);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <div ref={topRef} style={{ scrollMarginTop: 16 }} />
      {items.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative flex-1 min-w-[220px] max-w-[420px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#E8563A] pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={filter}
              onChange={(e) => { setFilter(e.target.value); setPage(1); }}
              placeholder={showStatus ? "Filter by store, #, city, zip or owner…" : "Filter by store, #, city or zip…"}
              aria-label="Filter locations"
              className="w-full h-10 rounded-lg border-2 border-[#C9D9E7] bg-white pl-9 pr-9 text-base sm:text-sm text-[#1A3A5C] placeholder:text-[#7A93A8] focus:outline-none focus:border-[#4A90C4] dark:bg-[#0F2540] dark:text-[#E6EEF6] dark:border-[#33557A] dark:placeholder:text-[#8FA9C0]"
            />
            {filter && (
              <button type="button" onClick={() => { setFilter(""); setPage(1); }} aria-label="Clear filter" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#4A6B82] hover:text-[#1A3A5C] bg-transparent border-0 cursor-pointer dark:text-[#9DC4E0]">
                <X size={15} />
              </button>
            )}
          </div>
          {showStatus && inactiveCount > 0 && (
            <div className="inline-flex rounded-md border border-[#D8E4EE] overflow-hidden dark:border-[#33557A]" role="group" aria-label="Status">
              {([["all", "All"], ["active", "Active"], ["inactive", `Inactive (${inactiveCount})`]] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={status === k}
                  onClick={() => { setStatus(k); setPage(1); }}
                  className={cn(
                    "h-9 px-3 text-[13px] font-semibold border-0 cursor-pointer",
                    status === k ? "bg-[#1A3A5C] text-white" : "bg-white text-[#1A3A5C] hover:bg-[#F0F5FA] dark:bg-transparent dark:text-[#E6EEF6] dark:hover:bg-[#2A5179]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <span className="text-xs text-[#4A6B82] dark:text-[#9DC4E0]">
            {narrowed ? <><strong>{shown.length}</strong> of {items.length}</> : <><strong>{items.length}</strong> locations</>}
          </span>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="p-8 text-center text-sm text-[#4A6B82] rounded-xl border border-[#D8E4EE] dark:text-[#9DC4E0] dark:border-[#33557A]">
          No locations match{filter.trim() ? <> &ldquo;{filter.trim()}&rdquo;</> : null}.{" "}
          <button type="button" onClick={clear} className="text-[#4A90C4] hover:underline bg-transparent border-0 p-0 cursor-pointer text-sm">Clear the filter</button>
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gap: 16 }}>
            {paged.map((i) => <div key={i.id}>{i.node}</div>)}
          </div>
          <Pager page={current} totalPages={totalPages} total={shown.length} onChange={goTo} />
        </>
      )}
    </>
  );
}

function Pager({ page, totalPages, total, onChange }: { page: number; totalPages: number; total: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;

  // First, last and the pages next to the current one, with … for the gaps
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1)
    .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
    .reduce<(number | "…")[]>((acc, p, i, arr) => {
      if (i > 0 && p - (arr[i - 1] as number) > 1) acc.push("…");
      acc.push(p);
      return acc;
    }, []);

  const btn = "h-8 rounded-md border text-[13px] font-semibold disabled:opacity-35 disabled:cursor-not-allowed border-[#D8E4EE] text-[#4A6B82] hover:border-[#4A90C4] hover:text-[#1A3A5C] bg-white cursor-pointer dark:bg-transparent dark:border-[#33557A] dark:text-[#9DC4E0]";

  return (
    <nav aria-label="Locations pages" className="flex flex-wrap items-center justify-between gap-2 mt-5">
      <span className="text-xs text-[#4A6B82] dark:text-[#9DC4E0]">
        {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onChange(page - 1)} disabled={page === 1} className={cn(btn, "px-3")}>← Prev</button>
        {pages.map((p, i) =>
          p === "…"
            ? <span key={`gap${i}`} className="px-1 text-xs text-[#9DB8CC]">…</span>
            : <button
                key={p}
                type="button"
                aria-current={p === page ? "page" : undefined}
                onClick={() => onChange(p)}
                className={cn(btn, "min-w-[32px]", p === page && "bg-[#1A3A5C] border-[#1A3A5C] text-white hover:text-white dark:bg-[#1A3A5C] dark:text-white")}
              >{p}</button>
        )}
        <button type="button" onClick={() => onChange(page + 1)} disabled={page === totalPages} className={cn(btn, "px-3")}>Next →</button>
      </div>
    </nav>
  );
}
