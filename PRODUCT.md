# Vessel — Product

## One line

An agent that runs a small company's money. It buys what the team needs inside rules the owner set, asks permission when it's outside those rules, and runs payday.

---

## The problem

A 3–5 person business in Lagos pays for things constantly: a domain that expires, hosting, a design tool, data, electricity, a restock, a freelancer.

Today that looks like:

- The founder's personal debit card, passed around or screenshotted.
- Requests arriving on WhatsApp — "boss, we need to renew the tool".
- No record of who spent what, or who said yes.
- Subscriptions quietly lapsing because nobody owned the renewal. The site goes down on a Friday.
- Payday split across three apps, with the contractor in another country asking for proof.

Two separate failures, one root cause: **the company's money has no structure.** There is no separation between the owner's money and the team's money, no limit per person, and no record of authorisation.

The tools that fix this abroad — Brex, Ramp, TeamPot on Tempo — assume a US company, a dollar account, and a bank. None of them work for a business that holds naira, pays contractors in naira, and has no finance department.

---

## The idea

Give the team a Vessel, give each person a card, and let an **agent** do the buying.

- The card is a limit plus a list of who you're allowed to pay. It is enforced onchain, so the agent cannot break it even if it tries.
- Inside the card, the agent spends with no approval and no card number exposed.
- Outside the card, the chain refuses, nothing is spent, and the owner gets a request on her phone.
- On payday the same agent pays people, in the currency they actually use.

**A card is for buying things. Payday is for paying people.** Both are the same mechanism: a limit, a list of who may receive, and a receipt.

---

## Who it's for

| Person | Role | What they do in the app |
|---|---|---|
| **Ada** | Owner | Funds the Vessel, sets cards, approves exceptions, runs payday |
| **Sam** | Team member | Tells their agent what to buy. Never sees a card form |
| **Tunde** | Contractor | Gets paid on payday, in local currency, with a receipt |

Ada is the buyer of this product. Sam is why it works. Tunde is why it's not just an expense tool.

---

## The two halves

|  | Cards | Payday |
|---|---|---|
| Who receives | a vendor | a person |
| What limits it | monthly cap + vendor allowlist | run cap + recipient allowlist |
| When a human appears | over cap, or unlisted vendor | over run cap |
| Produced | receipt + who authorised it | receipt + who authorised it |

Same Vessel. Same agent. Same ledger.

---

## Flows

### 1. Setup (once, five minutes)

1. Ada creates the team and funds the Vessel.
2. She adds Sam and sets a card: ₦40,000/month, allowed vendors = domain registrar, design tool, bills.
3. She adds Tunde as a payee: amount, currency, payday.

### 2. A normal spend

4. Sam tells their agent: "the domain expires tomorrow, renew it."
5. The agent checks the card — vendor allowed, ₦12,000 under the ₦40,000 cap — and pays.
6. A receipt appears for Sam and Ada. No approval, no card number, no message to the owner.

### 3. A refused spend

7. The agent tries the design tool at ₦55,000. Over the cap.
8. The chain refuses the payment. Nothing leaves the Vessel.
9. Ada gets a request: who, what, how much, why it was refused.
10. She approves. The agent retries. It goes through.
11. The ledger shows that Ada authorised it — not the agent.

### 4. A bill

12. Sam's agent is told the studio's data bundle is out.
13. It buys the bundle through AbaPay over x402, inside Sam's card, in cNGN.
14. The bill is delivered, a receipt is filed, and the settlement sits in the same ledger as every other payment.

### 5. A real checkout

15. The design tool renews on the vendor's website, which has no API.
16. The agent signs in and completes the checkout through Agent Vault. It never sees the card number or the password — the vault fills the form with tokens the agent cannot read.
17. The renewal is recorded against Sam's card, with the vendor's confirmation attached.

### 6. Payday

18. Friday. Ada presses Run payday.
19. The agent pays each person from the Vessel, converting into their local currency where needed.
20. Everyone gets a receipt. Ada gets one summary line: three people, total, timestamp.

### 7. Revoke

21. Ada revokes the agent's spending authority in one transaction.
22. The agent's very next attempt is refused. The card still exists; the key is dead.

---

## Why it must be onchain

Not decoration. Three things are only true because the rules live onchain:

1. **The limit is real.** The agent's key literally cannot spend past the cap or outside the allowlist. A database flag is a promise; a session key is a fence.
2. **Revocation is instant and unilateral.** One transaction and the agent is harmless — no support ticket, no waiting for a vendor to disable a card.
3. **The record is shared and permanent.** When a spend is disputed, the answer isn't a screenshot in WhatsApp. It's an entry that names who authorised it.

---

## What's in scope — all of it

One team · spend cards · refusal and approval · bills over x402 · website checkout via Agent Vault · payday · revoke · external settlements in one ledger

## Later, not never

Card issuance · bank linking · investing · tax and payslips · recurring schedules · multiple teams · refunds · disputes · approval chains longer than one · credit · yield.

These are ordered in [ROADMAP.md](ROADMAP.md). Nothing here is dropped; it is sequenced after the hackathon.

---

## The 90-second demo

1. Ada sets Sam's card on screen. Cap, vendor list, granted.
2. Sam's agent renews the domain — it just works. Receipt appears. No approval.
3. Sam's agent tries the bigger purchase. **Refused.** Ada's phone buzzes. She approves. It goes through.
4. Sam's agent buys a data bundle through AbaPay. It lands.
5. The design tool renews on a real website through Agent Vault. The agent never sees the card.
6. Ada hits payday. Tunde's phone shows money arriving in his currency.
7. Ada revokes the agent. The agent's next attempt fails on screen.

Seven beats, one story: **the machine works until it shouldn't, then a human decides.**

---

## Competitive read

| Product | What it is | Why it isn't this |
|---|---|---|
| TeamPot (Tempo) | pay, team budgets, perks in one app | gives *people* cards on a different chain; no local currency, no agent as spender |
| Brex / Ramp | corporate cards, US | needs a US entity and a bank; dollar-only |
| Keel Payroll (this hackathon) | one-sentence payroll | payroll only, no spend control |
| RigBase (this hackathon) | contractor payroll with a spend cap | payroll only |
| Albashi (this hackathon) | pays only the payslip you signed | payroll only |
| Earmark (this hackathon) | group money locked to a destination | can't do discretionary team spending |
| TAB (this hackathon) | credit for agents against a session key | credit, not treasury |

**The gap:** everyone built either payroll or a cap. Nobody built the company's money with positions in it — an owner, a spender, an approval path, and a public record — where the spender is an agent.

---

## Business model (post-hackathon)

- **Per payday run:** 0.5% of the run, capped.
- **Per active card:** a flat monthly fee.
- **Float:** the Vessel holds local stablecoin; revenue from the spread is a later question, not the pitch.

Comparable pricing: Brex and Ramp make most of their money on interchange, which we can't access without card issuance. Charge the run and the seat instead.

---

## Why this wins

1. **It's a business, not a pipe.** The brief says "start with a task a real person or business needs done." A lapsed domain and a Friday payday are tasks.
2. **The agent is load-bearing.** Remove the agent and the product is a form. The agent is what makes a card useful to a team that has no finance department.
3. **Every rail does a job.** Altana is the card. Textile is payday. Self is the approval. AbaPay is the bills. None of them are decorative.
4. **It produces independent users.** The contractor is outside the team. The spender is a different person from the approver. Almost no other submission can say that.
