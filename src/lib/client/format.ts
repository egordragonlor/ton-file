export function timeAgo(iso: string | null | undefined) {
  if (!iso) return "";
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function shortAddress(a: string | null | undefined, n = 4) {
  if (!a) return "";
  return a.length > 2 * n + 3 ? `${a.slice(0, n + 2)}…${a.slice(-n)}` : a;
}

/** TON Center v3 returns base64 hashes; explorers use hex. */
export function hashToHex(hash: string) {
  if (/^[0-9a-f]{64}$/i.test(hash)) return hash.toLowerCase();
  try {
    const bin = atob(hash.replace(/-/g, "+").replace(/_/g, "/"));
    return Array.from(bin, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  } catch {
    return hash;
  }
}

export function explorerTx(hash: string, network: string) {
  return `https://${network === "testnet" ? "testnet." : ""}tonviewer.com/transaction/${hashToHex(hash)}`;
}

export function explorerAddress(addr: string, network: string) {
  return `https://${network === "testnet" ? "testnet." : ""}tonviewer.com/${addr}`;
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
