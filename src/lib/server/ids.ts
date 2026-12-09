import "server-only";
import { customAlphabet } from "nanoid";

// No look-alike characters (0/O, 1/I/L) — references are shown to humans.
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const SLUG_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

export const newPaymentReference = () => `TF-${customAlphabet(REF_ALPHABET, 12)()}`;
export const newSlug = customAlphabet(SLUG_ALPHABET, 10);
export const newReferralCode = customAlphabet(SLUG_ALPHABET, 8);
