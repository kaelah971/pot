# Build prompt — paste this into the build chat

You are picking up an existing project with three days left. Read this whole thing before writing code, then read the docs it points to.

---

## The project

**Vessel** — an agent that runs a small company's money. It holds the team's money, buys what the team needs inside rules the owner set, asks permission when it's outside those rules, and runs payday.

**Hackathon:** Agents Open for Business (Celo). **Deadline: Mon 7 Dec 2026, 09:00 GMT. Submit Sunday night.**

**Read first, in this order:**
1. `README.md`
2. `PRODUCT.md`
3. `ARCHITECTURE.md`
4. `TRD.md`
5. `BUILD_PLAN.md`

Those five files are the spec. Where this prompt and the docs disagree, the docs are right — except for the verified facts in §"Hard facts", which came from live systems and override everything.

---

## Current state

```
pot/
├── README.md  PRODUCT.md  ARCHITECTURE.md  TRD.md  BUILD_PLAN.md  ROADMAP.md
├── contracts/Pot.sol        ← written, compiles, NOT deployed, NOT tested
├── contracts/Pot.abi.json
├── contracts/Pot.bin
├── .keys/agent.key          ← gitignored. The agent's private key.
├── .env                     ← AGENT_PRIVATE_KEY, AGENT_ADDRESS
├── quote.js  exec.js  batch.js   ← working Textile RFQ + swap scripts
└── .gitignore
```

**Agent wallet:** `0x9EBDEB2b8A0D1cD3aBFcA49D78FFA281DE02Aaf6`
**Balances right now:** ~75.07 CELO, 1.20 USD₮ on Celo mainnet.

**Step 0 is DONE — do not redo it.** Verified on Celo mainnet:

- **Attribution tag** `celo_ea3016c702c6` — in `.env`, helper at `shared/tag.js`
- **First tagged tx** `0x49b288b6e497d8a7fd6dcc5005ca46add7f689f908e08276712b38d185d34f80`
- **ERC-8004 agentId 10254**, registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`
  — `https://8004scan.io/agents/celo/10254`
- `shared/tag.js` exports `withTag()` and `readTag()`. Route every send through it.
- `scripts/prove-tag.js` and `scripts/register-8004.js` show the working pattern.

**Two traps found the hard way:** the ERC-8004 `register(string)` call needs ~627k gas (a 400k cap reverts), and a contract still executes correctly when the ERC-8021 suffix is appended — but estimate gas on the *tagged* calldata, not the plain one.

You have signing authority over this wallet. It is hackathon money. Do not send funds anywhere except contracts and addresses required by this build.

---

## Hard facts — verified live, do not re-derive

**Chain:** Celo mainnet, chainId **42220**, RPC `https://forno.celo.org`.

**Token addresses (verify each with `symbol()` before use):**
```
USD₮  0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e   6 decimals
cNGN  0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f   6 decimals  ← NOT 18
CELO  0x471ece3750da237f93b8e339c536989b8978a438   18 decimals (ERC-20 view of native)
IDRX  0x18Bc5bcC660cf2B9cE3cd51a404aFe1a0cBD3C22
wARS  0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D
wBRL  0xD76F5Faf6888e24D9F04Bf92a0c8B921FE4390e0
```
**cNGN is 6 decimals.** Getting this wrong sends 10¹² too much or too little. The hackathon page says wFIAT tokens are 18 — that applies to wARS/wBRL/wMXN/wCOP, **not** cNGN.

**Textile FX (Corridors track):** `https://api.textilecredit.com`
- `GET /v2/rfq/levels?chainId=42220` — free, no auth.
- `POST /v2/rfq/preview` — free, no auth.
- `POST /v2/rfq/request` — firm quote. **No API key needed.** Requires `takerProof`: EIP-712 `TakerControl` signed by the taker wallet.
  - domain `{ name: "Textile Taker Control", version: "1", chainId: 42220 }`
  - type `TakerControl { taker: address, chainId: uint256, nonce: bytes32, issuedAt: uint256 }`
  - `issuedAt` is **milliseconds**.
- **A wallet can be its own taker. No router contract is needed.** (The router requirement in their docs applies only to the aggregator scope, where you quote on behalf of other people's wallets.)
- Execute as: `approve(quote.spender, quote.takerPays)` → `call(transactions.swap.to, transactions.swap.data)` from the taker wallet. The buy token lands in the taker wallet.
- **Quotes expire in ~2 minutes.** Execute immediately.
- **Maker depth per order is small: ~5 CELO / ~$0.27.** Larger requests return `no_quote / no_valid_quote` even though the ladder advertises huge depth. Keep every swap small.
- **Makers are intermittent.** A firm quote needs 3–15 attempts with ~2.5s between them. Always retry in a loop. Never fail a flow on the first `no_quote`.
- Minimums: `USD₮ → cNGN` **1 USD₮** · `cNGN → USD₮` 1,447.422 cNGN · `CELO → USD₮` 1.85 CELO.
- **There is no KES corridor.** Corridors are cNGN, IDRX, wARS, wBRL, wMXN, wCOP only.

**Altana (Altana track):** `https://docs.altana.network/llms-full.txt` is the agent-readable full doc — fetch it first, it is designed for you.
- A KeyStore registration costs **~9.2 CELO**, always paid in **native CELO**, even if the wallet's fee token is a stablecoin.
- A wallet + one session key = **2 registrations ≈ 18.4 CELO**. Budget for it; 75 CELO covers it.
- Fallback if Altana blocks you: `AgentSession.sol` per `ARCHITECTURE.md` §3.2 — same interface (cap, allowlist, expiry, revoke), no registration fee. Never let a sponsor SDK decide whether the demo runs.

**AbaPay (bills):** `POST https://agents.abapays.com/api/pay/x402`, x402 handshake, no account or key. **Not yet tested.** Test it before building on it; if it fails, bills are a bonus flow, not the product.

**x402 facilitator:** `https://api.x402.celo.org`. Buyers use `@x402/fetch` + `@x402/evm`. Sellers need an `X402_API_KEY` from `x402.celo.org` (a human must create it — do not try to mint one).

**ERC-8004 + attribution tag — do these before any transaction you want counted.** Untagged transactions are invisible to the judges and cannot be backfilled. Enrollment on Loops House issues the tag. Wire one `sendTagged()` helper and route every send through it; never call `writeContract` directly.

**Faucets:** already claimed once on this address and capped at one claim per address (`AlreadyClaimed()`). Do not retry them.

**Tooling:** Foundry is **not installed**. Install it (`curl -L https://foundry.paradigm.xyz | bash`) for tests and `anvil --fork-url https://forno.celo.org`. `solc@0.8.24` is installed and `contracts/Pot.sol` compiles with `evmVersion: "paris"`, optimizer 200 runs. Keep `paris` — Celo does not accept `PUSH0`.

---

## What to build, in this order

**Step 0 — gates — ALREADY COMPLETE, skip to Step 1**
1. Enroll on Loops House; capture the attribution tag.
2. Register the agent on ERC-8004 from the agent wallet.
3. Wire `sendTagged()` and prove it with one throwaway mainnet tx.
4. Public GitHub repo that resolves.

Nothing else starts until those four are done.

**Step 1 — contract**
- `contracts/Pot.sol` exists and compiles. Write the Foundry tests in `TRD.md` §9 (13 cases) before touching the UI.
- Deploy to Celo mainnet, verify on Celoscan.
- Constructor: `(token, agent)` with `token = cNGN`.
- `scripts/deploy.js` is written and ready: `node scripts/deploy.js` deploys, reads back owner/agent/token, and writes `contracts/Pot.deployed.json`.
- **Two footguns before payday works:** `setPaydayCap()` must be called or every `pay()` reverts `PaydayOverCap` (default cap is 0), and `deposit()` needs a prior `approve()`.

**Step 2 — the corridor move**
- Swap `1 USD₮ → cNGN` through Textile with the tag appended, and deposit the cNGN into the Pot.
- **This is the single hard requirement for the Corridors track.** Get it on mainnet and record the tx hash. Use `quote.js` / `exec.js` as the starting point — they already work.
- Then payday: `pay()` a payee who is **not on the team**.

**Step 3 — the agent loop**
- One `PaymentAdapter` interface, three adapters: `pot`, `x402`, `checkout` (`ARCHITECTURE.md` §4.1).
- `policy.check()` runs before every adapter call. No adapter may be invoked directly.
- Spend → receipt → activity feed.

**Step 4 — the refusal (this is the demo)**
- `spend()` over cap reverts `OverCap`; capture the revert, call `requestSpend`, notify the owner on Telegram, owner approves, `retry()` succeeds exactly once.
- Second `retry` must revert. Test it.

**Step 5 — payday, revoke, bills, checkout**
- Payday screen and run.
- Revoke in one transaction; show the agent's next spend failing.
- AbaPay bill through the `x402` adapter.
- Agent Vault sign-in and checkout through the `checkout` adapter.

**Step 6 — ship**
- 90-second video, README with a section per track, submission before Monday 09:00.
- Freeze code Sunday 20:00 UTC.

---

## Enter all four tracks

| Track | What they must see |
|---|---|
| **Altana** | session key granted by the owner's wallet, with cap + contract allowlist + expiry, revoked in one tx, next attempt fails |
| **Corridors** | tagged Textile conversion in the funding flow, cNGN reaching a recipient outside the team, ERC-8004 |
| **Self** | `401 self_agent_required` for an agent with no Self Agent ID; verified agent served with an identity-derived limit; approval tied to a nullifier |
| **Agent Vault** | real website sign-in + checkout, agent never sees the card; disclose precisely if a site blocks you |

A project may enter all four and win two, one placement per track. **Do not cut a track to save time** — the build order already leaves room.

---

## Rules of engagement

- **Never** write product code before step 0 is done.
- **Never** call `writeContract` outside `sendTagged()`.
- **Never** retire a flow because a vendor API is flaky — retry, then degrade and disclose.
- Keep every demo amount small: $0.50–1.00. The judges score *that real money moved with a tag*, not how much.
- If a step slips, degrade in this order: Agent Vault → bills → Altana fallback → payday. Never cut the refusal flow, the receipt, the revoke, or the tag.
- Every claim in the README must be true. Disclose exactly what worked, what didn't, and who the real users were. The judges read the repo.

---

## Definition of done

- [ ] Pot on mainnet, verified, holding cNGN
- [ ] Card onchain: cap + vendor allowlist
- [ ] Allowed spend, tagged, receipt
- [ ] Refused → approved → retried, exactly once
- [ ] Payday to someone outside the team
- [ ] Revoke, with a visible failure after
- [ ] One tagged `USD₮ → cNGN` Textile conversion
- [ ] One real AbaPay bill
- [ ] Agent Vault sign-in (and checkout if possible)
- [ ] Agent on ERC-8004, tag on every tx
- [ ] 90-second video, README, submitted before Mon 09:00 GMT
