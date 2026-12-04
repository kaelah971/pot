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

**Step 2 complete — the tagged corridor and payday are live on Celo mainnet.**

| Item | Value |
|---|---|
| Pot | [`0x584D999a1a635C46318a00C07bE03b09FC41c013`](https://celoscan.io/address/0x584D999a1a635C46318a00C07bE03b09FC41c013) |
| Owner / agent | `0x9EBDEB2b8A0D1cD3aBFcA49D78FFA281DE02Aaf6` (same wallet for this deploy) |
| Token | cNGN `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`, 6 decimals |
| Pot balance | **1,307.299671 cNGN** after payday |
| Deploy tx | [`0xe74d9fcdd32244c39f0405aa3b6566c2d46f49b06a2a12bee1c34f27287eeb6a`](https://celoscan.io/tx/0xe74d9fcdd32244c39f0405aa3b6566c2d46f49b06a2a12bee1c34f27287eeb6a) |
| Verification | Sourcify exact match; Celoscan verification pending an API key |
| Tests | 17/17 Foundry tests pass (`forge test`) |
| Tag / identity | `celo_ea3016c702c6` · ERC-8004 agent `10254` |

### Step 2 evidence

**Corridor — 1 USD₮ → 1,452.555189 cNGN via Textile**

- USD₮ approve: [`0xdf2a14fff20cc8b618f13f3f8ebf2154f2c70c94e39f67c04fe3bce6d713b160`](https://celoscan.io/tx/0xdf2a14fff20cc8b618f13f3f8ebf2154f2c70c94e39f67c04fe3bce6d713b160)
- Swap: [`0xbde9d782676ce0a68005f85f9001c0d8bca599d873c0b98c3ab0d1a25216739c`](https://celoscan.io/tx/0xbde9d782676ce0a68005f85f9001c0d8bca599d873c0b98c3ab0d1a25216739c)
- cNGN approve: [`0xf8e95cff081f56837de9c405ed557822e8dd3b33c7b4377c09267d95a15b0fc6`](https://celoscan.io/tx/0xf8e95cff081f56837de9c405ed557822e8dd3b33c7b4377c09267d95a15b0fc6)
- Pot deposit: [`0x16081e8088aa2afc449283e424bd5de1518f68035bb46fe33c97f296ad5d0db0`](https://celoscan.io/tx/0x16081e8088aa2afc449283e424bd5de1518f68035bb46fe33c97f296ad5d0db0)

**Payday — 145.255518 cNGN to a demo payee**

- Payday cap: 1,452.555189 cNGN / 30 days, tx [`0xfe36e672be062855da4671f1453f20498c46bdbcd89beb495ee80dfed6fc5272`](https://celoscan.io/tx/0xfe36e672be062855da4671f1453f20498c46bdbcd89beb495ee80dfed6fc5272)
- Payee allowlisted: [`0x594a1d7831e1bca3d6a82de8291ef4ebb9fd0cef0962cdd0e9eeee49a6509e8d`](https://celoscan.io/tx/0x594a1d7831e1bca3d6a82de8291ef4ebb9fd0cef0962cdd0e9eeee49a6509e8d)
- Pay: [`0x1bf3faa312b48c663b036fd21b098f340d24f7df33ce56928ea65c9c4da0456d`](https://celoscan.io/tx/0x1bf3faa312b48c663b036fd21b098f340d24f7df33ce56928ea65c9c4da0456d)
- Payee: `0x09455A618c25d8d14Bcc254Ab2d114f41F49328d`; received 145.255518 cNGN.

**Disclosure:** the payee is a fresh demo wallet, **not an independent contractor or an outside user**. This proves the onchain payment path; independent demand is not claimed.

All seven transactions above carry the ERC-8021 tag `celo_ea3016c702c6`. The deployed address and machine-readable evidence are in [`deployments/celo-mainnet.json`](deployments/celo-mainnet.json).

**Time check:** submissions close Mon 7 Dec 09:00 GMT. Next: Step 3, the agent loop and payment adapters, then the refusal/approval demo.
