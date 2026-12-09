import "server-only";
import { env } from "../server/env";

/**
 * TON Center API v3 — GET /api/v3/transactions
 * Docs: https://docs.ton.org/applications/api/toncenter/v3/blockchain-data/get-transactions
 * Auth: X-API-Key header.
 */
export interface V3MessageContent {
  body?: string | null;
  hash?: string;
  decoded?: { type?: string; comment?: string } | null;
}

export interface V3Message {
  hash?: string;
  source?: string | null;
  destination?: string | null;
  value?: string | null;
  bounced?: boolean | null;
  bounce?: boolean | null;
  message_content?: V3MessageContent | null;
}

export interface V3Transaction {
  account: string;
  hash: string;
  lt: string;
  now: number;
  description?: {
    aborted?: boolean;
    compute_ph?: { success?: boolean; skipped?: boolean; reason?: string };
  };
  in_msg?: V3Message | null;
}

function baseUrl() {
  return env.tonNetwork() === "mainnet" ? "https://toncenter.com" : "https://testnet.toncenter.com";
}

async function call<T>(path: string, query: Record<string, string | number>): Promise<T> {
  const qs = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  const headers: Record<string, string> = { accept: "application/json" };
  const key = env.toncenterApiKey();
  if (key) headers["X-API-Key"] = key;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${baseUrl()}${path}?${qs}`, { headers, cache: "no-store" });
    if (res.ok) return (await res.json()) as T;
    lastErr = new Error(`TON Center ${path} ${res.status}: ${await res.text().catch(() => "")}`);
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  throw lastErr;
}

/** Incoming/outgoing transactions of an account since `startUtime`, newest first. */
export async function getAccountTransactions(account: string, startUtime: number, limit = 100) {
  const data = await call<{ transactions: V3Transaction[] }>("/api/v3/transactions", {
    account,
    start_utime: Math.max(0, Math.floor(startUtime)),
    limit,
    offset: 0,
    sort: "desc",
  });
  return data.transactions ?? [];
}
