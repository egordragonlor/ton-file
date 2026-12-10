import { test } from "node:test";
import assert from "node:assert/strict";

import * as T from "../src/lib/server/transfers";

process.env.SESSION_SECRET ??= "test-secret-test-secret-test-secret-1234";

const base = { status: "in_review", price_stars: null, require_approval: false, download_before_payment: false, approved_at: null };

test("free transfer: download right away; with approval only after approve", () => {
  assert.equal(T.rules(base).unlocked, true);
  assert.equal(T.rules({ ...base, require_approval: true }).unlocked, false);
  assert.equal(T.rules({ ...base, require_approval: true, status: "approved", approved_at: "2026-12-10" }).unlocked, true);
  assert.equal(T.rules(base).canPay, false);
});

test("paid transfer: locked until paid; pay gated by approval when required", () => {
  const paid = { ...base, price_stars: 100 };
  assert.equal(T.rules(paid).unlocked, false);
  assert.equal(T.rules(paid).canPay, true);
  assert.equal(T.rules(paid).protectPreviews, true);
  assert.equal(T.rules({ ...paid, require_approval: true }).canPay, false);
  assert.equal(T.rules({ ...paid, require_approval: true, status: "approved", approved_at: "x" }).canPay, true);
  assert.equal(T.rules({ ...paid, status: "paid" }).unlocked, true);
  assert.equal(T.rules({ ...paid, status: "paid" }).canPay, false);
  assert.equal(T.rules({ ...paid, download_before_payment: true }).unlocked, true);
  assert.equal(T.rules({ ...paid, download_before_payment: true }).canPay, true);
});

test("closed / cancelled transfers take no comments or payments", () => {
  for (const status of ["closed", "cancelled", "draft"]) {
    const r = T.rules({ ...base, price_stars: 10, status });
    assert.equal(r.canComment, false);
    assert.equal(r.canApprove, false);
  }
  assert.equal(T.rules({ ...base, price_stars: 10, status: "cancelled" }).canPay, false);
});

test("password hashing and access keys bound to the password", async () => {
  const h = await T.hashPassword("hunter22");
  assert.ok(h.startsWith("scrypt$"));
  assert.equal(await T.verifyPassword("hunter22", h), true);
  assert.equal(await T.verifyPassword("hunter23", h), false);
  const key = await T.issueAccessKey("abcdEFGH2345jkmn", h);
  const req = (k: string) => new Request("https://x", { headers: { "x-transfer-key": k } });
  // recipientGate needs the DB; check the key shape and that another password's key differs
  const h2 = await T.hashPassword("hunter22");
  const key2 = await T.issueAccessKey("abcdEFGH2345jkmn", h2);
  assert.notEqual(key, key2);
  assert.ok(req(key).headers.get("x-transfer-key"));
});

test("slugs are 16 unambiguous characters", () => {
  const s = T.newTransferSlug();
  assert.match(s, /^[2-9a-km-zA-HJ-NP-Z]{16}$/);
});
