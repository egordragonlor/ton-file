import { beginCell, Cell } from "@ton/core";

/** Text comment payload: 32-bit zero opcode followed by the UTF-8 text (TON docs, message builders). */
export function commentPayload(text: string): string {
  return beginCell().storeUint(0, 32).storeStringTail(text).endCell().toBoc().toString("base64");
}

/** Decode a text comment from a base64 BOC message body. Returns null if it is not a text comment. */
export function decodeComment(bodyBase64: string | null | undefined): string | null {
  if (!bodyBase64) return null;
  try {
    const slice = Cell.fromBase64(bodyBase64).beginParse();
    if (slice.remainingBits < 32) return null;
    if (slice.loadUint(32) !== 0) return null;
    return slice.loadStringTail();
  } catch {
    return null;
  }
}
