# Pot — Build Plan

**Now:** Fri 4 Dec, ~10:30 UTC · **Deadline:** Mon 7 Dec, 09:00 GMT
**Time left:** ~2 days 22 hours. Solo.

**Scope: everything. All four tracks, all five flows.** No features cut. The plan below is ordered so that whatever exists at freeze time is a coherent product, not a half-feature.

---

## The move that makes the scope fit

Don't build four features. Build **one payment pipeline** and three adapters.

```ts
interface PaymentAdapter {
  id: "pot" | "x402" | "checkout";
  quote(req: PayRequest): Promise<Quote>;
  execute(req: PayRequest, quote: Quote): Promise<Result>;
}

// same pipeline for every flow:
// task → policy.check → allow ? execute : request → approve → execute → receipt
```

| Adapter | Covers | Where the limit lives |
|---|---|---|
| `pot` | allowed spend, approved spend, payday | the Pot contract |
| `x402` | bills via AbaPay, per-request services | card check offchain + Altana cap onchain |
| `checkout` | Agent Vault subscription renewal | card check offchain + Altana cap onchain |

One activity feed, one request screen, one approval screen, one receipt type. **The marginal cost of the third adapter is about 90 minutes, not a day.** That's how all four tracks fit.

---

## Real arithmetic

| | Hours |
|---|---|
| Contract + tests + deploy | 9 |
| Agent service + 3 adapters | 8 |
| Web app (5 screens) | 9 |
| Approval + notifier + revoke | 2.5 |
| Spikes and integration debugging | 4 |
| Video, README, submission | 3 |
| **Total** | **~35.5** |

Available across Fri/Sat/Sun at ~12 waking hours a day: **~36**. It fits with almost nothing spare. That means: no polish, no refactors, no second attempt at a screen. Build it ugly, then record it.

---

## Friday — gates, spikes, contract (12h)

Spikes first. Every external dependency gets tested today, or it becomes a Sunday surprise.

| # | Task | Time | Done when |
|---|---|---|---|
| 0.1 | **Enroll** on Loops House → tag issued | 10m | entry exists |
| 0.2 | Public repo, `git init`, push | 15m | resolves |
| 0.3 | `sendTagged()` helper used by one throwaway tx | 30m | tag on Celoscan |
| 0.4 | **ERC-8004** registration from the agent wallet | 30m | agentId on 8004scan |
| 0.5 | Faucets — CELO `PM2M4C`, USD₮ `QXO4ND` | 10m | balances visible |
| 0.6 | **Spike: Textile** — USD₮→cNGN RFQ, tag appended, signed, sent | 1.5h | swap on Celoscan |
| 0.7 | **Spike: Altana** — passkey wallet, grant a session, revoke | 1.5h | grant + revoke on mainnet |
| 0.8 | **Spike: AbaPay** — `POST /api/pay/x402`, one real airtime bill | 45m | delivery receipt |
| 0.9 | **Spike: Agent Vault** — sign in to one site | 45m | sign-in succeeded |
| 0.10 | `Pot.sol`: state, `deposit`, `setCard`, `setVendor`, `setPayee` | 2h | deploys to mainnet |
| 0.11 | `spend` + `requestSpend` + `approve` + `retry` | 2h | compiles |
| 0.12 | Foundry tests: allowed, over-cap, unlisted, non-agent, retry-twice | 1.5h | green |

**Cost warning.** Altana wallet + session registration is roughly **17 CELO** (~8.45 each); the faucet gives 0.25 per claim. Buy CELO before 0.7.

**Gate, Fri 21:00 UTC:** 0.3, 0.4, 0.6 green. If Textile is red, the pot holds USD₮ and cNGN happens only at payout — Corridors still works, the architecture changes.

> **0.8 and 0.9 are HTTP calls.** If they fail, you know tonight, and the adapters become stubs that return a recorded receipt — the product still ships, the track still gets entered with a caveat in the README. Do not let them eat Saturday.

---

## Saturday — agent, adapters, UI (12h)

| # | Task | Time |
|---|---|---|
| 1.1 | Finish contract: `pay`, `revokeAgent`, `setAgent`, events | 1h |
| 1.2 | Full Foundry suite (13 tests) | 1h |
| 1.3 | Deploy + Celoscan verify | 30m |
| 2.1 | Agent service: signer, `sendTagged`, task loop, SQLite | 1.5h |
| 2.2 | `pot` adapter — spend, request, retry, pay | 2h |
| 2.3 | `x402` adapter — AbaPay bill, settlement row | 1.5h |
| 2.4 | `checkout` adapter — Agent Vault sign-in + checkout | 1.5h |
| 3.1 | Web shell: team home, balance, cards | 2h |
| 3.2 | Card setup screen → signed txs | 1h |
| 3.3 | Activity feed — all three adapters in one list | 1h |

**Gate, Sat 18:00 UTC:** an allowed spend executes on mainnet and lands in the feed. Nothing else matters until that's true.

---

## Sunday — the flows, the video, the ship (12h)

| # | Task | Time |
|---|---|---|
| 3.4 | Approval screen + Telegram notifier | 1.5h |
| 3.5 | Refused → approved → retried, end to end | 1h |
| 3.6 | Payday screen + run + summary | 2h |
| 3.7 | Revoke + visible failure afterwards | 30m |
| 3.8 | Bill flow wired into the feed | 45m |
| 3.9 | Checkout flow wired into the feed | 45m |
| 4.1 | **Record the 90-second video** | 1h |
| 4.2 | README: story first, then a section per track | 1h |
| 4.3 | Submit | 15m |
| 4.4 | Buffer | 2h |

**Freeze code 20:00 UTC Sunday.** After that: video, README, submission only.
**Submit 23:00 UTC Sunday.**

---

## Execution order

Not a cut list. The build order, so that at any moment the product is coherent.

1. Gates — tag, identity, repo, enrollment
2. Contract — the policy engine
3. `pot` adapter — the core loop
4. UI shell + activity feed
5. Refusal + approval — the demo's money shot
6. Payday — the second track
7. Revoke — the proof the fence is real
8. `x402` adapter — bills
9. `checkout` adapter — track 4
10. Video, README, submit

If you run out of time, you run out at step 9, and you still have a product that enters three tracks. That's a consequence of the order, not a decision you have to make at 2am.

---

## Definition of done

- [ ] Pot on Celo mainnet, verified, holding cNGN
- [ ] Card onchain: cap + vendor allowlist
- [ ] Allowed spend, tagged, receipt
- [ ] Refused spend → approval → retry, exactly once
- [ ] Payday to a recipient outside the team
- [ ] Revoke, with a visible failure afterwards
- [ ] Real bill delivered through AbaPay over x402
- [ ] Agent Vault sign-in and checkout
- [ ] Agent on ERC-8004
- [ ] ERC-8021 tag on every agent transaction
- [ ] Public repo, README leads with the product
- [ ] 90-second video
- [ ] **Four tracks entered**, submitted before Mon 09:00 GMT

---

## Submission checklist

- [ ] Public repo URL that resolves
- [ ] Demo URL, or the video as fallback
- [ ] Agent wallet + ERC-8004 ID
- [ ] Tag + a sample tagged tx hash
- [ ] **PayTo address** — required for x402 sellers
- [ ] Tracks: Altana, Corridors, Self, Agent Vault
- [ ] Named user: who, what job, where the money went
- [ ] One paragraph on where users and volume came from
- [ ] Screenshots: receipt, approval, payday, bill delivery

---

## The three things that actually kill solo entries

1. **Writing product code before the tag and the ERC-8004 ID exist.** Every earlier transaction is invisible, forever.
2. **Letting a spike run into Saturday.** All four spikes are on Friday because a dependency discovered on Sunday is a dead product.
3. **Treating Monday 09:00 as the deadline.** Sunday 23:00 is the deadline. Monday is for a broken link.
