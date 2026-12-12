import Link from "next/link";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { locations, users } from "@/lib/db/schema";
import { and, count, eq } from "drizzle-orm";
import { ApplicationStatus } from "@/components/partners/ApplicationStatus";
import { latestApplicationFor } from "@/lib/partner-applications";
import ApplyForm from "./ApplyForm";

export const dynamic = "force-dynamic";

export default async function PartnerApplyPage() {
  const session = await requireAuth();
  const userId = (session.user as any).id as string;
  const [me] = await db.select({ name: users.name, role: users.role, agreement: users.partnerAgreementStatus }).from(users).where(eq(users.id, userId)).limit(1);
  const latest = await latestApplicationFor(userId);
  const isPartner = me?.role === "store_owner" || me?.role === "admin";
  const [{ stores }] = await db.select({ stores: count() }).from(locations)
    .where(and(eq(locations.storeOwnerId, userId), eq(locations.isActive, true)));
  const status = latest && <ApplicationStatus app={latest} storeCount={stores} agreement={me?.agreement ?? null} />;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-8 pt-8 sm:pt-10 pb-12">
      <div className="text-xs font-bold text-[#E8563A] tracking-widest uppercase mb-3">For store owners</div>
      <h1 className="font-serif text-[clamp(26px,4vw,36px)] font-bold text-[#1A3A5C] dark:text-white mb-3">Become a store partner</h1>
      <p className="text-[15px] text-[#4A6B82] dark:text-[#9DC4E0] mb-8 leading-relaxed">
        Host a Community Bulletin screen in your store and earn a share of every ad shown there. No fees — use a TV you already have
        and earn 50%, or we&apos;ll provide and install one and you earn 25%. <Link href="/demo" className="text-[#4A90C4] font-semibold">See how it works ↗</Link>
      </p>

      {isPartner ? (
        <div className="grid gap-4">
          <Status tone="green" title="You're a store partner">
            Manage your stores and earnings from <Link href="/dashboard/store-owner" className="underline">My Locations</Link>.
          </Status>
          {status}
        </div>
      ) : latest?.status === "pending" ? (
        status
      ) : (
        <>
          {latest?.status === "declined" && <div className="mb-6">{status}</div>}
          <ApplyForm defaultContactName={me?.name ?? ""} />
        </>
      )}
    </div>
  );
}

function Status({ tone, title, children }: { tone: "green" | "amber" | "slate"; title: string; children: React.ReactNode }) {
  const styles = {
    green: "bg-green-50 border-green-200 text-green-900",
    amber: "bg-amber-50 border-amber-200 text-amber-900",
    slate: "bg-[#F7F9FC] border-[#D8E4EE] text-[#1A3A5C]",
  }[tone];
  return (
    <div className={`rounded-xl border px-5 py-4 ${styles}`}>
      <div className="font-semibold text-[15px] mb-1">{title}</div>
      <div className="text-[14px] leading-relaxed">{children}</div>
    </div>
  );
}
