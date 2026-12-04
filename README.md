# Pot

**An agent that runs a small company's money.**

It holds the team's money, buys what the team needs inside rules the owner set, asks permission when it's outside those rules, and runs payday.

Built for **Agents Open for Business** (Celo, 20 Nov – 7 Dec 2026).

---

## Read in this order

| File | What's in it |
|---|---|
| [PRODUCT.md](PRODUCT.md) | The problem, the people, the flows, the demo, what's in and out of scope |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, contracts, data model, sequence flows, failure modes |
| [TRD.md](TRD.md) | Functional + non-functional requirements, contract spec, API spec, acceptance criteria |
| [BUILD_PLAN.md](BUILD_PLAN.md) | Day 0 gates, day-by-day hours, checkpoints, cut lines |
| [ROADMAP.md](ROADMAP.md) | What happens after the hackathon |

---

## The one-liner

> A card is for buying things. Payday is for paying people. Same pot, same agent, same record.

---

## Tracks entered

| Track | Prize | How we qualify |
|---|---|---|
| **Altana Smart Agentic Wallets** | $750 + 25k XP / $250 + 10k XP | the agent's spending authority is an Altana session key: cap, contract allowlist, expiry, revoked in one tx |
| **Stablecoin Corridors** (Textile FX) | $1,000 / $600 / $400 | tagged Textile conversion in the funding flow; cNGN reaches a recipient outside the team |
| **Self Agent ID** | $700 / $300 | the pot refuses any agent without a verified unique human behind it, and identity sets the limit |
| **Agent Vault** | $700 / $300 | the agent signs in and checks out on a real website; it never sees the card or password |

A project may enter all four and win up to two, one placement per track. **We enter all four.**

---

## The irreversible stuff

Do these before the agent sends a single transaction:

1. **Enroll** on Loops House — the ERC-8021 attribution tag is issued at enrollment.
2. **Wire the tag** into the wallet client, before the first transaction. Untagged transactions are never counted and cannot be backfilled.
3. **Register the agent on ERC-8004** from the agent's wallet.
4. **Public GitHub repo** that still resolves at judging.

Everything else can be fixed later. Those four cannot.

---

## Status

**Step 1 complete — Pot is live on Celo mainnet.**

| Item | Value |
|---|---|
| Pot | [`0x584D999a1a635C46318a00C07bE03b09FC41c013`](https://celoscan.io/address/0x584D999a1a635C46318a00C07bE03b09FC41c013) |
| Owner / agent | `0x9EBDEB2b8A0D1cD3aBFcA49D78FFA281DE02Aaf6` (same wallet for this deploy) |
| Token | cNGN `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`, 6 decimals |
| Deploy tx | [`0xe74d9fcdd32244c39f0405aa3b6566c2d46f49b06a2a12bee1c34f27287eeb6a`](https://celoscan.io/tx/0xe74d9fcdd32244c39f0405aa3b6566c2d46f49b06a2a12bee1c34f27287eeb6a) |
| Verification | Sourcify exact match; Celoscan verification pending an API key |
| Tests | 17/17 Foundry tests pass (`forge test`) |
| Tag / identity | `celo_ea3016c702c6` · ERC-8004 agent `10254` |

The deployed address and evidence are also in [`deployments/celo-mainnet.json`](deployments/celo-mainnet.json).

**Time check:** submissions close Mon 7 Dec 09:00 GMT. Next: Step 2, the tagged USD₮ → cNGN corridor and payday.
