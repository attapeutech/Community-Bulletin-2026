import Link from "next/link";
import { HAS_SCREEN, STORE_TYPES, labelFor } from "@/lib/partner-application-schema";
import type { latestApplicationFor } from "@/lib/partner-applications";

type Application = NonNullable<Awaited<ReturnType<typeof latestApplicationFor>>>;
type Step = { label: string; detail: React.ReactNode; state: "done" | "now" | "todo" | "stopped" };

const day = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "America/Los_Angeles" });

const BADGE = {
  pending:  { label: "Under review", bg: "#FEF3C7", color: "#92400E" },
  approved: { label: "Approved",     bg: "#DCFCE7", color: "#166534" },
  declined: { label: "Not approved", bg: "#F1F5F9", color: "#475569" },
} as const;

const DOT = {
  done:    { bg: "#16A34A", color: "#fff", mark: "✓" },
  now:     { bg: "#F59E0B", color: "#fff", mark: "•" },
  todo:    { bg: "#E2E8F0", color: "#64748B", mark: "" },
  stopped: { bg: "#94A3B8", color: "#fff", mark: "✕" },
} as const;

/**
 * A store partner's application: what they sent and where it stands (sent → reviewed → store set up → agreement).
 * Shown to the applicant on /partners/apply and, until their store is set up, on My Locations.
 */
export function ApplicationStatus({ app, storeCount, agreement }: {
  app: Application;
  storeCount: number;
  agreement: string | null;   // users.partner_agreement_status: not_sent | sent | signed (null: not tracked)
}) {
  const steps: Step[] = [
    { label: "Application sent", detail: day(app.createdAt), state: "done" },
    app.status === "pending"
      ? { label: "Review", detail: "We're reviewing it. You'll get an email and a notification when it's done.", state: "now" }
      : app.status === "approved"
      ? { label: "Approved", detail: app.reviewedAt ? day(app.reviewedAt) : "", state: "done" }
      : { label: "Not approved", detail: app.declineReason || "You're welcome to apply again with updated details.", state: "stopped" },
  ];
  if (app.status !== "declined") {
    steps.push(storeCount > 0
      ? { label: "Store set up", detail: <Link href="/dashboard/store-owner" style={{ color: "#4A90C4" }}>See it in My Locations</Link>, state: "done" }
      : { label: "Store and screen set up", detail: "We'll contact you to set up your store and its screen.", state: app.status === "approved" ? "now" : "todo" });
    if (agreement !== null || app.status === "pending") {
      steps.push(agreement === "signed"
        ? { label: "Partner agreement signed", detail: "", state: "done" }
        : { label: "Partner agreement", detail: agreement === "sent" ? "We sent it to you. Please sign and return it." : "We'll send it to you to sign.", state: agreement === "sent" ? "now" : "todo" });
    }
  }

  const badge = BADGE[app.status];
  const facts: [string, string][] = [
    ["Store", app.businessName],
    ["Address", `${app.addressLine1}, ${app.city}, ${app.state} ${app.postalCode}`],
    ["Type", labelFor(STORE_TYPES, app.storeType)],
    ["Contact", `${app.contactName} · ${app.phone}`],
    ["TV", labelFor(HAS_SCREEN, app.hasScreen)],
  ];

  return (
    <section style={{ background: "var(--cb-surface, #fff)", border: "1px solid var(--cb-line, #D8E4EE)", borderRadius: 12, padding: "18px 20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <h2 style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "var(--cb-ink, #1A3A5C)", margin: 0 }}>Your store partner application</h2>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 20, background: badge.bg, color: badge.color }}>{badge.label}</span>
      </div>

      <ol style={{ listStyle: "none", margin: "0 0 16px", padding: 0, display: "grid", gap: 10 }}>
        {steps.map((s) => (
          <li key={s.label} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 999, background: DOT[s.state].bg, color: DOT[s.state].color, fontSize: 12, fontWeight: 700, display: "inline-grid", placeItems: "center", flexShrink: 0, marginTop: 1 }}>
              {DOT[s.state].mark}
            </span>
            <span style={{ fontSize: 14, color: "var(--cb-ink, #1A3A5C)", lineHeight: 1.5 }}>
              <strong style={{ color: s.state === "todo" ? "var(--cb-ink-2, #4A6B82)" : undefined }}>{s.label}</strong>
              {s.detail ? <span style={{ color: "var(--cb-ink-2, #4A6B82)" }}> · {s.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>

      <details>
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#4A90C4" }}>What you sent us</summary>
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 14px", margin: "10px 0 0", fontSize: 13 }}>
          {facts.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt style={{ color: "var(--cb-ink-2, #4A6B82)" }}>{k}</dt>
              <dd style={{ margin: 0, color: "var(--cb-ink, #1A3A5C)", overflowWrap: "anywhere" }}>{v}</dd>
            </div>
          ))}
        </dl>
        <p style={{ fontSize: 12, color: "var(--cb-ink-2, #4A6B82)", margin: "10px 0 0" }}>
          Something to change? <Link href="/contact" style={{ color: "#4A90C4" }}>Contact us</Link> rather than applying again.
        </p>
      </details>
    </section>
  );
}
