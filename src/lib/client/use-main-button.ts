"use client";

import { useEffect, useRef, useState } from "react";
import { mainButton } from "./telegram";
import { accentHex, accentInk } from "./appearance";

/**
 * Drives Telegram's native MainButton (bottom bar) while the component is
 * mounted. Returns `native=false` outside Telegram so the page renders its own
 * fallback button instead — the action is identical either way.
 */
export function useMainButton(opts: { text: string; onClick: () => void; visible?: boolean; loading?: boolean; enabled?: boolean }) {
  const { text, visible = true, loading = false, enabled = true } = opts;
  const cb = useRef(opts.onClick);
  cb.current = opts.onClick;
  const [native, setNative] = useState(false);

  useEffect(() => {
    const mb = mainButton();
    if (!mb) return;
    setNative(true);
    const handler = () => cb.current();
    mb.onClick(handler);
    return () => {
      mb.offClick(handler);
      mb.hideProgress();
      mb.hide();
    };
  }, []);

  useEffect(() => {
    const mb = mainButton();
    if (!mb) return;
    mb.setParams({ text, color: accentHex(), text_color: accentInk(), is_active: enabled && !loading, is_visible: visible, has_shine_effect: enabled && !loading });
    if (loading) mb.showProgress(false);
    else mb.hideProgress();
  }, [text, visible, loading, enabled]);

  return { native };
}
