import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStartParam, parseStartParam } from "../src/lib/shared/links";
import { toStars } from "../src/lib/server/rates";
import { isTonAddress } from "../src/lib/shared/ton-address";
import { DealInput } from "../src/lib/server/deal-input";

test("deal deep link: d_ and deal_ prefixes round-trip", () => {
  assert.equal(buildStartParam({ deal: "Ab12Cd34Ef56Gh78" }), "d_Ab12Cd34Ef56Gh78");
  assert.deepEqual(parseStartParam("d_Ab12Cd34Ef56Gh78"), { deal: "Ab12Cd34Ef56Gh78" });
  assert.deepEqual(parseStartParam("deal_Ab12Cd34Ef56Gh78"), { deal: "Ab12Cd34Ef56Gh78" });
  // deal does not clash with product (both start with letters handled separately)
  assert.deepEqual(parseStartParam("p_Prod12345-d_Ab12Cd34Ef56Gh78"), { product: "Prod12345", deal: "Ab12Cd34Ef56Gh78" });
  assert.deepEqual(parseStartParam("d_<script>"), {});
});

test("toStars: converts USD/TON with rounding up, Stars pass through", () => {
  const rates = { starUsd: 0.013, tonUsd: 3 };
  assert.equal(toStars(50, "USD", rates), Math.ceil(50 / 0.013));
  assert.equal(toStars(10, "TON", rates), Math.ceil(30 / 0.013));
  assert.equal(toStars(1500, "XTR", rates), 1500);
  assert.equal(toStars(0.0001, "USD", rates), 1);
});

test("isTonAddress: accepts raw and user-friendly, rejects junk", () => {
  assert.ok(isTonAddress("0:" + "a".repeat(64)));
  assert.ok(isTonAddress("UQ" + "A".repeat(46)));
  assert.ok(isTonAddress("EQ" + "b_-".repeat(15) + "x"));
  assert.ok(!isTonAddress("UQ" + "A".repeat(10)));
  assert.ok(!isTonAddress("hello world"));
  assert.ok(!isTonAddress("1:" + "a".repeat(64)));
});

test("DealInput: normalises client username and validates fields", () => {
  const ok = DealInput.parse({ title: " Logo ", clientUsername: "@john_doe", price: 50, currency: "USD", revisions: 2 });
  assert.equal(ok.title, "Logo");
  assert.equal(ok.clientUsername, "john_doe");
  assert.equal(DealInput.parse({ title: "x", clientUsername: "https://t.me/john_doe", price: 1, currency: "TON", revisions: 0 }).clientUsername, "john_doe");
  assert.throws(() => DealInput.parse({ title: "x", clientUsername: "a b", price: 1, currency: "USD", revisions: 0 }));
  assert.throws(() => DealInput.parse({ title: "x", price: -1, currency: "USD", revisions: 0 }));
  assert.throws(() => DealInput.parse({ title: "x", price: 1, currency: "EUR", revisions: 0 }));
  assert.throws(() => DealInput.parse({ title: "x", price: 1, currency: "USD", revisions: 21 }));
});
