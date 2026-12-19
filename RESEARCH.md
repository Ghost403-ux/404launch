# RESEARCH — Flap (verified 20 Dec 2026, WIB)

## Track
BNB Chain Privacy Hackathon, **Flap — Privacy-Powered Token Launches, $5,000**:
"Combine Flap's programmable token launch infrastructure with privacy
technology. Explore confidential auctions, private fundraising, anonymous
participation or privacy-preserving rewards."
Hackathon 15 Dec 2026 12:00 UTC – 15 Jan 2027 23:59 UTC
(= 16 Jan 2027 06:59 WIB). Source: BNB Chain blog (below).

## What Flap is (official sources only)
- On-chain token launch protocol for EVM chains (flap.sh). Two launch routes:
  1. **Bonding curve** — fixed 1B supply (18 decimals), constant-product curve
     with virtual reserves `(x+h)(y+r)=K`; migrates to a DEX once **80% of
     supply is sold**; remaining tokens + quote reserve become DEX liquidity.
     Latest BNB-quoted curve: `r=6.14, h=107,036,752, K=6,797,205,657.28`,
     **1% curve fee**. Price at token reserve x: `K/(x+h)^2`. Docs warn tables
     can lag: read `r/h/k` from `Portal.getTokenV8Safe(token)` in production.
     Our model reproduces the documented graduation reserve: at 800M sold,
     reserve = K/(200M+h) − r ≈ **16.0 BNB** (unit-tested).
  2. **Pool Launch (beta)** — no curve. A custom **Launcher** contract runs the
     pre-launch logic (presale / mint / crowdfund / allowlist), then calls the
     Pool Launch Portal's `launchTaxTokenV2`: token created, raised funds +
     pool share of supply seeded into a DEX pool, **LP burned**, same tx.
     Creator picks supply and pool share; part of the rest can be reserved to
     a Vault (vesting/airdrops/rewards) via Flap's Token Dock.
     Floors (official docs): `graduationFloor = $1,500 × multiplier ×
     totalSupply/poolToken`, `creationFloor = $750 × …` (50% pool share →
     $3,000 / $1,500; docs' worked example is reproduced in our tests).
- **Beta gate (important, honest):** on BNB Chain mainnet a Launcher Factory
  must be **audited and enabled by Flap** before it can launch
  (`LauncherFactoryNotEnabled` otherwise); token creation is paused for
  everyone else during beta. Testnet launcher creation can be previewed.
  → 404Launch mainnet is gated on that audit; this entry is a simulator +
  reference design, and says so everywhere.
- Tax Token V3: buy/sell tax routed to programmable vaults (dividends,
  buybacks, staking…); vanity suffix 7777 (tax) / 8888 (standard).
- Shared services include **Flap Token Locker** (vesting locks that keep
  earning dividends) — our vesting-transparency leg.
- `TokenStatus`: 0 Invalid · 1 Tradable · 4 DEX · 5 Staged · 6 Created.
- DEX on BNB Chain = PancakeSwap (DEX0).

## Verified contracts (BNB Chain, chainId 56)
From the official monorepo registry / docs.flap.sh ("Only trust addresses
from this registry or from docs.flap.sh"), then code-checked live via
`eth_getCode` on BSC mainnet, 20 Dec 2026 — all returned non-empty code:
- Portal (bonding curve) `0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0` (2,882 B proxy)
- VaultPortal `0x90497450f2a706f1951b5bdda52B4E5d16f34C06` (2,882 B)
- Tax Token V3 impl `0x024f18294970B5c76c0691b87f138A0317156422` (19,331 B)
- Pool Launch Portal `0x000042108465206185A077Edc3F3fd2b49060000` (2,787 B)
- FlapTokenLocker `0x0000A8B6741441BB4Ba0DFE313a2bc7b2Cf10000` (15,448 B)

No other addresses are claimed anywhere in this project. No 404Launch
contract is deployed; no token exists.

## Privacy design vs. what is actually private (honest model)
- **Commit phase:** only `SHA-256(launchId:wallet:amount:salt)` is public.
  Amounts cannot be copied/front-run; a sniper sees hashes, not order flow.
  Wallet address itself is visible as the committer (pseudonymous, not
  anonymous) — we do not claim anonymity.
- **Whitelist:** only the Merkle root is public; membership is proven per
  wallet. The invite list is never published.
- **Reveal/allocate:** amounts become public at reveal (necessary for a
  transparent uniform-price batch); non-revealers stay unknown and are
  excluded. Allocation is order-independent (tested by permutation), so
  block position / gas bidding buys nothing — that is the anti-sniper claim,
  and it is exactly scoped to the batch.
- **After launch:** trading on Flap/PancakeSwap is public like any token.
  404Launch does not shield post-launch transfers.
- **Vesting:** schedule + amounts public, beneficiary identities need not be.
- Known limits: commit–reveal needs a reveal window and liveness (griefing
  by non-reveal = exclusion + refund path in the Launcher design); one commit
  per wallet does not stop Sybil wallets — caps raise the cost, they don't
  eliminate it. A ZK/fair-sequencing upgrade is roadmap, not claimed.

## Sources
- https://github.com/flaplaunchpad/flap-sh (official monorepo: mechanism,
  curve params, Pool Launch beta, address registry, getTokenV8Safe example)
- https://docs.flap.sh/en/flap/v2/developers/bonding-curve/basic-and-mechanism
- https://docs.flap.sh/en/flap/v2/developers/pool-launch/basic-and-mechanism
- https://docs.flap.sh/en/flap/v2/developers/pool-launch/build-on-pool-launch
- https://docs.flap.sh/en/flap/developers/deployed-contract-addresses
- https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes
