/**
 * TON address format check (not a checksum verification): raw "0:<64 hex>" or
 * user-friendly 48-char base64/base64url (EQ…/UQ…/kQ…/0Q…).
 */
export function isTonAddress(a: string) {
  const s = a.trim();
  if (/^(-1|0):[0-9a-fA-F]{64}$/.test(s)) return true;
  return /^[EUk0][Qf][A-Za-z0-9_\-+/]{46}$/.test(s);
}
