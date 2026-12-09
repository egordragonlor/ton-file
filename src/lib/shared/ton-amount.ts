/** Exact TON <-> nanoton conversion using bigint (no floating point). */
export const NANO = BigInt(1_000_000_000);

export function toNano(ton: string): bigint {
  const s = ton.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,9})?$/.test(s)) throw new Error("Invalid TON amount");
  const [whole, frac = ""] = s.split(".");
  return BigInt(whole) * NANO + BigInt(frac.padEnd(9, "0"));
}

export function fromNano(nano: bigint | string | number, maxDecimals = 9): string {
  const n = BigInt(typeof nano === "number" ? Math.trunc(nano) : nano);
  const neg = n < BigInt(0);
  const abs = neg ? -n : n;
  const whole = abs / NANO;
  let frac = (abs % NANO).toString().padStart(9, "0").slice(0, maxDecimals).replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole.toString()}${frac ? "." + frac : ""}`;
}

export function formatTon(nano: bigint | string | number, maxDecimals = 4) {
  const v = fromNano(nano, maxDecimals);
  const [w, f] = v.split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return f ? `${grouped}.${f}` : grouped;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}
