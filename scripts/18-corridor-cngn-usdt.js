// Fresh corridor leg: 1,000 cNGN -> USDT through Textile, vendor as taker.
//
//   node scripts/18-corridor-cngn-usdt.js           # quote only
//   EXECUTE=1 node scripts/18-corridor-cngn-usdt.js # tagged approve + swap
//
// On a firm quote: approve + swap, then move 0.08 USDT to the Altana wallet
// (tagged) and leave the rest as USDT at the vendor. The Pot is not touched.
// Maximum 15 minutes of quote attempts.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createWalletClient, createPublicClient, encodeFunctionData, formatUnits, http, parseAbi,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');

const ROOT = path.resolve(__dirname, '..');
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
const ALTANA = '0x5AEADD9Da2Ba4cee68bB489036FFB6851D09A22d';
const RPC = process.env.CELO_RPC || 'https://forno.celo.org';
const EXECUTE = process.env.EXECUTE === '1';
const SELL_AMOUNT = 1_000_000_000n; // 1,000 cNGN
const USDT_TO_ALTANA = 80_000n;     // 0.08 USDT
const QUOTE_DEADLINE_MS = 15 * 60 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const erc20Abi = parseAbi([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
]);

const key = fs.readFileSync(path.join(ROOT, '.keys/vendor.key'), 'utf8').trim();
const taker = privateKeyToAccount(key);
const pub = createPublicClient({ chain: celo, transport: http(RPC) });
const wallet = createWalletClient({ account: taker, chain: celo, transport: http(RPC) });

const balanceOf = (token, address) =>
  pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [address] });

async function waitBalance(token, address, predicate, label, attempts = 20) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try { last = await balanceOf(token, address); if (predicate(last)) return last; } catch (_) {}
    await sleep(1000);
  }
  throw new Error(`${label}: balance did not reach expected state (last ${last})`);
}

async function sendTagged(label, to, data, value = 0n) {
  const tagged = withTag(data);
  const parsed = readTag(tagged);
  if (!parsed || !parsed.codes.includes(TAG)) throw new Error(`${label}: tag missing`);
  const estimate = await pub.estimateGas({ account: taker.address, to, data: tagged, value });
  const gas = estimate + estimate / 4n;
  console.log(`  ${label.padEnd(16)} gas ${estimate} -> ${gas}, tag ${parsed.codes.join(',')}`);
  if (!EXECUTE) { console.log(`  ${label.padEnd(16)} DRY RUN`); return null; }
  const hash = await wallet.sendTransaction({ to, data: tagged, value, gas });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  const tx = await pub.getTransaction({ hash });
  const mined = readTag(tx.input);
  if (!mined || !mined.codes.includes(TAG)) throw new Error(`${label}: tag missing from mined tx ${hash}`);
  console.log(`  ${label.padEnd(16)} ${hash}  block ${rc.blockNumber}  gas ${rc.gasUsed}`);
  return { hash, receipt: rc };
}

async function firmQuote() {
  const started = Date.now();
  let attempts = 0;
  while (Date.now() - started < QUOTE_DEADLINE_MS) {
    attempts++;
    const nonce = '0x' + crypto.randomBytes(32).toString('hex');
    const issuedAt = Date.now();
    const signature = await taker.signTypedData({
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
      message: { taker: taker.address, chainId: 42220n, nonce, issuedAt: BigInt(issuedAt) },
    });
    const res = await fetch('https://api.textilecredit.com/v2/rfq/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chainId: 42220,
        sellToken: CNGN,
        buyToken: USDT,
        sellAmount: SELL_AMOUNT.toString(),
        taker: taker.address,
        takerProof: { nonce, issuedAt, signature },
      }),
    });
    const body = await res.json();
    const data = body.data || body;
    console.log(`  quote attempt ${attempts}: HTTP ${res.status} ${data.status || '(no status)'}${data.quote ? ' QUOTE' : ''}`);
    if (data.quote) return { data, attempts, httpStatus: res.status };
    console.log('  ', JSON.stringify(body).slice(0, 1200));
    const retryAfterMs = body?.error?.details?.retryAfterMs;
    if (retryAfterMs) {
      const wait = Math.min(Number(retryAfterMs) + 500, 120000);
      console.log(`  waiting ${wait}ms for Textile's reservation to expire...`);
      await sleep(wait);
      continue;
    }
    await sleep(2500);
  }
  throw new Error('no firm Textile quote within 15 minutes');
}

(async () => {
  console.log('=== fresh corridor leg: cNGN -> USDT ===');
  console.log('rpc    :', RPC);
  console.log('taker  :', taker.address, '(vendor)');
  console.log('sell   :', formatUnits(SELL_AMOUNT, 6), 'cNGN');
  console.log('vendor cNGN :', formatUnits(await balanceOf(CNGN, taker.address), 6));
  console.log('vendor USDT :', formatUnits(await balanceOf(USDT, taker.address), 6));
  console.log('execute:', EXECUTE);

  const { data, attempts, httpStatus } = await firmQuote();
  const q = data.quote;
  const swap = data.transactions?.swap;
  if (!swap || !swap.to || !swap.data) throw new Error('quote has no swap transaction');
  console.log('  sell      :', q.sellAmount, 'cNGN atomic');
  console.log('  buy       :', q.buyAmount, 'USDT atomic');
  console.log('  takerPays :', q.takerPays);
  console.log('  spender   :', q.spender);
  console.log('  expires   :', q.expiresAt);
  console.log('  swap.to   :', swap.to);

  const cngnBefore = await balanceOf(CNGN, taker.address);
  const usdtBefore = await balanceOf(USDT, taker.address);
  if (BigInt(q.takerPays) > cngnBefore) throw new Error('quote asks for more cNGN than the vendor holds');

  const approveData = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [q.spender, BigInt(q.takerPays)] });
  const approve = await sendTagged('approve cNGN', CNGN, approveData);
  const swapTx = await sendTagged('swap cNGN->USDT', swap.to, swap.data);

  const record = {
    direction: 'cNGN -> USDT',
    taker: taker.address,
    takerRole: 'vendor',
    sellAmount: q.sellAmount,
    buyAmount: q.buyAmount,
    takerPays: q.takerPays,
    spender: q.spender,
    quoteExpiresAt: q.expiresAt,
    quoteHttpStatus: httpStatus,
    quoteAttempts: attempts,
    approveTx: approve?.hash || null,
    swapTx: swapTx?.hash || null,
    cngnBefore: cngnBefore.toString(),
    usdtBefore: usdtBefore.toString(),
    quotedAt: new Date().toISOString(),
  };

  if (EXECUTE) {
    await sleep(1000);
    const usdtAfterSwap = await waitBalance(USDT, taker.address, (b) => b > usdtBefore, 'swap USDT');
    record.usdtAfterSwap = usdtAfterSwap.toString();
    record.swapDelta = (usdtAfterSwap - usdtBefore).toString();
    console.log('  vendor USDT', formatUnits(usdtBefore, 6), '->', formatUnits(usdtAfterSwap, 6));

    const altanaBefore = await balanceOf(USDT, ALTANA);
    const transferData = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [ALTANA, USDT_TO_ALTANA] });
    const move = await sendTagged('USDT to Altana', USDT, transferData);
    const altanaAfter = await waitBalance(USDT, ALTANA, (b) => b >= altanaBefore + USDT_TO_ALTANA, 'Altana USDT');
    record.usdtToAltana = { amount: USDT_TO_ALTANA.toString(), tx: move?.hash || null, altanaBefore: altanaBefore.toString(), altanaAfter: altanaAfter.toString() };
    record.vendorUsdtFinal = (await balanceOf(USDT, taker.address)).toString();
    console.log('  Altana USDT', formatUnits(altanaBefore, 6), '->', formatUnits(altanaAfter, 6));
    record.completedAt = new Date().toISOString();
  }

  fs.writeFileSync(path.join(ROOT, 'deployments/corridor-fresh.json'), JSON.stringify(record, null, 2) + '\n');
  console.log('\nrecorded deployments/corridor-fresh.json');
  console.log(JSON.stringify({ approveTx: record.approveTx, swapTx: record.swapTx, usdtToAltana: record.usdtToAltana || null }, null, 2));
})().catch((err) => {
  console.error('\ncorridor leg failed:', err.shortMessage || err.message);
  process.exit(1);
});
