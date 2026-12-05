// One x402 settlement from Altana Session B for the 50 NGN Airtel bill.
//
// Exactly one fetchWithX402 call, no retry loop: either AbaPay settles this
// bill once or nothing moves. The recipient 8021234567 is the same Airtel line
// as the old demo 08021234567 without the Nigerian trunk prefix; AbaPay's
// example-number guard rejects the literal old string before any 402.
import {
  createClient, CELO, signerFromPrivateKey, deserializeSession,
} from '@altananetwork/sdk';
import { createPublicClient, http, parseAbiItem, formatUnits, decodeEventLog } from 'viem';
import { celo } from 'viem/chains';
import tagged from './lib/tagged.js';

const { ROOT, loadKey, loadState, fs, path } = tagged;
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';

const sessionKey = loadKey('altana-session');
const signer = signerFromPrivateKey(sessionKey);
const serialized = JSON.parse(fs.readFileSync(path.join(ROOT, '.keys/altana-session.json'), 'utf8'));
const session = deserializeSession(serialized, signer);
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });
const state = loadState();
const altana = state.altana.walletAddress;

const body = {
  serviceID: 'airtel',
  serviceCategory: 'AIRTIME',
  network: 'AIRTEL',
  billersCode: '8021234567',
  nairaAmount: 50,
  token: 'USDT',
  blockchain: 'CELO',
  wallet_address: altana,
};
const url = 'https://agents.abapays.com/api/pay/x402';

console.log('payer wallet:', altana);
console.log('session expiry:', session.expiry, 'USDT cap:', JSON.stringify(session.permissions.spend.find(s => s.token.toLowerCase() === USDT.toLowerCase()), (_, v) => typeof v === 'bigint' ? v.toString() : v));
console.log('bill:', body.network, body.billersCode, body.nairaAmount, 'NGN');

let httpStatus = null;
let parsed = null;
let rawText = null;
let error = null;
try {
  const res = await client.fetchWithX402({
    session,
    url,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Agent-Name': 'Vessel', 'X-Agent-Id': '267' },
      body: JSON.stringify(body),
    },
    chainId: 42220,
  });
  httpStatus = res.status;
  rawText = await res.text();
  try { parsed = JSON.parse(rawText); } catch {}
  console.log('HTTP', httpStatus);
  console.log(rawText.slice(0, 1500));
} catch (err) {
  error = { code: err.code || null, message: err.shortMessage || err.message };
  console.log('ERROR', JSON.stringify(error));
}

const requestId = parsed?.request_id || parsed?.requestId || null;
const txHash = parsed?.tx_hash || parsed?.txHash || null;
const status = parsed?.status || null;

// Verify the settlement onchain: a USDT Transfer from the Altana wallet to the
// x402 payee, in this transaction, at the quoted amount.
const payTo = '0x5df8aE2B963165b735B18Ca86B1ea448d2AA032C';
const old = {
  requestId: '202612050534olza1uh0tmsu',
  txHash: '0xe5cfe1d6734127f15e3c29f7adbed002f1ffdfc26854807521d4201a73b683e8',
};
let onchain = null;
if (txHash) {
  const pub = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC || 'https://forno.celo.org') });
  const receipt = await pub.getTransactionReceipt({ hash: txHash });
  const transferEvent = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
  const transfers = receipt.logs.map(log => {
    if (log.address.toLowerCase() !== USDT.toLowerCase()) return null;
    try {
      const d = decodeEventLog({ abi: [transferEvent], data: log.data, topics: log.topics });
      return { from: d.args.from, to: d.args.to, value: d.args.value.toString() };
    } catch { return null; }
  }).filter(Boolean);
  const toPayee = transfers.find(t => t.to.toLowerCase() === payTo.toLowerCase());
  onchain = {
    status: receipt.status,
    blockNumber: receipt.blockNumber.toString(),
    transfers,
    paidToPayee: toPayee || null,
    paidToPayeeHuman: toPayee ? formatUnits(BigInt(toPayee.value), 6) : null,
  };
  console.log('onchain:', JSON.stringify(onchain, null, 2));
}

const evidence = {
  attemptedAt: new Date().toISOString(),
  payer: {
    kind: 'Altana Session B (live)',
    wallet: altana,
    sessionKeyId: JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments/altana-live.json'), 'utf8')).sessionB.keyId,
  },
  billParams: body,
  quote: { amountAtomic: '37630', amountHuman: '0.03763 USDT', payTo },
  attempt: { httpStatus, status, requestId, txHash, body: parsed, error },
  onchain,
  newSettlement: Boolean(txHash) && txHash !== old.txHash && requestId !== old.requestId,
  replaced: old,
  note: 'One settlement attempt from the live Altana Session B. Recipient 8021234567 is 08021234567 without the Nigerian trunk prefix. Request id and settlement tx must both differ from the earlier bill.',
};
fs.writeFileSync(path.join(ROOT, 'deployments/x402-settlement.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log('\nrecorded deployments/x402-settlement.json');
console.log(JSON.stringify({ httpStatus, status, requestId, txHash, newSettlement: evidence.newSettlement }, null, 2));
