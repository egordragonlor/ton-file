"use client";

import Link from "next/link";
import { clsx } from "clsx";
import { motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import type { DealCardData } from "@/lib/client/types";
import { useAgo, useD } from "@/lib/client/i18n-deals";
import { haptic } from "@/lib/client/telegram";
import { Avatar, DealStatusBadge } from "./bits";
import { Money } from "./money";

export function DealThumb({ url, title, className }: { url: string | null; title: string; className?: string }) {
  const hue = [...title].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <div className={clsx("relative shrink-0 overflow-hidden rounded-2xl border border-white/[0.07]", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div
          className="grid size-full place-items-center font-display text-lg font-semibold text-white/80"
          style={{ background: `linear-gradient(135deg, hsl(${hue} 60% 28%), hsl(${(hue + 60) % 360} 70% 16%))` }}
        >
          {title.slice(0, 1).toUpperCase()}
        </div>
      )}
    </div>
  );
}

export function DealCard({ deal, href, index = 0, as = "freelancer" }: { deal: DealCardData; href: string; index?: number; as?: "freelancer" | "client" }) {
  const d = useD();
  const ago = useAgo();
  const person = as === "freelancer" ? deal.client : deal.freelancer;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.35 }}>
      <Link href={href} onClick={() => haptic.tap()} className="group block">
        <div className="card-solid flex items-center gap-3.5 rounded-[20px] p-3 transition duration-200 active:scale-[0.985] group-hover:border-white/[0.12]">
          <DealThumb url={deal.thumbnail_url} title={deal.title} className="size-[60px]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{deal.title}</p>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-[#92929f]">
              {person ? (
                <>
                  <Avatar person={person} size={16} />
                  <span className="truncate">{person.name}</span>
                </>
              ) : (
                <span className="truncate">{d("deals.noClient")}</span>
              )}
              <span className="text-white/20">·</span>
              <span className="shrink-0">{ago(deal.last_activity_at)}</span>
            </div>
            <div className="mt-2"><DealStatusBadge status={deal.status} /></div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Money stars={deal.price_stars} size="sm" className="items-end" />
            <ChevronRight className="size-4 text-white/20 transition group-hover:translate-x-0.5" />
          </div>
        </div>
      </Link>
    </motion.div>
  );
}
