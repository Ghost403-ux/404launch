# 404Launch — HackQuest submission draft (Flap track)

Project name: 404Launch
Track: Flap — Privacy-Powered Token Launches ($5,000)

Tagline: Fair, private token launches on Flap — commit–reveal presale batch,
Merkle-private whitelist, one uniform clearing price, public vesting schedule.
Snipers get nothing; small wallets fill first.

Problem: Flap launches are a first-block race. Sequential bonding-curve buys
reward whoever lands first (our simulator on Flap's real curve parameters:
20 equal 0.5 BNB buys, the first buyer gets ~6.1× the tokens of the last),
presale order flow is public
before it fills, and whale commits crowd out everyone else.

Solution: 404Launch is a Launcher design for Flap Pool Launch (with the
bonding-curve route also modelled):
- Commit phase publishes only SHA-256(launch:wallet:amount:salt) — amounts
  cannot be copied or front-run.
- Whitelist eligibility via Merkle proof; only the root is public, the invite
  list is never published.
- Reveal, then capped equal-share water-filling allocation at a single
  uniform clearing price with exact refunds. Allocation is provably
  order-independent (unit-tested by permutation), so gas bidding and block
  position buy nothing.
- Launch through the Pool Launch Portal (launchTaxTokenV2): pool seeded with
  the raise, LP burned, same transaction. Creation/graduation floors checked
  against Flap's official formulas (docs' worked example reproduced in tests).
- Team allocation vests cliff+linear via Flap Token Locker: schedule public,
  identities private.

Demo: interactive simulator (commit/reveal, allocation with whales+caps,
real Flap curve math — graduation reserve ≈16 BNB at 800M sold, matching
docs — Merkle proof, vesting table, launch plan with honest gate). 12/12
tests pass. Verified Flap contracts (BSC, code-checked 20 Dec 2026): Portal
0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0, Pool Launch Portal
0x000042108465206185A077Edc3F3fd2b49060000, Token Locker
0x0000A8B6741441BB4Ba0DFE313a2bc7b2Cf10000.

Honest status: dry-run; no token deployed, no funds moved. Pool Launch is
beta — mainnet requires a Flap-audited, enabled Launcher Factory; that audit
is the stated gate. Privacy scope: amounts hidden until reveal, whitelist
unpublished, batch sniper edge eliminated; committer wallets are
pseudonymous, post-launch trading is public.

Links: repo/app/X/video filled at submit time.
Deadline: 15 Jan 2027 23:59 UTC = 16 Jan 2027 06:59 WIB.
