import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTRACTS, CURVE, curvePrice, reserveForSold, graduationReserveBnb, curveBuy,
  sniperAdvantage, sha256Hex, commitment, verifyReveal, merkleTree, merkleProof,
  verifyMerkleProof, allocate, poolLaunchCheck, vestingUnlocked, vestingTable,
  buildLaunchPlan,
} from "../lib.mjs";

test("verified Flap addresses are well-formed", () => {
  for (const a of Object.values(CONTRACTS)) assert.match(a, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(CONTRACTS.portal, "0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0");
  assert.equal(CONTRACTS.poolLaunchPortal, "0x000042108465206185A077Edc3F3fd2b49060000");
});

test("curve: graduation reserve is ~16 BNB (matches Flap docs)", () => {
  assert.ok(Math.abs(graduationReserveBnb() - 16) < 0.05, graduationReserveBnb());
  assert.equal(reserveForSold(0), 0);
  assert.ok(curvePrice({ sold: 400_000_000 }) > curvePrice({ sold: 0 }));
});

test("curve buy: price rises, fee taken, graduation flag", () => {
  const b = curveBuy({ sold: 0, bnbIn: 1 });
  assert.ok(b.tokensOut > 0 && b.priceAfterBnb > curvePrice({ sold: 0 }));
  assert.equal(b.feeBnb, 0.01);
  assert.equal(b.graduated, false);
  assert.equal(curveBuy({ sold: 790_000_000, bnbIn: 5 }).graduated, true);
  assert.throws(() => curveBuy({ bnbIn: 0 }));
});

test("sequential buys reward the first sniper", () => {
  const s = sniperAdvantage({ buyers: 20, bnbEach: 0.5 });
  assert.ok(s.firstTokens > s.lastTokens);
  assert.ok(s.firstVsLastPct > 5, s.firstVsLastPct);
});

test("sha256 known vector", async () => {
  assert.equal(await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("commit-reveal: correct reveal verifies, tampered amount fails", async () => {
  const c = { launchId: "launch-1", wallet: "0xAbC", amountBnb: 0.25, salt: "s3cret" };
  const h = await commitment(c);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(await verifyReveal({ ...c, expected: h }), true);
  assert.equal(await verifyReveal({ ...c, amountBnb: 2.5, expected: h }), false);
  assert.equal(await verifyReveal({ ...c, salt: "wrong", expected: h }), false);
  // commitment itself leaks neither amount nor wallet in plaintext
  assert.ok(!h.includes("0.25") && !h.toLowerCase().includes("abc"));
});

test("merkle whitelist: member proves, non-member cannot", async () => {
  const wl = ["0x111", "0x222", "0x333", "0x444", "0x555"];
  const { root, proof } = await merkleProof(wl, "0x333");
  assert.equal(await verifyMerkleProof({ wallet: "0x333", proof, root }), true);
  assert.equal(await verifyMerkleProof({ wallet: "0x999", proof, root }), false);
  await assert.rejects(() => merkleProof(wl, "0x999"));
  const t = await merkleTree(wl);
  assert.equal(t.root, root);
});

test("allocation: uniform price, order-independent (anti-sniper)", () => {
  const commits = [
    { wallet: "0xa", amountBnb: 2 }, { wallet: "0xb", amountBnb: 0.1 },
    { wallet: "0xc", amountBnb: 0.5 }, { wallet: "0xd", amountBnb: 1 },
  ];
  const args = { raiseTargetBnb: 1.8, tokenPool: 500_000_000, capBnb: 0.5 };
  const r1 = allocate({ commits, ...args });
  const r2 = allocate({ commits: [...commits].reverse(), ...args });
  const byWallet = (r) => Object.fromEntries(r.rows.map((x) => [x.wallet, x.acceptedBnb]));
  assert.deepEqual(byWallet(r1), byWallet(r2));
  // small wallet fills fully; capped whale cannot exceed cap
  assert.equal(byWallet(r1)["0xb"], 0.1);
  assert.ok(byWallet(r1)["0xa"] <= 0.5);
  // every accepted BNB buys tokens at the same clearing price
  for (const row of r1.rows) {
    if (row.acceptedBnb > 0) {
      assert.ok(Math.abs(row.tokens * r1.clearingPriceBnb - row.acceptedBnb) < 0.01);
    }
  }
  // refunds return exactly the unfilled part
  assert.ok(Math.abs(r1.acceptedBnb + r1.refundBnb - r1.demandBnb) < 1e-6);
});

test("allocation: undersubscribed fills all (subject to cap), duplicates rejected", () => {
  const r = allocate({
    commits: [{ wallet: "0xa", amountBnb: 0.2 }, { wallet: "0xb", amountBnb: 0.3 }],
    raiseTargetBnb: 8, tokenPool: 500_000_000, capBnb: 0.5,
  });
  assert.equal(r.acceptedBnb, 0.5);
  assert.equal(r.refundBnb, 0);
  assert.throws(() => allocate({
    commits: [{ wallet: "0xa", amountBnb: 0.2 }, { wallet: "0xA", amountBnb: 0.2 }],
    raiseTargetBnb: 8, tokenPool: 1,
  }), /duplicate/);
});

test("pool launch floors match official docs example", () => {
  // Docs: BNB $600, 3 BNB in pool, 50% supply in pool -> quote $1,800,
  // creation floor $1,500, graduation floor $3,000, allowed but not graduated.
  const c = poolLaunchCheck({ poolQuoteBnb: 3, bnbUsd: 600, poolSharePct: 50 });
  assert.equal(c.quoteUsd, 1800);
  assert.equal(c.creationFloorUsd, 1500);
  assert.equal(c.graduationFloorUsd, 3000);
  assert.equal(c.launchAllowed, true);
  assert.equal(c.graduated, false);
  assert.equal(poolLaunchCheck({ poolQuoteBnb: 5, bnbUsd: 600, poolSharePct: 50 }).graduated, true);
  assert.equal(poolLaunchCheck({ poolQuoteBnb: 1, bnbUsd: 600, poolSharePct: 50 }).launchAllowed, false);
});

test("vesting: cliff then linear, table is monotone", () => {
  const v = { totalTokens: 100_000_000, cliffDays: 90, vestDays: 365 };
  assert.equal(vestingUnlocked({ ...v, elapsedDays: 89 }), 0);
  assert.equal(vestingUnlocked({ ...v, elapsedDays: 90 }), 0);
  assert.ok(Math.abs(vestingUnlocked({ ...v, elapsedDays: 90 + 182.5 }) - 50_000_000) < 1);
  assert.equal(vestingUnlocked({ ...v, elapsedDays: 9999 }), 100_000_000);
  const t = vestingTable(v);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].unlocked >= t[i - 1].unlocked);
});

test("launch plan: honest gate blocks unaudited pool-launch factory", () => {
  const p = buildLaunchPlan({ route: "pool-launch", raiseTargetBnb: 8, bnbUsd: 600 });
  assert.equal(p.gate.mainnetReady, false);
  assert.ok(p.gate.blockers.some((b) => b.includes("audit")));
  assert.ok(p.warnings.some((w) => w.includes("DRY-RUN")));
  const ok = buildLaunchPlan({ route: "pool-launch", raiseTargetBnb: 8, bnbUsd: 600, factoryAudited: true });
  assert.equal(ok.gate.mainnetReady, true);
  const low = buildLaunchPlan({ route: "pool-launch", raiseTargetBnb: 1, bnbUsd: 600, factoryAudited: true });
  assert.equal(low.gate.mainnetReady, false);
  assert.ok(low.warnings.some((w) => w.includes("creation floor")));
  assert.equal(CURVE.supply, 1_000_000_000);
});
