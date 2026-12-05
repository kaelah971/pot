# Vessel — Technical Requirements

> Vessel is the product; `Pot` is the on-chain contract.

**Version** 1.0 · **Target** Celo mainnet 42220 · **Window** 20 Nov – 7 Dec 2026, 09:00 GMT

---

## 1. Scope

One team. One Vessel. One spend card. One refusal-and-approval. One payday recipient. Bills as a bonus flow. Revocation.

Anything not listed in §2 is out of scope and must be declined by name in the README ("not in this version").

---

## 2. Functional requirements

| ID | Requirement | Test |
|---|---|---|
| FR-1 | Owner creates a team; a Pot is deployed and its address stored | team appears with a contract address on Celoscan |
| FR-2 | Owner deposits the pot token; balance reflects onchain within 10s | balance in UI equals `token.balanceOf(pot)` |
| FR-3 | Owner sets a card: cap, period, member | `cards(member).cap == cap` onchain |
| FR-4 | Owner allowlists vendors per member | `allowed(member, vendor) == true` |
| FR-5 | Owner allowlists payees | `setPayee` event emitted |
| FR-6 | Agent spends inside the card without approval; receipt appears for both parties | `Spent` event; card remaining decreases |
| FR-7 | Agent spend over cap reverts `OverCap`; **no funds move** | tx reverts; balances unchanged |
| FR-8 | Agent spend to an unlisted vendor reverts `VendorNotAllowed` | tx reverts |
| FR-9 | After a revert, agent files `requestSpend`; owner receives a notification | `ApprovalRequested` event; Telegram message arrives < 5s |
| FR-10 | Owner approves; agent retries; payment executes exactly once | `Approved` then `Retried`; second `retry` reverts |
| FR-11 | Owner runs payday; each allowlisted payee receives the pot token | `Paid` per payee; totals match the summary |
| FR-12 | Owner revokes; the agent's next spend reverts | revoke tx; subsequent spend reverts `NotAuthorised` |
| FR-13 | External settlements (x402/AbaPay/Agent Vault) appear in the same activity feed as pot payments | `settlements` row joined into the feed |
| FR-14 | Every agent-sent transaction carries the ERC-8021 tag | tag visible on Celoscan calldata for a sample tx |
| FR-15 | Agent is registered on ERC-8004 and the ID is shown in the UI footer | agentId resolves on 8004scan |
| FR-16 | Bills: agent pays one real bill through AbaPay over x402 | delivery receipt returned; settlement row written |
| FR-17 | Agent Vault: agent signs in and completes a checkout without seeing credentials | sign-in and checkout recorded; no credential in the DB or logs |

---

## 3. Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-1 | Time to first dashboard paint | < 2s on 4G |
| NFR-2 | Approval notification latency | < 5s from revert to phone |
| NFR-3 | Any single demo step completes or fails visibly | < 30s, never a spinner without a state |
| NFR-4 | Contract held to reentrancy and access control | `nonReentrant` on transfers; `onlyAgent`/`onlyOwner` on all mutators |
| NFR-5 | No secret in the repo | `.env.example` only; keys in the host's env |
| NFR-6 | Contract verified on Celoscan | source + constructor args published |
| NFR-7 | Repo runs from clean clone | `make setup && make dev` documented in README |
| NFR-8 | Tests | ≥ 12 Foundry tests covering every revert path in FR-7/8/10/12 |

---

## 4. Contract specification

### 4.1 Access control

| Role | Address | Powers |
|---|---|---|
| `owner` | Ada | `setCard`, `setVendor`, `setPayee`, `approve`, `setAgent`, `revokeAgent` |
| `agent` | agent wallet (ERC-8004 registered) | `spend`, `requestSpend`, `retry`, `pay` |
| anyone | — | `deposit` |

The owner **cannot** withdraw directly. This is intentional: it means the demo cannot quietly bypass the policy, and it forces all outflows through the auditable paths. Document it.

### 4.2 Spend validation order

```
1. msg.sender == agent                        else NotAuthorised
2. card.active                                else CardInactive
3. block.timestamp >= periodStart + periodDays → roll period, reset spent
4. allowed[member][to]                        else VendorNotAllowed
5. spent[member] + amount <= cap              else OverCap
6. transfer; spent[member] += amount; emit Spent
```

Check order matters: FR-7 and FR-8 must be distinguishable in the revert reason so the agent can decide whether to escalate.

### 4.3 Request lifecycle

```
none → (requestSpend) → pending → (approve) → approved → (retry) → executed
                                    ↘ cancel (owner) — optional
```

`retry` reverts if `!approved` or `executed`. `approve` reverts if already executed. Amount is snapshotted at request time; if the price moved, the agent must file a new request rather than silently changing the amount.

### 4.4 Payday

`pay(payee, amount, memo)` requires `payees[payee]`. A run-level cap (`runCap`) limits the total per call to bound a compromised agent. Each `pay` emits `Paid(runId, payee, amount)`.

### 4.5 Events

```solidity
event Spent(address indexed member, address indexed to, uint256 amount, bytes32 memo);
event ApprovalRequested(bytes32 indexed id, address indexed member, address to, uint256 amount);
event Approved(bytes32 indexed id, address indexed by);
event Retried(bytes32 indexed id);
event Paid(uint256 indexed runId, address indexed payee, uint256 amount);
event CardSet(address indexed member, uint128 cap, uint32 periodDays);
event AgentChanged(address indexed agent, bool active);
```

Every UI number must be derivable from events alone. If the DB is wiped, a reindex must reproduce the activity feed.

---

## 5. API specification

Server routes in `apps/web`, all JSON, all authenticated by a signed nonce from the owner's wallet.

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/api/teams` | `{name, token}` | `{teamId, potAddress, deployTx}` |
| `POST` | `/api/teams/:id/fund` | `{amount, fromToken}` | `{txHash, potBalance}` |
| `POST` | `/api/teams/:id/cards` | `{member, cap, periodDays, vendors[]}` | `{txHashes[]}` |
| `POST` | `/api/teams/:id/payees` | `{label, address, currency}` | `{txHash}` |
| `POST` | `/api/agent/spend` | `{teamId, member, to, amount, memo}` | `{status: spent\|refused, txHash, reason?, requestId?}` |
| `POST` | `/api/requests/:id/approve` | `{signature}` | `{txHash}` |
| `POST` | `/api/requests/:id/retry` | `{}` | `{txHash}` |
| `POST` | `/api/teams/:id/payday` | `{}` | `{runId, payments[]}` |
| `POST` | `/api/teams/:id/revoke` | `{}` | `{txHash}` |
| `GET` | `/api/teams/:id/activity` | `?cursor` | `{items[], nextCursor}` |

`POST /api/agent/spend` is the only route an agent may call without an owner signature. It must accept the agent's own signed request, and must refuse any caller that cannot present a Self Agent ID (see §6.3).

---

## 6. Integrations

### 6.1 Attribution tag (ERC-8021)

- Package `@celo/attribution-tags`.
- One `sendTagged()` helper; no direct `writeContract` calls anywhere else.
- Textile: append to `transactions.swap.data` before signing; if an API key is used, set `includeAttribution: false`.
- x402 cannot carry the tag → register the seller's **PayTo** at enrollment.
- **Acceptance:** one mainnet tx whose calldata ends with the tag, shown on Celoscan.

### 6.2 Agent identity (ERC-8004)

- Register from the agent's wallet; store `agentId`.
- Show it in the UI footer and the README with a link to `8004scan.io/agents/celo/<id>`.
- **Acceptance:** the ID resolves and the owner field matches the agent wallet.

### 6.3 Self Agent ID

Two uses, and both must be stated in the README in Self's own language — "a service where Self Agent ID decides which agents get served, paid or limited":

1. **Agent gating.** `/api/agent/spend` returns `401 self_agent_required` to any agent that cannot present a Self-verified identity. A verified agent gets a price and a limit.
2. **Approval authority.** Ada's approval is tied to her Self nullifier, so the record names a unique human, not a key.

- **Acceptance:** an unverified agent is refused with 401; a verified one is served; the approval record shows a nullifier-derived identity.

### 6.4 Textile FX

- RFQ v2: request a quote, receive `transactions.swap.data`, append the tag, sign, send.
- Corridors used: `USD₮ → cNGN` at funding. This is the tagged conversion that the Corridors track requires.
- Leave `includeAttribution` off when using an API key.
- **Acceptance:** at least one tagged swap on mainnet; the cNGN lands in the Pot.

### 6.5 x402 + AbaPay

- Facilitator `https://api.x402.celo.org`, key in `X402_API_KEY`.
- Buyer side: `@x402/fetch` with `@x402/evm`; the agent signs the payment.
- AbaPay: `POST /api/pay/x402` with the bill payload.
- **Acceptance:** one real bill delivered, one settlement row, one screenshot of the delivery receipt.

### 6.6 Altana

- Passkey wallet owned by Ada; grant the agent a session key with:
  - spend cap (per day),
  - allowlist: `Pot`, the token, the x402 payee,
  - expiry: 7 days.
- Revoke must be one transaction, demonstrated on camera.
- **Fallback:** `AgentSession.sol`, same three knobs, same adapter interface.

### 6.7 Agent Vault

- Sign-in and checkout. A card purchase is optional and must be low value.
- The agent never receives the card number or password; the vault injects tokens the agent cannot read.
- Evidence to capture: the sign-in, the checkout confirmation, and the absence of any credential in logs or the database.
- If the vendor site throws MFA or a CAPTCHA, submit the adapter anyway with the sign-in evidence and disclose the exact blocker in the README. Do not claim a checkout that did not happen.

### 6.8 Payment pipeline

One interface, three adapters. Every outbound payment passes through it, so policy is never bypassed by adding a new payment type.

```ts
interface PaymentAdapter {
  id: "pot" | "x402" | "checkout";
  quote(req: PayRequest): Promise<Quote>;
  execute(req: PayRequest, quote: Quote): Promise<Result>;
}

type PayRequest = {
  teamId: string; member: string; to: string; label: string;
  amount: bigint; asset: "cNGN" | "USD₮";
  purpose: "spend" | "bill" | "checkout" | "payday";
  memo: string; approvalId?: string;
};
```

- `policy.check()` runs **before** every adapter call. No adapter may be invoked directly.
- An adapter returns `{ txHash | ref, receiptUrl?, raw }` and the pipeline writes one `payments` row plus, where relevant, one `settlements` row.
- Adding a fourth payment type means writing one adapter, not touching the pipeline.

**Test:** a unit test that stubs each adapter and asserts `policy.check` is called exactly once per payment, and that a refused check never reaches `execute`.

---

## 7. Security

| Threat | Control | Residual |
|---|---|---|
| Leaked agent key | card cap, vendor allowlist, period reset, one-tx revoke, run cap | loss bounded to one period's cap |
| Owner key compromise | no direct withdraw; all outflows constrained | attacker must still respect cards |
| Reentrancy on token transfer | `nonReentrant`; state updated before transfer | none known |
| Approval replay | `executed` flag; `retry` reverts twice | none |
| Amount tampering between request and retry | amount snapshotted at request | price movement → new request |
| Malicious vendor address | allowlist is per member and set by owner | owner error |
| Front-running a spend | no slippage surface on fixed-amount transfers | none |
| Tag missing on some path | single `sendTagged()` helper; CI grep for `writeContract` | human error on new code |

Not defended, and disclosed in the README: the agent decides **what** to buy; the chain only bounds **how much** and **to whom**.

---

## 8. Acceptance criteria per track

### Altana
- [ ] Session key granted by Ada's passkey wallet, on camera
- [ ] Cap, contract allowlist, expiry all visible in the grant
- [ ] A spend that exceeds the cap is refused onchain
- [ ] Revoke in one transaction; the next attempt fails on camera

### Stablecoin Corridors (Textile FX)
- [ ] Tagged Textile swap on mainnet, used in the funding flow
- [ ] cNGN reaches a recipient who is **not** on the team
- [ ] ERC-8004 registered
- [ ] No arbitrage, no self-trading, no maker activity

### Self Agent ID
- [ ] Unverified agent → `401 self_agent_required`
- [ ] Verified agent → served, with an identity-derived limit
- [ ] Approval record tied to a unique nullifier
- [ ] x402 payments in the flow

### Agent Vault
- [ ] Sign-in on a real website
- [ ] Checkout completed, credentials never exposed — or the exact blocker disclosed
- [ ] Evidence that no credential reached the DB, logs, or the agent's context

---

## 9. Test plan

**Foundry (≥ 12)**

1. `deposit` increases balance and emits
2. `spend` inside cap succeeds, updates `spent`
3. `spend` over cap reverts `OverCap`
4. `spend` to unlisted vendor reverts `VendorNotAllowed`
5. `spend` on inactive card reverts
6. `spend` from non-agent reverts
7. period roll resets `spent`
8. `retry` before approval reverts
9. `retry` twice reverts
10. `approve` after execution reverts
11. `pay` to unlisted payee reverts
12. `revokeAgent` blocks the next spend
13. reentrant token cannot double-spend

**Integration (manual, recorded)**

- One full allowed spend, one full refused→approved→retried, one payday, one revoke.
- One real bill via AbaPay.
- One Agent Vault sign-in, plus a checkout if the site allows it.
- One tagged swap visible on Celoscan.
- Adapter unit test: `policy.check` runs exactly once and a refusal never reaches `execute`.

**Video** is the primary artefact. The live demo is a bonus.

---

## 10. Risks

| Risk | Likelihood | Impact | Response |
|---|---|---|---|
| Altana setup cost (~17 CELO for wallet + session registration) or learning curve | high | blocks track 1 | budget CELO on day 0; `AgentSession.sol` fallback |
| Agent Vault blocked by MFA/CAPTCHA | high | track 4 unproven | ship the adapter with sign-in evidence; disclose the blocker precisely, do not claim the checkout |
| AbaPay endpoint differs from docs | medium | loses bills | test in the first hour; bills are a bonus |
| Textile RFQ friction | medium | loses track 2 | test one swap on day 1; that single swap is the requirement |
| Running out of time before the refusal flow | medium | weak demo | refusal is day 3; cut bills and Agent Vault first |
| Deadline is Monday 09:00 GMT | certain | disqualification | freeze code Sunday 18:00; submit Sunday night |
