# 404Launch — Fair, Private Token Launches on Flap

BNB Privacy Hackathon · **Flap track — Privacy-Powered Token Launches** ($5,000)
· Built by Ghost404, Indonesia.

A Flap launch today is a sniper race: the first block buys the bonding curve
cheapest, presale orders are public before they fill, and whales crowd out
small wallets. 404Launch wraps a Flap launch in a **commit–reveal batch**:

1. **Commit** — only `SHA-256(launch:wallet:amount:salt)` goes public.
   Amounts can't be copied or front-run.
2. **Private whitelist** — Merkle root public, invite list never published;
   members prove eligibility with a proof path.
3. **Reveal + allocate** — one **uniform clearing price** for everyone,
   per-wallet caps with capped equal-share water-filling (small wallets fill
   first), exact refunds. Allocation is order-independent: block position
   and gas bidding buy nothing.
4. **Launch on Flap** — Pool Launch route: the Launcher calls
   `launchTaxTokenV2`, pool seeded with the raise, LP burned, same tx.
   (Bonding-curve route via `Portal.newTokenV6` also modelled.)
5. **Vesting transparency** — team tokens on a public cliff+linear schedule
   (Flap Token Locker), identities private.

## Run
```bash
npm test          # 12/12
npx serve .       # or any static server; open index.html
```
The simulator lets you commit/reveal a hash, run the batch allocation with
whales + caps, see the sniper advantage on the real Flap curve math
(20 × 0.5 BNB sequential buys), prove whitelist membership, and build the
launch plan with its honest gate.

## Verified Flap contracts (BNB Chain, chainId 56)
Portal `0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0` ·
VaultPortal `0x90497450f2a706f1951b5bdda52B4E5d16f34C06` ·
Pool Launch Portal `0x000042108465206185A077Edc3F3fd2b49060000` ·
FlapTokenLocker `0x0000A8B6741441BB4Ba0DFE313a2bc7b2Cf10000`
Official registry/docs, code-checked live on BSC 20 Dec 2026. Curve model
`(x+h)(y+r)=K`, r=6.14, h=107,036,752, 1% fee; graduation reserve at 800M
sold ≈ 16 BNB, matching Flap docs (unit-tested).

## Honest status
Dry-run demo + reference design. **No token deployed, no BNB spent, nothing
signed.** Flap Pool Launch is beta on BNB Chain: a Launcher Factory must be
audited and enabled by Flap before mainnet launch — that audit is the gate,
stated in the app, plan builder, and video. Privacy scope is exact: amounts
hidden until reveal, whitelist list unpublished, uniform price kills the
batch sniper edge; committer wallets are pseudonymous (not anonymous) and
post-launch trading is public. See RESEARCH.md.
