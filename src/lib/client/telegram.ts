"use client";

/**
 * Typed access to the official Telegram Mini Apps SDK
 * (https://telegram.org/js/telegram-web-app.js → window.Telegram.WebApp).
 * Only documented members are declared here.
 */
export interface TgWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { id: number; first_name?: string } };
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  isExpanded: boolean;
  ready(): void;
  expand(): void;
  close(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  openTelegramLink(url: string): void;
  downloadFile?(params: { url: string; file_name: string }, callback?: (accepted: boolean) => void): void;
  showAlert(message: string, callback?: () => void): void;
  showConfirm(message: string, callback?: (ok: boolean) => void): void;
  BackButton: { isVisible: boolean; show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback: {
    impactOccurred(style: "light" | "medium" | "heavy" | "rigid" | "soft"): void;
    notificationOccurred(type: "error" | "success" | "warning"): void;
    selectionChanged(): void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

export function tg(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  const w = window.Telegram?.WebApp;
  // The script defines WebApp even in a normal browser; initData is empty there.
  return w ?? null;
}

export function insideTelegram() {
  return !!tg()?.initData;
}

const atLeast = (v: string) => {
  try {
    return !!tg()?.isVersionAtLeast(v);
  } catch {
    return false;
  }
};

export const haptic = {
  tap: () => atLeast("6.1") && tg()?.HapticFeedback.impactOccurred("light"),
  success: () => atLeast("6.1") && tg()?.HapticFeedback.notificationOccurred("success"),
  error: () => atLeast("6.1") && tg()?.HapticFeedback.notificationOccurred("error"),
  select: () => atLeast("6.1") && tg()?.HapticFeedback.selectionChanged(),
};

export function openExternal(url: string) {
  const w = tg();
  if (w?.initData) w.openLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

/** Opens Telegram's native share sheet for a link. */
export function shareLink(url: string, text: string) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const w = tg();
  if (w?.initData) w.openTelegramLink(share);
  else if (navigator.share) navigator.share({ url, text }).catch(() => {});
  else window.open(share, "_blank", "noopener,noreferrer");
}

/** Bot API 8.0+ native download dialog; falls back to opening the signed URL. */
export function startDownload(url: string, fileName: string) {
  const w = tg();
  if (w?.initData && w.downloadFile && atLeast("8.0")) {
    w.downloadFile({ url, file_name: fileName });
    return;
  }
  if (w?.initData) {
    w.openLink(url);
    return;
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function confirmDialog(message: string): Promise<boolean> {
  const w = tg();
  if (w?.initData && atLeast("6.2")) return new Promise((res) => w.showConfirm(message, (ok) => res(ok)));
  return Promise.resolve(window.confirm(message));
}

export function setupTelegramChrome() {
  const w = tg();
  if (!w) return;
  w.ready();
  w.expand();
  if (atLeast("6.1")) {
    w.setHeaderColor("#000000");
    w.setBackgroundColor("#000000");
  }
  if (atLeast("7.10")) w.setBottomBarColor?.("#000000");
  if (atLeast("7.7")) w.disableVerticalSwipes?.();
}

export function backButton(): TgWebApp["BackButton"] | null {
  return atLeast("6.1") ? (tg()?.BackButton ?? null) : null;
}
