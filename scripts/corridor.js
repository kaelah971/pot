// Step 2 — tagged USD₮ → cNGN via Textile, deposit into Pot, then payday.
//
//   EXECUTE=0 node scripts/corridor.js                 # quote only, no sends
//   CELO_RPC=http://127.0.0.1:8545 EXECUTE=1 node scripts/corridor.js
//   EXECUTE=1 ALLOW_MAINNET=1 RECORD=1 node scripts/corridor.js
//
// Every send goes through sendTagged(). Gas is estimated on the tagged
// calldata, never on the plain calldata (BUILD_PROMPT trap #2).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createWalletClient,
  createPublicClient,
  encodeFunctionData,
  formatUnits,
  http,
  keccak256,
  parseAbi,
  stringToHex,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');

const ROOT = path.resolve(__dirname, '..');

// Load only the tag from .env before shared/tag.js is required.
if (!process.env.ATTRIBUTION_TAG) {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, 'utf8').match(/^ATTRIBUTION_TAG=(.+)$/m);
    if (m) process.env.ATTRIBUTION_TAG = m[1].trim();
  }
}
const { TAG, withTag, readTag } = require('../shared/tag');

const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e'; // 6 decimals
const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f'; // 6 decimals
const POT = '0x584D999a1a635C46318a00C07bE03b09FC41c013';
const RPC = process.env.CELO_RPC || 'https://forno.celo.org';
const IS_LOCAL = /127\.0\.0\.1|localhost/.test(RPC);
const EXECUTE = process.env.EXECUTE === '1';
const RECORD = process.env.RECORD === '1';
const SELL_AMOUNT = 1_000_000n; // 1 USD₮
const PAYDAY_PERIOD_DAYS = 30;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (EXECUTE && !IS_LOCAL && process.env.ALLOW_MAINNET !== '1') {
  throw new Error('Refusing to send on a non-local RPC without ALLOW_MAINNET=1');
}

const potAbi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const erc20Abi = parseAbi([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
]);

function loadKey(file) {
  const envName = file.includes('payee') ? 'PAYEE_PRIVATE_KEY' : 'AGENT_PRIVATE_KEY';
  if (process.env[envName]) return process.env[envName].trim();
  const p = path.join(ROOT, '.keys', file);
  if (!fs.existsSync(p)) throw new Error(`missing ${p}`);
  return fs.readFileSync(p, 'utf8').trim();
}

const agent = privateKeyToAccount(loadKey('agent.key'));
const payeeAddress =
  (process.env.PAYEE_ADDRESS || '').trim() || privateKeyToAccount(loadKey('payee.key')).address;
if (payeeAddress.toLowerCase() === agent.address.toLowerCase()) {
  throw new Error('payee must not be the agent/owner');
}

const pub = createPublicClient({ chain: celo, transport: http(RPC) });
const wallet = createWalletClient({ account: agent, chain: celo, transport: http(RPC) });

async function balanceOf(token, address) {
  return pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [address] });
}

// Celo public RPCs can lag one or two blocks immediately after a receipt.
// Never record a stale post-tx balance.
async function waitForBalance(token, address, predicate, label) {
  let last;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      last = await balanceOf(token, address);
      if (predicate(last)) return last;
    } catch (_) {
      // retry
    }
    await sleep(1000);
  }
  throw new Error(`${label}: balance did not reach expected state (last ${last})`);
}

async function sendTagged(label, to, data, value = 0n) {
  const tagged = withTag(data);
  const parsed = readTag(tagged);
  if (!parsed || !parsed.codes.includes(TAG)) {
    throw new Error(`${label}: attribution tag missing from calldata`);
  }

  // Estimate on the tagged calldata, not the plain one.
  const estimate = await pub.estimateGas({ account: agent.address, to, data: tagged, value });
  const gas = estimate + estimate / 4n; // 25% buffer
  console.log(`  ${label.padEnd(16)} gas ${estimate} -> ${gas}, tag ${parsed.codes.join(',')}`);

  if (!EXECUTE) {
    console.log(`  ${label.padEnd(16)} DRY RUN — not sent`);
    return null;
  }

  const hash = await wallet.sendTransaction({ to, data: tagged, value, gas });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  const tx = await pub.getTransaction({ hash });
  const mined = readTag(tx.input);
  if (!mined || !mined.codes.includes(TAG)) {
    throw new Error(`${label}: tag missing from mined tx ${hash}`);
  }
  console.log(`  ${label.padEnd(16)} ${hash}  block ${rc.blockNumber}  gas ${rc.gasUsed}`);
  return hash;
}

async function firmQuote() {
  for (let i = 1; i <= 20; i++) {
    const nonce = '0x' + crypto.randomBytes(32).toString('hex');
    const issuedAt = Date.now();
    const signature = await agent.signTypedData({
      domain: { name: 'Textile Taker Control', version: '1', chainId: 42220 },
      types: {
        TakerControl: [
          { name: 'taker', type: 'address' },
          { name: 'chainId', type: 'uint256' },
          { name: 'nonce', type: 'bytes32' },
          { name: 'issuedAt', type: 'uint256' },
        ],
      },
      primaryType: 'TakerControl',
      message: {
        taker: agent.address,
        chainId: 42220n,
        nonce,
        issuedAt: BigInt(issuedAt),
      },
    });

    const res = await fetch('https://api.textilecredit.com/v2/rfq/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chainId: 42220,
        sellToken: USDT,
        buyToken: CNGN,
        sellAmount: SELL_AMOUNT.toString(),
        taker: agent.address,
        takerProof: { nonce, issuedAt, signature },
      }),
    });
    const body = await res.json();
    const data = body.data || body;
    console.log(`  quote attempt ${i}: HTTP ${res.status} ${data.status || '(no status)'}${data.quote ? ' QUOTE' : ''}`);
    if (data.quote) return data;
    console.log('  ', JSON.stringify(body).slice(0, 1200));
    const retryAfterMs = body?.error?.details?.retryAfterMs;
    if (retryAfterMs) {
      const wait = Math.min(Number(retryAfterMs) + 500, 120000);
      console.log(`  waiting ${wait}ms for Textile's committed-funds reservation to expire...`);
      await sleep(wait);
      continue;
    }
    await sleep(2500);
  }
  throw new Error('no firm Textile quote after 15 attempts');
}

(async () => {
  console.log('=== Pot Step 2 — corridor + payday ===');
  console.log('rpc      :', RPC);
  console.log('agent    :', agent.address);
  console.log('payee    :', payeeAddress, '(fresh demo wallet, not the owner/agent)');
  console.log('pot      :', POT);
  console.log('execute  :', EXECUTE, 'record:', RECORD);
  console.log('USD₮     :', formatUnits(await balanceOf(USDT, agent.address), 6));
  console.log('cNGN     :', formatUnits(await balanceOf(CNGN, agent.address), 6));
  console.log('pot cNGN :', formatUnits(await balanceOf(CNGN, POT), 6));

  console.log('\n--- firm quote ---');
  const data = await firmQuote();
  const q = data.quote;
  const swap = data.transactions?.swap;
  if (!swap || !swap.to || !swap.data) throw new Error('quote has no swap transaction');
  console.log('  sell      :', q.sellAmount, 'USD₮ atomic');
  console.log('  buy       :', q.buyAmount, 'cNGN atomic');
  console.log('  takerPays :', q.takerPays);
  console.log('  spender   :', q.spender);
  console.log('  expires   :', q.expiresAt);
  console.log('  swap.to   :', swap.to);

  const beforeCngn = await balanceOf(CNGN, agent.address);
  const potBefore = await balanceOf(CNGN, POT);

  console.log('\n--- approve USD₮ to Textile spender ---');
  const approveData = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'approve',
    args: [q.spender, BigInt(q.takerPays)],
  });
  const approveTx = await sendTagged('approve USDT', USDT, approveData);

  console.log('\n--- swap USD₮ -> cNGN ---');
  const swapData = withTag(swap.data);
  if (EXECUTE) {
    // The approval is mined by sendTagged; now estimate the real tagged swap.
    const estimate = await pub.estimateGas({ account: agent.address, to: swap.to, data: swapData, value: 0n });
    const gas = estimate + estimate / 4n;
    console.log(`  swap gas ${estimate} -> ${gas}`);
    const swapTx = await wallet.sendTransaction({ to: swap.to, data: swapData, value: 0n, gas });
    const rc = await pub.waitForTransactionReceipt({ hash: swapTx });
    if (rc.status !== 'success') throw new Error(`swap reverted: ${swapTx}`);
    const tx = await pub.getTransaction({ hash: swapTx });
    const mined = readTag(tx.input);
    if (!mined || !mined.codes.includes(TAG)) throw new Error('tag missing from swap tx');
    console.log(`  swap tx          ${swapTx}  block ${rc.blockNumber}  gas ${rc.gasUsed}`);
    await sleep(1000);
    const afterCngn = await waitForBalance(CNGN, agent.address, (b) => b > beforeCngn, 'swap cNGN');
    const delta = afterCngn - beforeCngn;
    console.log('  cNGN before/after:', formatUnits(beforeCngn, 6), '->', formatUnits(afterCngn, 6), 'delta', formatUnits(delta, 6));
    if (delta <= 0n) throw new Error('swap produced no cNGN');

    console.log('\n--- approve + deposit cNGN into Pot ---');
    const cngnApproveData = encodeFunctionData({
      abi: erc20Abi,
      functionName: 'approve',
      args: [POT, delta],
    });
    const cngnApproveTx = await sendTagged('approve cNGN', CNGN, cngnApproveData);

    const depositData = encodeFunctionData({ abi: potAbi, functionName: 'deposit', args: [delta] });
    const depositTx = await sendTagged('deposit', POT, depositData);

    const potBalance = await waitForBalance(CNGN, POT, (b) => b >= potBefore + delta, 'Pot deposit');
    console.log('  Pot cNGN balance:', formatUnits(potBalance, 6));
    if (potBalance < delta) throw new Error('Pot balance did not increase by the deposit');

    console.log('\n--- payday setup + payment ---');
    const paydayAmount = delta / 10n; // ~10% of the corridor proceeds
    if (paydayAmount <= 0n) throw new Error('payday amount is zero');

    const capData = encodeFunctionData({
      abi: potAbi,
      functionName: 'setPaydayCap',
      args: [delta, PAYDAY_PERIOD_DAYS],
    });
    const capTx = await sendTagged('setPaydayCap', POT, capData);

    const payeeData = encodeFunctionData({
      abi: potAbi,
      functionName: 'setPayee',
      args: [payeeAddress, true],
    });
    const payeeTx = await sendTagged('setPayee', POT, payeeData);

    const memoText = 'pot-step2-demo-contractor';
    const memo = keccak256(stringToHex(memoText));
    const payData = encodeFunctionData({
      abi: potAbi,
      functionName: 'pay',
      args: [payeeAddress, paydayAmount, memo],
    });
    const payTx = await sendTagged('pay', POT, payData);

    const payeeBalance = await waitForBalance(CNGN, payeeAddress, (b) => b >= paydayAmount, 'payee cNGN');
    const potAfterPay = await waitForBalance(CNGN, POT, (b) => b <= potBalance - paydayAmount, 'Pot after pay');
    console.log('  payday amount   :', formatUnits(paydayAmount, 6), 'cNGN');
    console.log('  payee cNGN      :', formatUnits(payeeBalance, 6));
    console.log('  Pot cNGN after  :', formatUnits(potAfterPay, 6));

    if (RECORD) {
      const recordPath = path.join(ROOT, 'deployments/celo-mainnet.json');
      const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
      record.step2 = {
        completedAt: new Date().toISOString(),
        corridor: {
          sellToken: 'USD₮',
          buyToken: 'cNGN',
          sellAmount: q.sellAmount,
          buyAmount: q.buyAmount,
          quoteExpiresAt: q.expiresAt,
          approveTx,
          swapTx,
          depositTx,
          potBalanceAfterDeposit: potBalance.toString(),
        },
        payday: {
          cap: delta.toString(),
          periodDays: PAYDAY_PERIOD_DAYS,
          capTx,
          payee: payeeAddress,
          payeeLabel: 'fresh demo wallet — not an independent contractor',
          payeeTx,
          amount: paydayAmount.toString(),
          memo: memoText,
          payTx,
          payeeBalanceAfter: payeeBalance.toString(),
          potBalanceAfterPay: potAfterPay.toString(),
          paydaySpent: paydayAmount.toString(),
        },
      };
      fs.writeFileSync(recordPath, JSON.stringify(record, null, 2) + '\n');
      console.log('\nrecorded in deployments/celo-mainnet.json');
    }

    console.log('\nSTEP 2 COMPLETE');
    console.log(JSON.stringify({ approveTx, swapTx, depositTx, capTx, payeeTx, payTx }, null, 2));
    return;
  }

  // Quote-only path: show what would happen, then stop.
  console.log('\nDRY RUN — quote is valid; no transactions sent.');
  console.log(JSON.stringify({ approveTx, sellAmount: q.sellAmount, buyAmount: q.buyAmount, payee: payeeAddress }, null, 2));
})().catch((err) => {
  console.error('\ncorridor failed:', err.shortMessage || err.message);
  process.exit(1);
});
