import { Address } from "@ton/core";

/** Parse any address form (raw 0:<hex>, EQ…, UQ…). Returns null if invalid. */
export function parseAddress(input: string | null | undefined): Address | null {
  if (!input) return null;
  try {
    return Address.parse(input.trim());
  } catch {
    return null;
  }
}

export function toRaw(addr: Address) {
  return addr.toRawString();
}

/**
 * User-friendly, NON-bounceable form (UQ… / 0Q… on testnet). Used as the
 * destination for payments to personal wallets so funds are delivered even if
 * the wallet contract is not deployed yet. TON Connect requires friendly form.
 */
export function toFriendly(addr: Address, network: "mainnet" | "testnet") {
  return addr.toString({ urlSafe: true, bounceable: false, testOnly: network === "testnet" });
}

export function sameAddress(a: string | null | undefined, b: string | null | undefined) {
  const pa = parseAddress(a);
  const pb = parseAddress(b);
  return !!pa && !!pb && pa.equals(pb);
}
