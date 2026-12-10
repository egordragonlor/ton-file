"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { Copy, Eye, Share2, UserRound } from "lucide-react";
import { StatusPill, DeliveryThumb } from "./hud";
import { Stars } from "./ui/stars";
import { useToast } from "./ui/toast";
import { useT, useLocale, formatDate } from "@/lib/client/i18n";
import { copyText } from "@/lib/client/format";
import { haptic, shareLink } from "@/lib/client/telegram";
import { formatBytes } from "@/lib/shared/file-types";
import type { Delivery } from "@/lib/client/types";

/** One project in a list: thumbnail, project, client, size, date, statuses and quick actions. */
export function DeliveryRow({ d, index = 0 }: { d: Delivery; index?: number; onChanged?: () => void }) {
  const t = useT();
  const { locale } = useLocale();
  const toast = useToast();
  const live = d.delivery_status === "awaiting_payment" || d.delivery_status === "paid" || d.delivery_status === "delivered";

  async function copy() {
    if (await copyText(d.share_url)) {
      haptic.success();
      toast(t("common.copied"), "success");
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}
      className="panel group relative overflow-hidden rounded-[18px] transition-colors hover:border-white/[0.1]"
    >
      <Link href={`/deliveries/${d.id}`} onClick={() => haptic.tap()} className="flex items-center gap-3 p-3 pr-2">
        <DeliveryThumb d={d} className="size-[58px] rounded-[13px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-[15px] font-medium tracking-[-0.01em]">{d.title}</p>
            <Stars n={d.price_stars} className="shrink-0 text-[13px] font-medium text-white/85" />
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[#858596]">
            <UserRound className="size-3 shrink-0" />
            <span className="truncate">{d.paid_by ?? d.client_contact ?? t("dl.noClient")}</span>
          </p>
          <div className="mt-2 flex items-center gap-2">
            <StatusPill status={d.delivery_status} />
            <span className="truncate font-mono text-[10px] uppercase tracking-wider text-white/35">
              {d.total_size ? formatBytes(d.total_size) : "—"} · {formatDate(d.created_at, locale)}
            </span>
          </div>
        </div>
      </Link>
      {live && (
        <div className="flex border-t border-white/[0.05] text-[12px] text-white/60">
          <button onClick={copy} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 transition hover:bg-white/[0.03] hover:text-white active:bg-white/[0.05]">
            <Copy className="size-3.5" />
            {t("dl.copy")}
          </button>
          <button
            onClick={() => {
              haptic.tap();
              shareLink(d.share_url, d.title);
            }}
            className="flex flex-1 items-center justify-center gap-1.5 border-x border-white/[0.05] py-2.5 transition hover:bg-white/[0.03] hover:text-white active:bg-white/[0.05]"
          >
            <Share2 className="size-3.5" />
            {t("dl.share")}
          </button>
          <Link href={`/d/${d.slug}`} onClick={() => haptic.tap()} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 transition hover:bg-white/[0.03] hover:text-white active:bg-white/[0.05]">
            <Eye className="size-3.5" />
            {t("dl.open")}
          </Link>
        </div>
      )}
    </motion.div>
  );
}
