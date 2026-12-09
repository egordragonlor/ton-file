import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validateInitData } from "../src/lib/telegram/init-data";
import { buildStartParam, parseStartParam, miniAppLink } from "../src/lib/shared/links";
import { splitAmount } from "../src/lib/server/commerce";
import { inspectHead } from "../src/lib/server/scan";
import { extensionOf } from "../src/lib/shared/file-types";

const TOKEN = "123456:TEST-token";

function signedInitData(fields: Record<string, string>, token = TOKEN) {
  const dcs = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(dcs).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

test("initData: valid signature is accepted and user/start_param are returned", () => {
  const data = signedInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 42, first_name: "Egor" }), start_param: "p_Abc123xyz" });
  const v = validateInitData(data, TOKEN);
  assert.equal(v.user.id, 42);
  assert.equal(v.startParam, "p_Abc123xyz");
});

test("initData: tampered user, wrong token and stale data are rejected", () => {
  const now = Math.floor(Date.now() / 1000);
  const data = signedInitData({ auth_date: String(now), user: JSON.stringify({ id: 42 }) });
  assert.throws(() => validateInitData(data.replace("42", "43"), TOKEN), /mismatch/);
  assert.throws(() => validateInitData(data, "999:other"), /mismatch/);
  const stale = signedInitData({ auth_date: String(now - 3 * 86400), user: JSON.stringify({ id: 42 }) });
  assert.throws(() => validateInitData(stale, TOKEN), /expired/);
  assert.throws(() => validateInitData("user=%7B%7D", TOKEN), /hash/);
});

test("deep links round-trip and accept long aliases", () => {
  const sp = buildStartParam({ product: "Abc123xyz9", ref: "k3Jd9sQa" });
  assert.equal(sp, "p_Abc123xyz9-r_k3Jd9sQa");
  assert.deepEqual(parseStartParam(sp), { product: "Abc123xyz9", ref: "k3Jd9sQa" });
  assert.deepEqual(parseStartParam("product_123abc"), { product: "123abc" });
  assert.deepEqual(parseStartParam("store_Soloma_Office"), { store: "soloma_office" });
  assert.deepEqual(parseStartParam("p_<script>"), {});
  assert.equal(miniAppLink("tonfile_app_bot", "app", "p_x1y2z3"), "https://t.me/tonfile_app_bot/app?startapp=p_x1y2z3");
});

test("commission split always sums to the price; referral comes out of the fee", () => {
  for (const amount of [1, 7, 99, 250, 100000]) {
    const s = splitAmount(amount, 1000, 2000, true);
    assert.equal(s.creator + s.fee, amount);
    assert.ok(s.referrer <= s.fee);
  }
  assert.deepEqual(splitAmount(250, 1000, 2000, true), { fee: 25, referrer: 5, creator: 225 });
  assert.deepEqual(splitAmount(250, 1000, 2000, false), { fee: 25, referrer: 0, creator: 225 });
  assert.deepEqual(splitAmount(5, 1000, 2000, true), { fee: 0, referrer: 0, creator: 5 });
});

test("upload inspection: executables and disguised files are rejected", async () => {
  const pe = new Uint8Array(4100);
  pe.set([0x4d, 0x5a, 0x90, 0x00]);
  assert.equal((await inspectHead(pe, "zip"))?.status, "rejected");
  const elf = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, ...new Array(60).fill(0)]);
  assert.equal((await inspectHead(elf, "blend"))?.status, "rejected");
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(60).fill(0)]);
  assert.match((await inspectHead(zip, "pdf"))?.note ?? "", /doesn't match \.pdf/);
  const pdf = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
  assert.equal(await inspectHead(pdf, "pdf"), null);
  assert.equal(await inspectHead(new TextEncoder().encode("LUT_3D_SIZE 2\n0 0 0\n"), "cube"), null);
  assert.equal(extensionOf("My.Pack.ZIP"), "zip");
});
