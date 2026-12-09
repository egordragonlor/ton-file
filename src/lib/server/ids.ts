import "server-only";
import { customAlphabet } from "nanoid";

const ALNUM = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
export const newSlug = customAlphabet(ALNUM, 10);
export const newReferralCode = customAlphabet(ALNUM, 8);
export const newStorageId = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 20);
