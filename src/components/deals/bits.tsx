"use client";

import { clsx } from "clsx";
import { motion } from "motion/react";
import { Check, X } from "lucide-react";
import type { DealStatus, Person } from "@/lib/client/types";
import { useD } from "@/lib/client/i18n-deals";

const TONE: Record<DealStatus, { dot: string; text: string; bg: string }> = {
  draft: { dot: "bg-white/40", text: "text-white/70", bg: "bg-white/[0.06]" },
  in_review: { dot: "bg-sky-400", text: "text-sky-200", bg: "bg-sky-400/10" },
  revision_requested: { dot: "bg-amber-400", text: "text-amber-200", bg: "bg-amber-400/10" },
  paid: { dot: "bg-emerald-400", text: "text-emerald-200", bg: "bg-emerald-400/10" },
  closed: { dot: "bg-violet-300", text: "text-violet-200", bg: "bg-violet-400/10" },
  cancelled: { dot: "bg-red-400", text: "text-red-200", bg: "bg-red-400/10" },
};

export function DealStatusBadge({ status, className }: { status: DealStatus; className?: string }) {
  const d = useD();
  const t = TONE[status];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium", t.bg, t.text, className)}>
      <span className="relative flex size-1.5">
        {(status === "in_review" || status === "revision_requested") && <span className={clsx("absolute inset-0 animate-ping rounded-full opacity-60", t.dot)} />}
        <span className={clsx("relative size-1.5 rounded-full", t.dot)} />
      </span>
      {d(`st.${status}`)}
    </span>
  );
}

export function Avatar({ person, size = 36, className }: { person: Pick<Person, "name" | "avatar_url"> | null; size?: number; className?: string }) {
  const initials = (person?.name ?? "?").replace(/^@/, "").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      className={clsx("relative grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-[linear-gradient(135deg,#2a1f4d,#10243a)] font-semibold text-white/80", className)}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {person?.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.avatar_url} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        initials
      )}
    </span>
  );
}

/** Index of the highlighted stage in DRAFT → REVIEW → REVISIONS → FINAL REVIEW → PAID → CLOSED. */
export function stageOf(status: DealStatus, revisionsUsed: number) {
  switch (status) {
    case "draft":
      return 0;
    case "in_review":
      return revisionsUsed > 0 ? 3 : 1;
    case "revision_requested":
      return 2;
    case "paid":
      return 4;
    case "closed":
      return 5;
    default:
      return -1;
  }
}

export function DealProgress({ status, revisionsUsed, compact = false }: { status: DealStatus; revisionsUsed: number; compact?: boolean }) {
  const d = useD();
  const labels = [d("tl.draft"), d("tl.review"), d("tl.revisions"), d("tl.final"), d("tl.paid"), d("tl.closed")];
  const current = stageOf(status, revisionsUsed);
  const cancelled = status === "cancelled";
  return (
    <div className="relative">
      <div className="absolute left-3 right-3 top-3 h-px bg-white/[0.08]" />
      <motion.div
        className="absolute left-3 top-3 h-px bg-[linear-gradient(90deg,var(--a1),var(--a2))]"
        initial={{ width: 0 }}
        animate={{ width: current <= 0 ? 0 : `calc(${(current / (labels.length - 1)) * 100}% - ${(current / (labels.length - 1)) * 24}px)` }}
        transition={{ duration: 0.9, ease: [0.2, 0.7, 0.2, 1] }}
      />
      <ol className="relative grid grid-cols-6">
        {labels.map((label, i) => {
          const done = !cancelled && i < current;
          const active = !cancelled && i === current;
          return (
            <li key={label} className="flex flex-col items-center gap-2 text-center">
              <motion.span
                initial={false}
                animate={{ scale: active ? 1 : 0.86 }}
                className={clsx(
                  "relative grid size-6 place-items-center rounded-full border text-[10px] font-semibold",
                  done && "border-transparent bg-[linear-gradient(135deg,var(--a1),var(--a2))] text-white",
                  active && "border-violet-300/60 bg-[#17171f] text-white shadow-[0_0_0_4px_color-mix(in_srgb,var(--a1)_18%,transparent)]",
                  !done && !active && "border-white/10 bg-[#111116] text-white/30",
                )}
              >
                {active && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/30" />}
                {done ? <Check className="size-3" strokeWidth={3} /> : cancelled && i === 0 ? <X className="size-3 text-red-300" /> : i + 1}
              </motion.span>
              {!compact && <span className={clsx("text-[10px] leading-tight", active ? "font-medium text-white" : done ? "text-white/60" : "text-white/30")}>{label}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function StatTile({ label, value, sub, accent, icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; accent?: boolean; icon?: React.ReactNode }) {
  return (
    <div className={clsx("relative overflow-hidden rounded-[20px] p-4", accent ? "gradient-border bg-[linear-gradient(160deg,color-mix(in_srgb,var(--a1)_16%,transparent),color-mix(in_srgb,var(--a2)_5%,transparent)_60%,rgba(23,23,31,0.9))]" : "card-solid")}>
      {accent && <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-violet-500/25 blur-3xl" />}
      <div className="relative flex items-center justify-between">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#92929f]">{label}</p>
        {icon && <span className="text-white/30">{icon}</span>}
      </div>
      <div className="relative mt-2.5">{value}</div>
      {sub && <div className="relative mt-1 text-[11px] text-[#92929f]">{sub}</div>}
    </div>
  );
}

export function SectionHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex items-center justify-between px-0.5">
      <h2 className="font-display text-[17px] font-semibold tracking-tight">{title}</h2>
      {action}
    </div>
  );
}
