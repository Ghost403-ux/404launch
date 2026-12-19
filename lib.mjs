// 404Launch — fair, private token launches on Flap (BNB Chain). Dry-run only.
// All Flap addresses below are from the official registry/docs and were
// code-checked on BSC mainnet (eth_getCode) on 20 Dec 2026. See RESEARCH.md.
// Nothing here signs, broadcasts, deploys a token, or moves funds.

export const CHAIN_ID = 56;

export const CONTRACTS = {
  // Bonding-curve Portal (newTokenV6/V7, getTokenV8Safe)
  portal: "0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0",
  vaultPortal: "0x90497450f2a706f1951b5bdda52B4E5d16f34C06",
  taxTokenV3Impl: "0x024f18294970B5c76c0691b87f138A0317156422",
  // Pool Launch Portal (beta: newLauncher / launchTaxTokenV2)
  poolLaunchPortal: "0x000042108465206185A077Edc3F3fd2b49060000",
  // Vesting locks that keep earning dividends (Flap Token Locker)
  tokenLocker: "0x0000A8B6741441BB4Ba0DFE313a2bc7b2Cf10000",
};

// Latest BNB-quoted bonding curve per docs.flap.sh / flaplaunchpad/flap-sh.
// Docs warn: parameters are immutable per token and tables can lag —
// production code must read r/h/k from Portal.getTokenV8Safe(token).
export const CURVE = {
  supply: 1_000_000_000, // fixed 1B, 18 decimals
  r: 6.14,               // virtual quote reserve (BNB)
  h: 107_036_752,        // virtual token reserve
  k: 6_797_205_657.28,   // (x+h)(y+r) = K
  feeBps: 100,           // 1% curve fee on BNB Chain
  graduationSold: 800_000_000, // 80% of supply sold -> migrates to DEX
};

const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d;

// ---------- Flap bonding-curve math ----------
// x = token reserve (starts at supply), y = quote reserve (starts at 0).
export function curvePrice({ sold = 0 } = {}) {
  const x = CURVE.supply - sold;
  return CURVE.k / (x + CURVE.h) ** 2; // BNB per token
}

export function reserveForSold(sold) {
  if (sold < 0 || sold >= CURVE.supply) throw new Error("sold out of range");
  const x = CURVE.supply - sold;
  return CURVE.k / (x + CURVE.h) - CURVE.r; // BNB in reserve
}

export function graduationReserveBnb() {
  return reserveForSold(CURVE.graduationSold); // ~16 BNB on the latest curve
}

// Buy on the curve. Model assumption (labelled in UI): the 1% curve fee is
// taken from the BNB input before it enters the reserve.
export function curveBuy({ sold = 0, bnbIn }) {
  if (!(bnbIn > 0)) throw new Error("bnbIn must be > 0");
  const x = CURVE.supply - sold;
  const y = reserveForSold(sold);
  const fee = (bnbIn * CURVE.feeBps) / 10_000;
  const net = bnbIn - fee;
  const newX = CURVE.k / (y + CURVE.r + net) - CURVE.h;
  const tokensOut = x - newX;
  if (tokensOut <= 0) throw new Error("buy too small");
  return {
    tokensOut: round(tokensOut, 2),
    feeBnb: round(fee),
    avgPriceBnb: bnbIn / tokensOut,
    priceAfterBnb: curvePrice({ sold: sold + tokensOut }),
    soldAfter: round(sold + tokensOut, 2),
    graduated: sold + tokensOut >= CURVE.graduationSold,
  };
}

// Why batching matters: sequential curve buys reward whoever lands first.
// The first of N equal buyers gets strictly more tokens than the last.
export function sniperAdvantage({ buyers = 20, bnbEach = 0.5 } = {}) {
  let sold = 0; const fills = [];
  for (let i = 0; i < buyers; i++) {
    const f = curveBuy({ sold, bnbIn: bnbEach });
    fills.push(f.tokensOut); sold = f.soldAfter;
  }
  return {
    firstTokens: fills[0], lastTokens: fills[fills.length - 1],
    firstVsLastPct: round(((fills[0] / fills[fills.length - 1]) - 1) * 100, 2),
    fills,
  };
}

// ---------- Hashing (WebCrypto; works in browser + Node 20+) ----------
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Commit–reveal ----------
// Commit phase publishes ONLY this hash. Amount + salt stay private until
// reveal, so nobody can copy, front-run, or snipe a visible presale order.
export async function commitment({ launchId, wallet, amountBnb, salt }) {
  if (!launchId || !wallet || !(amountBnb > 0) || !salt) throw new Error("commitment needs launchId, wallet, amountBnb>0, salt");
  return sha256Hex(`404launch:v1:${launchId}:${String(wallet).toLowerCase()}:${amountBnb}:${salt}`);
}

export async function verifyReveal({ launchId, wallet, amountBnb, salt, expected }) {
  return (await commitment({ launchId, wallet, amountBnb, salt })) === String(expected).toLowerCase();
}

export function randomSalt() {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- Private whitelist (Merkle) ----------
// Only the root is public. A member proves eligibility with a proof path;
// the full whitelist (who was invited) is never published.
export async function leafOf(wallet) {
  return sha256Hex(`404launch:wl:${String(wallet).toLowerCase()}`);
}

async function hashPair(a, b) {
  const [lo, hi] = [a, b].sort();
  return sha256Hex(`404launch:node:${lo}:${hi}`);
}

export async function merkleTree(wallets) {
  if (!wallets?.length) throw new Error("empty whitelist");
  let level = [];
  for (const w of wallets) level.push(await leafOf(w));
  const layers = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(await hashPair(level[i], level[i + 1] ?? level[i]));
    }
    layers.push(next); level = next;
  }
  return { root: level[0], layers };
}

export async function merkleProof(wallets, wallet) {
  const idx0 = wallets.findIndex((w) => w.toLowerCase() === String(wallet).toLowerCase());
  if (idx0 < 0) throw new Error("wallet not in whitelist");
  const { root, layers } = await merkleTree(wallets);
  const proof = []; let idx = idx0;
  for (let l = 0; l < layers.length - 1; l++) {
    const layer = layers[l];
    const sib = idx % 2 === 0 ? (layer[idx + 1] ?? layer[idx]) : layer[idx - 1];
    proof.push(sib); idx = Math.floor(idx / 2);
  }
  return { root, proof, leaf: layers[0][idx0] };
}

export async function verifyMerkleProof({ wallet, proof, root }) {
  let cur = await leafOf(wallet);
  for (const sib of proof) cur = await hashPair(cur, sib);
  return cur === root;
}

// ---------- Fair allocation (uniform clearing, anti-sniper) ----------
// Every revealed commit fills at the SAME price. Order is irrelevant —
// permuting the input cannot change anyone's allocation (tested).
// Oversubscription: capped equal-share water-filling — small wallets fill
// first, whales are trimmed by the cap, excess redistributes to uncapped
// wallets. Unfilled BNB is refunded.
export function allocate({ commits, raiseTargetBnb, tokenPool, capBnb = Infinity }) {
  if (!(raiseTargetBnb > 0) || !(tokenPool > 0)) throw new Error("raiseTargetBnb and tokenPool must be > 0");
  if (!commits?.length) throw new Error("no commits");
  const seen = new Set();
  for (const c of commits) {
    const w = String(c.wallet).toLowerCase();
    if (seen.has(w)) throw new Error(`duplicate commit for ${w} (one commit per wallet)`);
    seen.add(w);
    if (!(c.amountBnb > 0)) throw new Error("commit amount must be > 0");
  }
  const demand = commits.reduce((s, c) => s + c.amountBnb, 0);
  // Water-filling: find fill level L (BNB accepted per wallet before cap)
  // such that sum(min(amount, cap, L)) = min(demand, target).
  const budget = Math.min(demand, raiseTargetBnb);
  let lo = 0, hi = Math.max(...commits.map((c) => Math.min(c.amountBnb, capBnb)));
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const total = commits.reduce((s, c) => s + Math.min(c.amountBnb, capBnb, mid), 0);
    if (total < budget) lo = mid; else hi = mid;
  }
  const level = (lo + hi) / 2;
  // If caps make the target unreachable, accepted < target: launch still
  // proceeds only if the Pool Launch creation floor is met (checked in plan).
  const rows = commits.map((c) => {
    const accepted = Math.min(c.amountBnb, capBnb, level);
    return {
      wallet: c.wallet,
      committedBnb: round(c.amountBnb),
      acceptedBnb: round(accepted),
      refundBnb: round(c.amountBnb - accepted),
      tokens: 0, // filled below once the clearing price is known
    };
  });
  const acceptedTotal = rows.reduce((s, r) => s + r.acceptedBnb, 0);
  const clearingPriceBnb = acceptedTotal > 0 ? acceptedTotal / tokenPool : 0;
  for (const r of rows) r.tokens = clearingPriceBnb ? round(r.acceptedBnb / clearingPriceBnb, 2) : 0;
  return {
    demandBnb: round(demand),
    acceptedBnb: round(acceptedTotal),
    refundBnb: round(demand - acceptedTotal),
    oversubscribedX: round(demand / raiseTargetBnb, 3),
    clearingPriceBnb,
    tokenPool,
    rows: rows.sort((a, b) => b.acceptedBnb - a.acceptedBnb),
  };
}

// ---------- Pool Launch floors (official docs) ----------
// graduationFloor = $1,500 x multiplier x totalSupply / poolToken
// creationFloor   =   $750 x multiplier x totalSupply / poolToken
export function poolLaunchCheck({ poolQuoteBnb, bnbUsd, poolSharePct = 50, multiplierBps = 10_000 }) {
  if (!(poolQuoteBnb >= 0) || !(bnbUsd > 0)) throw new Error("poolQuoteBnb>=0 and bnbUsd>0 required");
  if (poolSharePct <= 0 || poolSharePct > 100) throw new Error("poolSharePct must be 1..100");
  const mult = multiplierBps / 10_000;
  const share = poolSharePct / 100;
  const quoteUsd = poolQuoteBnb * bnbUsd;
  const graduationFloorUsd = (1500 * mult) / share;
  const creationFloorUsd = (750 * mult) / share;
  return {
    quoteUsd: round(quoteUsd, 2),
    creationFloorUsd: round(creationFloorUsd, 2),
    graduationFloorUsd: round(graduationFloorUsd, 2),
    launchAllowed: quoteUsd >= creationFloorUsd,
    graduated: quoteUsd >= graduationFloorUsd,
  };
}

// ---------- Vesting transparency ----------
// Team/insider tokens: public schedule, private identities. Anyone can
// verify how much unlocks when; nobody needs a doxxed cap table.
export function vestingUnlocked({ totalTokens, cliffDays, vestDays, elapsedDays }) {
  if (elapsedDays < cliffDays) return 0;
  if (vestDays <= 0 || elapsedDays >= cliffDays + vestDays) return totalTokens;
  return round((totalTokens * (elapsedDays - cliffDays)) / vestDays, 2);
}

export function vestingTable({ totalTokens, cliffDays, vestDays, points = [0, 30, 90, 180, 365, 730] }) {
  return points.map((d) => ({
    day: d,
    unlocked: vestingUnlocked({ totalTokens, cliffDays, vestDays, elapsedDays: d }),
    pct: round((vestingUnlocked({ totalTokens, cliffDays, vestDays, elapsedDays: d }) / totalTokens) * 100, 2),
  }));
}

// ---------- Launch plan + honest dry-run gate ----------
export function buildLaunchPlan({
  name = "Example", symbol = "EXMPL", route = "pool-launch",
  raiseTargetBnb = 8, poolSharePct = 50, bnbUsd = 600,
  capBnb = 0.5, factoryAudited = false,
} = {}) {
  if (!["pool-launch", "bonding-curve"].includes(route)) throw new Error("route must be pool-launch or bonding-curve");
  const floor = poolLaunchCheck({ poolQuoteBnb: raiseTargetBnb, bnbUsd, poolSharePct });
  const warnings = [
    "DRY-RUN: no token is deployed, no BNB moves, nothing is signed.",
    "Commit phase publishes hashes only; amounts/salts stay private until reveal.",
  ];
  if (route === "pool-launch" && !factoryAudited) {
    warnings.push("Pool Launch is beta on BNB Chain: the Launcher Factory must be audited and enabled by Flap before mainnet launch (LauncherFactoryNotEnabled otherwise). Until then: testnet / simulator only.");
  }
  if (route === "pool-launch" && !floor.launchAllowed) {
    warnings.push(`Raise is below the Pool Launch creation floor ($${floor.creationFloorUsd}); launchTaxTokenV2 would revert (LaunchLiquidityTooLow).`);
  }
  if (route === "bonding-curve") {
    warnings.push("Bonding-curve route is permissionless via Portal.newTokenV6, but the presale batch must settle before the curve opens or snipers race the first block.");
  }
  return {
    product: "404Launch",
    token: { name, symbol, chainId: CHAIN_ID },
    route,
    phases: [
      { phase: "1-commit", public: "SHA-256 commitment hash + Merkle whitelist root", private: "amount, salt, whitelist membership list" },
      { phase: "2-reveal", public: "revealed amount verified against commitment", private: "non-revealers stay unknown; unrevealed commits are excluded" },
      { phase: "3-allocate", public: "uniform clearing price, caps, refunds (order-independent)", private: "—" },
      route === "pool-launch"
        ? { phase: "4-launch", call: `PoolLaunchPortal(${CONTRACTS.poolLaunchPortal}).newLauncher(factory,data) -> Launcher.launchTaxTokenV2(...)`, effect: "token created, pool seeded with raised BNB, LP burned, same tx" }
        : { phase: "4-launch", call: `Portal(${CONTRACTS.portal}).newTokenV6(params)`, effect: "1B supply on bonding curve, migrates to DEX at 80% sold" },
      { phase: "5-vest", call: `FlapTokenLocker(${CONTRACTS.tokenLocker})`, effect: "team allocation locked on a public cliff+linear schedule" },
    ],
    economics: {
      raiseTargetBnb, capBnb, poolSharePct,
      poolLaunch: floor,
      bondingCurveGraduationReserveBnb: round(graduationReserveBnb(), 3),
      curveFeeBps: CURVE.feeBps,
    },
    contracts: CONTRACTS,
    gate: {
      mainnetReady: route === "bonding-curve" ? floor.launchAllowed : factoryAudited && floor.launchAllowed,
      blockers: [
        ...(route === "pool-launch" && !factoryAudited ? ["Launcher Factory audit + enablement by Flap"] : []),
        ...(!floor.launchAllowed ? ["raise below creation floor"] : []),
        "creator wallet funding + explicit human approval (never automated here)",
      ],
    },
    warnings,
  };
}
