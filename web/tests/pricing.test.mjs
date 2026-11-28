// V9 tiered pricing: boundaries, exact splits, refunds and the job body's funding line. `node --test tests/` from web/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRICE_TIERS, checkTiers, imd, nextTierIn, priceFor, refundCoverage, splitOf, tierFor } from "../src/engine/pricing.ts";

const E = 10n ** 18n;

test("pricing: boundaries 1/4/5/9/10/14 map to 1, 1, 1.5, 1.5, 2, 2 IMD", () => {
  const want = { 1: E, 4: E, 5: (3n * E) / 2n, 9: (3n * E) / 2n, 10: 2n * E, 14: 2n * E };
  for (const [n, p] of Object.entries(want)) assert.equal(priceFor(Number(n)), p, `n=${n}`);
  for (let n = 1; n <= 14; n++) assert.equal(tierFor(n).tier, n <= 4 ? 1 : n <= 9 ? 2 : 3);
});

test("pricing: 0, 15, fractions and NaN are refused (the contract reverts BadEventCount)", () => {
  for (const n of [0, 15, -1, 2.5, NaN]) assert.throws(() => priceFor(n), RangeError);
});

test("pricing: every tier splits 50/25/12.5/12.5 exactly in wei, wallets equal, no remainder", () => {
  assert.ok(checkTiers());
  const exp = [
    [E, 5n * 10n ** 17n, 25n * 10n ** 16n, 125n * 10n ** 15n],
    [(3n * E) / 2n, 75n * 10n ** 16n, 375n * 10n ** 15n, 1875n * 10n ** 14n],
    [2n * E, E, 5n * 10n ** 17n, 25n * 10n ** 16n],
  ];
  for (const [p, sw, bu, w] of exp) {
    const s = splitOf(p);
    assert.deepEqual([s.swarm, s.burn, s.wallet1, s.wallet2], [sw, bu, w, w]);
    assert.equal(s.swarm + s.burn + s.wallet1 + s.wallet2, p);
    assert.equal(s.escrow, s.burn + s.wallet1 + s.wallet2);
  }
});

test("pricing: refunds scale by tier (escrow half; reserve tops up the Swarm half; never more than paid)", () => {
  for (const t of PRICE_TIERS) {
    const c = refundCoverage(t.price);
    assert.equal(c.escrowRefund, t.price / 2n);
    assert.equal(c.reserveTopUp, t.price / 2n);
    assert.equal(c.escrowRefund + c.reserveTopUp, c.fullRefund);
    assert.equal(c.fullRefund, t.price);
  }
});

test("pricing: display amounts and next-tier hints", () => {
  assert.equal(imd(E), "1"); assert.equal(imd((3n * E) / 2n), "1.5"); assert.equal(imd(1875n * 10n ** 14n), "0.1875");
  assert.deepEqual(nextTierIn(4), { more: 1, price: (3n * E) / 2n });
  assert.deepEqual(nextTierIn(7), { more: 3, price: 2n * E });
  assert.equal(nextTierIn(14), null);
});

test("pricing: tiers are contiguous and cover exactly 1..14", () => {
  const covered = PRICE_TIERS.flatMap((t) => Array.from({ length: t.max - t.min + 1 }, (_, i) => t.min + i));
  assert.deepEqual(covered, Array.from({ length: 14 }, (_, i) => i + 1));
});
