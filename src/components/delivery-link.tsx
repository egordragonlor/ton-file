"use client";

import { useState } from "react";
import { Check, Copy, QrCode, Share2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { QR } from "./hud";
import { Button } from "./ui/primitives";
import { useToast } from "./ui/toast";
import { useT } from "@/lib/client/i18n";
import { copyText } from "@/lib/client/format";
import { haptic, shareLink } from "@/lib/client/telegram";

/** The private link block: monospace link, copy, share and an expandable QR code. */
export function DeliveryLink({ url, title, qrOpen = false }: { url: string; title: string; qrOpen?: boolean }) {
  const t = useT();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState(qrOpen);

  async function copy() {
    if (await copyText(url)) {
      haptic.success();
      setCopied(true);
      toast(t("common.copied"), "success");
      setTimeout(() => setCopied(false), 1600);
    }
  }

  return (
    <div>
      <div className="hud relative flex items-center gap-2 rounded-[14px] border border-white/[0.08] bg-[#101017] py-1.5 pl-3.5 pr-1.5">
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-[#c4b5fd]">{url.replace(/^https:\/\//, "")}</span>
        <button onClick={copy} aria-label={t("common.copy")} className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-white/[0.06] transition hover:bg-white/[0.1] active:scale-95">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={copied ? "y" : "n"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
              {copied ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
        <Button
          variant="secondary"
          icon={<Share2 className="size-4" />}
          onClick={() => {
            haptic.tap();
            shareLink(url, title);
          }}
        >
          {t("common.share")}
        </Button>
        <button
          type="button"
          aria-label="QR"
          aria-expanded={qr}
          onClick={() => {
            haptic.select();
            setQr((v) => !v);
          }}
          className={`grid size-12 place-items-center rounded-[14px] border transition active:scale-95 ${qr ? "border-violet-400/50 bg-violet-500/15" : "border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.07]"}`}
        >
          <QrCode className="size-5 shrink-0" strokeWidth={1.8} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {qr && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-col items-center pt-4">
              <QR value={url} size={168} />
              <p className="mt-3 text-xs text-[#858596]">{t("nd.qr")}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
