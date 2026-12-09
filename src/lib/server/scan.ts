import "server-only";
import { fileTypeFromBuffer } from "file-type";
import { env } from "./env";
import { readHead, signedDownloadUrl } from "./storage";
import { ALLOWED_TYPES, BLOCKED_SNIFFED } from "../shared/file-types";

export interface ScanResult {
  status: "clean" | "rejected" | "pending";
  note: string;
}

/**
 * Quarantine scan for a freshly uploaded private file.
 *  1. Built-in: magic-byte sniffing — executables are rejected; formats with a
 *     reliable signature must match their extension.
 *  2. Optional external scanner (SCAN_WEBHOOK_URL): receives a 10-minute signed
 *     URL and must answer {"status":"clean"|"infected"|"pending","note":"…"}.
 *     "pending" keeps the file quarantined until the scanner calls back
 *     POST /api/scan/callback.
 * Files stay unavailable for sale until status = clean.
 */
/** Pure magic-byte inspection (unit-tested). Returns a rejection, or null if the bytes look fine. */
export async function inspectHead(head: Uint8Array, extension: string): Promise<ScanResult | null> {
  const sniffed = await fileTypeFromBuffer(head);
  if (sniffed && BLOCKED_SNIFFED.has(sniffed.ext)) return { status: "rejected", note: `Executable content (${sniffed.ext})` };
  if (sniffed && ["exe", "dll"].includes(sniffed.ext)) return { status: "rejected", note: "Executable content" };
  if (head[0] === 0x4d && head[1] === 0x5a) return { status: "rejected", note: "Windows executable header" };
  if (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) return { status: "rejected", note: "ELF executable header" };

  const expected = ALLOWED_TYPES[extension]?.sniff;
  if (expected && (!sniffed || !expected.includes(sniffed.ext))) {
    return { status: "rejected", note: `Content doesn't match .${extension} (detected: ${sniffed?.ext ?? "unknown"})` };
  }
  return null;
}

export async function scanUploadedFile(file: { id: string; storage_path: string; extension: string; original_name: string }): Promise<ScanResult> {
  const rejected = await inspectHead(await readHead(file.storage_path), file.extension);
  if (rejected) return rejected;

  const scanner = env.scanWebhook();
  if (!scanner.url) return { status: "clean", note: "Built-in checks passed" };

  try {
    const url = await signedDownloadUrl(file.storage_path, file.original_name, 600);
    const res = await fetch(scanner.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(scanner.secret ? { authorization: `Bearer ${scanner.secret}` } : {}) },
      body: JSON.stringify({ fileId: file.id, url, fileName: file.original_name, callbackUrl: `${env.appUrl()}/api/scan/callback` }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json()) as { status?: string; note?: string };
    if (json.status === "clean") return { status: "clean", note: json.note ?? "External scan clean" };
    if (json.status === "infected") return { status: "rejected", note: json.note ?? "Malware detected" };
    return { status: "pending", note: json.note ?? "Waiting for external scan" };
  } catch (e) {
    // fail closed: keep quarantined, staff can re-run
    return { status: "pending", note: `Scanner unavailable: ${(e as Error).message}` };
  }
}
