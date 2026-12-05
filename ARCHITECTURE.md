# Vessel — Architecture

> Vessel is the product; `Pot` is the on-chain contract.

## 1. Shape

Three payment paths, one ledger.

- **The Pot** holds the team's money and enforces per-member cards. Everything that leaves it is a `cNGN` transfer to a vendor or a payee.
- **The agent's smart wallet** is the operator account. It is capped separately by an Altana session key, and it pays for things the Pot cannot: website checkouts (Agent Vault) and per-request services (x402 → AbaPay bills).
- **The ledger** is the union of Pot events and settlement records from the agent wallet, reconciled into one activity feed.

```
                        ┌───────────────────────────┐
   Ada ──deposit USD₮──►│  Funding (agent)          │
   (passkey/wallet)     │  Textile RFQ: USD₮→cNGN   │
                        └─────────────┬─────────────┘
                                      │ cNGN
                                      ▼
                        ┌───────────────────────────┐
                        │  POT (cNGN)               │
                        │  cards · payees · requests│
                        └───┬───────────────┬───────┘
                     onlyAgent              onlyAgent
                            ▼               ▼
                   spend(member,vendor)  pay(payee)
                            │               │
                  ┌─────────┴────────┐      ▼
                  ▼                  ▼   contractor
              allowed            refused  (cNGN)
           (cNGN to vendor)   (event + request
                               → Ada approves
                               → retry)

   Agent smart wallet (Altana session key granted by Ada)
     ├─ x402 → AbaPay → airtime / data / electricity / bank transfer
     ├─ Agent Vault → subscription renewal on a real website
     └─ ERC-8004 identity  ·  ERC-8021 tag on every transaction
```

---

## 2. Components

| Component | Stack | Responsibility |
|---|---|---|
| `apps/web` | Next.js (App Router), Tailwind, viem/wagmi | 5 screens, wallet connect, server routes, activity feed |
| `contracts` | Solidity 0.8.24, Foundry | `Pot.sol`, optional `AgentSession.sol` fallback |
| `services/agent` | Node 22, TypeScript, viem | task runner, spend decisions, x402 client, Textile client, receipt writer |
| `services/notifier` | Telegram Bot API | approval request → Ada's phone |
| `db` | SQLite (better-sqlite3) | offchain state, settlements, UI reads |
| `shared` | TypeScript | types, ABIs, token addresses, tag helper |

No queue, no workers, no auth beyond a signed nonce. One process for the agent loop.

---

## 3. Contracts

### 3.1 `Pot.sol` — one instance per team

```solidity
struct Card {
    uint128 cap;          // per period, in token units (18 decimals)
    uint64  periodStart;
    uint32  periodDays;
    bool    active;
}

struct Request {
    address member;
    address to;
    uint128 amount;
    bytes32 memo;
    uint64  createdAt;
    bool    approved;
    bool    executed;
}
```

**State:** `owner`, `agent`, `token` (immutable), `cards[member]`, `allowed[member][vendor]`, `payees[address]`, `requests[id]`, `nonce`.

**Functions**

| Fn | Who | Behaviour |
|---|---|---|
| `deposit(uint256)` | anyone | `transferFrom` into the pot |
| `setCard(member, cap, periodDays)` | owner | creates/updates a card, resets the period |
| `setVendor(member, vendor, bool)` | owner | allowlist entry for that member's card |
| `setPayee(payee, bool)` | owner | payday recipient allowlist |
| `spend(member, to, amount, memo)` | agent | reverts `VendorNotAllowed` / `OverCap` / `CardInactive`; else transfers and emits `Spent` |
| `requestSpend(member, to, amount, memo)` | agent | stores a `Request`, emits `ApprovalRequested`. Used after a revert |
| `approve(id)` | owner | marks approved, emits `Approved(by owner)` |
| `retry(id)` | agent | executes an approved request once, consumes it |
| `pay(payee, amount, memo)` | agent | transfer to an allowlisted payee inside the run cap |
| `setAgent(address)` / `revokeAgent()` | owner | rotate or kill the executor |

**Invariants**

1. Only `agent` may move funds. The owner cannot withdraw except through `pay` to an allowlisted payee, or `setAgent` + a spend — deliberately awkward.
2. A card's spend in the current period never exceeds `cap`.
3. A request can be executed at most once.
4. `retry` cannot execute a request that was never approved.
5. No reentrancy: `nonReentrant` on every transfer path.

**Events** — `Spent`, `ApprovalRequested`, `Approved`, `Retried`, `Paid`, `CardSet`, `AgentChanged`. Every event is enough to rebuild the activity feed.

### 3.2 `AgentSession.sol` — fallback only

Used **only if Altana cannot be used** (cost, availability, or time). A minimal smart account with:

```solidity
grantSession(address key, uint128 cap, address[] allowlist, uint64 expiry)
revokeSession(address key)
execute(bytes call, address target, uint256 value)
```

Same three knobs as an Altana session: cap, allowlist, expiry. Interface parity means the product code doesn't change — only the account adapter does.

---

## 4. Policy layering

Two fences, deliberately:

| Layer | Enforces | Why |
|---|---|---|
| **Pot** | per-member cap, vendor allowlist, payee allowlist, one-shot approvals | team-level rules; what Ada actually configures in the UI |
| **Altana session key** | the agent's own ceiling, its contract allowlist, expiry, revocation | operator-level; bounds the blast radius of a leaked agent key |

This mirrors real corporate cards: a card has a limit, and the account has controls. Neither is redundant.

`services/agent` talks to both through one `PolicyAdapter` interface so the Altana dependency can be swapped without touching product code.

### 4.1 Payment adapters

Every outbound payment — spend, approved spend, payday, bill, checkout — goes through one pipeline. Only the last mile differs.

```
task → policy.check(member, vendor, amount, asset)
         ├─ allow   → adapter.execute()
         └─ refuse  → requestSpend → owner approves → adapter.execute(approvalId)
     → receipt → ledger
```

```ts
interface PaymentAdapter {
  id: "pot" | "x402" | "checkout";
  quote(req: PayRequest): Promise<Quote>;
  execute(req: PayRequest, quote: Quote): Promise<Result>; // txHash, ref, receipt
}
```

| Adapter | Rail | Enforced by | Covers |
|---|---|---|---|
| `pot` | cNGN transfer from the Pot | Pot contract, onchain | spend, approved spend, payday |
| `x402` | HTTP 402 → facilitator → AbaPay | card check offchain + Altana cap onchain | airtime, data, electricity, bank transfer, per-request services |
| `checkout` | Agent Vault session | card check offchain + Altana cap onchain | subscription renewals on real websites |

Why this matters: the product is one pipeline with three interchangeable last miles. A new spending category is a new adapter, not a new product. It is also why all four tracks stay reachable inside the build window.

---

## 5. Data model (SQLite)

```sql
teams(id, pot_address, token, owner_address, name, created_at)
members(id, team_id, address, name, role)              -- owner | spender | payee
cards(id, member_id, cap, period_days, period_start, active)
vendors(id, member_id, address, label, allowed)
payments(id, team_id, member_id, kind, to_addr, amount, token, memo,
         status, tx_hash, created_at)                  -- kind: spend | pay | external
requests(id, team_id, member_id, to_addr, amount, memo, reason,
         status, approved_by, tx_hash, created_at)
payees(id, team_id, label, address, currency)
runs(id, team_id, total, count, status, created_at)
settlements(id, team_id, source, ref, amount, tx_hash, status, created_at)
```

`source` ∈ `agent_vault | x402 | abapay`. Settlements are what make the external rail visible in the same ledger as the Pot.

---

## 6. Flows

### 6.1 Allowed spend

```
Sam → agent: "renew the domain"
agent → Pot.spend(sam, registrar, 12000, memo)
Pot: card active? vendor allowed? cap remaining?
Pot → registrar: 12 000 cNGN
Pot emits Spent(sam, registrar, 12000, agent)
agent → db: payments row + receipt
agent → notifier: receipt to Sam and Ada
```

### 6.2 Refused → approved → retried

```
agent → Pot.spend(sam, designTool, 55000, memo)
Pot revert OverCap
agent → Pot.requestSpend(sam, designTool, 55000, memo)
Pot emits ApprovalRequested(id)
agent → notifier: Ada's Telegram
Ada → web: approve(id)   (Self-verified)
Pot emits Approved(id, ada)
agent → Pot.retry(id)
Pot: approved? unexecuted? → transfer → emits Retried(id)
```

The revert is deliberate: it is the evidence that the chain, not the agent, refused.

### 6.3 Payday

```
Ada → web: run payday
agent → for each payee: quote = Textile.rfq(tokenIn, tokenOut, amount)
agent → Pot.pay(payee, amountInPotCurrency, memo)
Pot → payee: transfer
agent → db: run + payments
```

One token per pot means no conversion at payout time. Conversion happens **at funding**: Ada deposits USD₮, the agent swaps USD₮→cNGN on Textile with the tag appended, and deposits cNGN into the Pot. That keeps the corridor conversion in the real flow and keeps payday a verifiable direct transfer.

### 6.4 Revoke

```
Ada → web: revoke
Altana: revokeSession(agentKey)
agent → next spend reverts NotAuthorised
```

Show it on camera. It is the clearest proof that the fence is real.

### 6.5 A bill (x402 → AbaPay)

```
agent → policy.check(sam, abapay, 1500, cNGN)        → allow
agent → POST /api/pay/x402  (bill payload)
        402 Payment Required → sign → retry with X-PAYMENT
facilitator settles on Celo → AbaPay vends the bill
agent → db: settlements(source=x402, ref, txHash) + payment row
agent → notifier: receipt with the delivery reference
```

The bill is a real-world outcome, not a transfer. That is the point: the agent paid for something it does not own.

### 6.6 A checkout (Agent Vault)

```
agent → policy.check(sam, designTool, 4800, USD₮)    → allow
agent → Agent Vault: sign in, open the renewal page
Vault fills credentials with tokens the agent cannot read
agent → confirm checkout; vendor charges; confirmation captured
agent → db: settlements(source=agent_vault, ref, receipt)
```

The agent never holds the card. The vault is the only component that does, and it never exposes it.

---

## 7. External services

| Service | Endpoint / package | Auth | Used for | If it fails |
|---|---|---|---|---|
| Textile FX | RFQ API v2, LimitOrderReactor `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` | wallet signature; API key optional | USD₮→cNGN at funding | fund directly in cNGN; keep the swap for one demo payment |
| Altana | `docs.altana.network`, SDK | passkey + grant tx | agent session key | swap in `AgentSession.sol` |
| Self Agent ID | `docs.self.xyz` | passport/zk proof | approval authority, agent gating | single-owner approval, documented as degraded |
| Celo x402 facilitator | `https://api.x402.celo.org` | `X402_API_KEY` | paying AbaPay | cut bills from the demo |
| AbaPay | `agents.abapays.com`, `POST /api/pay/x402` | none (x402) | airtime, data, electricity, bank transfer | cut bills; keep subscriptions + payday |
| Agent Vault | `docs.agentvault.io` | per SDK | website sign-in + checkout | recorded receipt + README caveat; keep the adapter, disclose the state |
| ERC-8004 | docs.celo.org 8004 guide | agent wallet | agent identity | blocks all tracks — do it first |
| Attribution tags | `@celo/attribution-tags` | — | ERC-8021 suffix on calldata | blocks all counting — do it first |

### Token addresses (Celo mainnet, 42220, 18 decimals — verify before use)

```
USD₮  0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e
cNGN  0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f
IDRX  0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22
wARS  0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D
wBRL  0xD76F5Faf6888e24D9F04Bf92a0c8B921FE4390e0
wMXN  0x337E7456B420bD3481e7FA61fA9850343d610d34
wCOP  0x8a1D45e102e886510e891d2Ec656a708991e2D76
```

**No KES corridor.** Textile covers cNGN, IDRX, wARS, wBRL, wMXN, wCOP. The contractor is paid in one of those, not shillings.

---

## 8. Attribution wiring

The tag goes in the code that **builds and sends** transactions, not in the contract.

```ts
// shared/tag.ts
import { toDataSuffix } from "@celo/attribution-tags";

export const TAG = process.env.ATTRIBUTION_TAG!; // issued at enrollment

export function withTag(calldata: `0x${string}`): `0x${string}` {
  return `${calldata}${toDataSuffix(TAG).slice(2)}` as `0x${string}`;
}
```

Every send path goes through one `sendTagged()` helper — Pot calls, token transfers, and Textile swaps. For Textile, append to `transactions.swap.data` before signing, and leave `includeAttribution` off if an API key is used so there is only one suffix.

x402 settlements cannot carry the tag. Register the seller's **PayTo** address at enrollment instead.

---

## 9. Deployment

| Piece | Where |
|---|---|
| Web | Vercel |
| Agent service | Fly.io or Render, one machine, always-on loop |
| Contracts | Celo mainnet 42220, verified on Celoscan |
| DB | SQLite on the agent's volume |
| Notifications | Telegram bot |

Keep the agent and the web app in one repo, one deploy command each.

---

## 10. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| Agent key leaked | spends inside card until cap | cap, allowlist, period reset, one-tx revoke |
| Ada approves a request twice | double spend | request marked executed; `retry` reverts |
| FX moves between quote and swap | payday short | quote immediately before swap, enforce `minOut`, top up or fail loudly |
| AbaPay down | bills fail | bills are a bonus flow; demo still has spend + refusal + payday |
| Textile swap fails | pot underfunded | fall back to depositing cNGN directly; keep one recorded swap for the track |
| Altana unavailable or too costly | no capped agent wallet | `AgentSession.sol` fallback, same interface |
| Faucet empty | no gas | claim early on day 0; buy a few CELO if needed |
| Agent Vault blocked by MFA/CAPTCHA | no website checkout | ship the adapter with sign-in evidence; disclose the exact blocker in the README |
| Chain congestion | slow demo | pre-run and record the video; live demo is a bonus |

---

## 11. Decisions

| # | Decision | Why |
|---|---|---|
| 1 | One token per pot (cNGN) | payday becomes a direct verifiable transfer; avoids two-leg trust on the final payout |
| 2 | Convert at funding, not at payout | keeps FX in the flow without making the payout contingent on a live quote |
| 3 | Revert on over-cap, then a separate `requestSpend` | the revert is the proof; a silent "pending" state hides the enforcement |
| 4 | Two policy layers (Pot + Altana) | team rules and operator ceiling are different jobs; also maps directly to the Altana track |
| 5 | `AgentSession.sol` behind the same interface | never let a sponsor's SDK decide whether the demo runs |
| 6 | Telegram for approval, not email | the phone buzzing on camera is the demo |
| 7 | SQLite, not Postgres | one machine, zero ops, no connection limits mid-demo |
