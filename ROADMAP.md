# Pot — Roadmap

The full product, not the hackathon slice. Nothing here is cut; it is ordered.

---

## Phase 0 — The hackathon build (now → Mon 7 Dec, 09:00 GMT)

**Everything ships. All four tracks.**

| Flow | Rail | Track |
|---|---|---|
| Agent spends inside a card | Pot (cNGN) | Altana, Self |
| Agent is refused, owner approves, agent retries | Pot + Self | Altana, Self |
| Agent pays a real bill — airtime, data, electricity, bank transfer | x402 → AbaPay | Self, Corridors |
| Agent renews a subscription on a real website | Agent Vault | Agent Vault |
| Payday, one contractor paid in local currency | Pot + Textile | Corridors |
| Owner revokes; agent's next attempt dies | Altana | Altana |

**Deliverables:** contract on mainnet · web app · agent service · 90-second video · README with a section per track · submission before Monday 09:00.

---

## Phase 1 — First real teams (weeks 1–5)

**Goal:** five small businesses, one real payday each, one real month of card spending.

| Work | Why it's next |
|---|---|
| Onboarding without hand-holding — link, wallet, card, under 10 minutes | today it assumes you sit with them |
| Contract review and permission hardening | real money, real liability |
| Receipt export — PDF and CSV | first thing every accountant asks for |
| Recurring card periods and automatic renewal reminders | "the domain expired" is the wedge; make it fire without being asked |
| Real reconciliation: payment ↔ receipt ↔ person | the reason people leave spreadsheets |
| A support channel with a human in it | at five teams, one Telegram group is enough |

**Metrics:** 5 teams · ≥3 payday runs each · ≥2 teams still active in week 5 · zero lost funds

**Funding:** apply to **Prezenti Frontier** (up to $15,000, AI/agent infrastructure, closes 29 Dec). Your hackathon record counts. Do it in the same week as submission — the deadline is three weeks out.

---

## Phase 2 — Make it a product (months 2–3)

**Goal:** a team runs without you in the room.

### Money in

- Multi-team and multi-department workspaces
- Top-ups in USD₮, USDC, cNGN, IDR, and wFIAT — converted on funding
- Scheduled funding: the pot tops itself up on a date
- Balance alerts before a payday would fail

### Money out

- **Virtual cards** via an issuer partner — closes subscriptions without Agent Vault
- Recurring payment schedules (rent, retainers, subscriptions)
- Batch payday: CSV upload, one run, individual receipts
- Approval chains: over ₦100k needs two approvers; per-vendor limits; a monthly cap per department
- Refunds and reversals, with the same authorisation trail as the original payment

### Seeing it

- Reconciliation view — every payment matched to a receipt and a person
- Export to accounting (CSV, then QuickBooks/Xero)
- Audit page, shareable without a login
- Monthly summary email per owner

### Running it

- Self-serve billing
- Role-based access: owner, approver, spender, viewer, accountant
- API keys so a customer's own agent can spend from a pot

**Metrics:** 25 teams · 40% MoM retention · first revenue · <5% of payments needing manual help

---

## Phase 3 — Distribution (months 3–6)

The product is sold by whoever already touches a small business's money.

| Channel | Why it fits |
|---|---|
| **Accountants and bookkeepers** | they already chase receipts; a revenue share turns them into a sales force |
| **Cooperatives and business associations** | one introduction, twenty members |
| **MiniPay-style rails** | the contractor's side should need no app — Celo's distribution advantage |
| **`buy` skills registry** | list Pot as a skill so other agents can pay into a team's pot |
| **Agent marketplaces** | an agent that invoices a Pot directly is a new customer type |

**Metrics:** 100 teams · ≥30% of new teams from referral · net revenue retention >100%

---

## Phase 4 — Regulated and capital-intensive bets (months 6–12)

Only after the boring version works.

| Bet | What it needs |
|---|---|
| **Cross-border contractor payouts at scale** | more corridors, better FX pricing, a licensed partner for the off-ramp |
| **Credit against the card** — spend now, settle at month end | underwriting from payment history; a partner balance sheet |
| **Yield on idle pot balances** | a regulated venue. Do not build this yourself |
| **Cards in the contractor's hand** | issuer partnership |
| **Tax and statutory deductions** — PAYE, pension, withholding | local tax counsel; a per-country rules engine |
| **Payslips and employment records** | follows tax, not before it |

---

## Phase 5 — The platform (year 2)

Pot stops being an app and becomes infrastructure.

- **Payouts-as-an-API** for other software: any product can send a compliant, capped, auditable team payout.
- **Agent credit scoring** built from settled payment history — the thing every other agent project needs and none has.
- **A pot that other agents can bill directly**, with policy enforcement and a receipt either side can verify.
- **Multi-country**: one company, teams in three countries, each paid in local currency from one pot.

---

## Feature backlog — everything, in one place

Deferred from the hackathon build, kept here so nothing is lost.

**Money movement:** refunds · reversals · disputes · partial payments · instalments · scheduled runs · batch CSV · multi-currency pots · swap-at-payout · yield · credit lines · virtual cards · card issuance · bank linking · direct debits

**Control:** approval chains · per-vendor caps · department budgets · spend categories · receipt-required policies · anomaly alerts · device binding · time-of-day rules

**People:** roles and permissions · payslips · tax and pension · leave and accruals · contractor onboarding · KYC and KYB · employment records

**Visibility:** reconciliation · accounting export · audit link · monthly summaries · per-department P&L · FX gain/loss reporting

**Platform:** public API · webhooks · `buy` skill · MCP server · other agents paying in · white-label

---

## Business model

| Line | Price | Notes |
|---|---|---|
| Payday run | 0.5% of the run, capped | clearest value, easiest to explain |
| Active card | flat monthly fee | scales with headcount |
| Virtual cards | interchange share | only once an issuer partner exists |
| FX spread | later | don't lead with it; it makes you look like a remittance company |

Brex and Ramp live on interchange. Without issuance you can't, so charge the run and the seat, then revisit.

---

## Kill criteria

Written down now so they can't be rationalised later:

1. **After 10 onboarded teams, fewer than 3 run a second payday.** The pain isn't recurring; this is a demo, not a product.
2. **Every team asks for a bank account and a card and refuses stablecoins.** The wedge is wrong for this market — the answer is a partner, not more features.
3. **The only spending is subscriptions.** Then it's an expense tool competing with free, and payday has to carry the company or it doesn't exist.
4. **More than 20% of runs need manual repair.** The automation isn't real yet; stop selling and fix it.

---

## Calendar

| When | What |
|---|---|
| Sun 6 Dec | submit — all four tracks |
| Mon 7 Dec | pilot one-pager; message 10 businesses |
| By 29 Dec | Prezenti Frontier application |
| Jan | 5 pilot teams, first real payday |
| Feb | decide Phase 2 on retention, not enthusiasm |
| Mar | first paying team |
| Jun | 100 teams, decide whether to raise or stay default-alive |
