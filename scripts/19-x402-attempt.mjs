// B: one x402 attempt from Altana Session B for the 50 NGN Airtel bill.
// The upstream's answer decides: a 402 leads to a real settlement; anything
// else means no money moved and no new settlement exists.
import {
  createClient, CELO, signerFromPrivateKey, deserializeSession,
} from '@altananetwork/sdk';
import tagged from './lib/tagged.js';

const { loadKey, loadState, fs, path } = tagged;
const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const sessionKey = loadKey('altana-session');
const serialized = JSON.parse(fs.readFileSync(path.join(tagged.ROOT, '.keys/altana-session.json'), 'utf8'));
const session = deserializeSession(serialized, signerFromPrivateKey(sessionKey));
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });
const state = loadState();
const altana = state.altana.walletAddress;

const body = {
  serviceID: 'airtel',
  serviceCategory: 'AIRTIME',
  network: 'AIRTEL',
  billersCode: '08021234567',
  nairaAmount: 50,
  token: 'USDT',
  blockchain: 'CELO',
  wallet_address: altana,
};
const url = 'https://agents.abapays.com/api/pay/x402';

let result = { status: null, body: null, error: null };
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
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch {}
  result = { status: res.status, body: parsed || text.slice(0, 2000) };
  console.log('HTTP', res.status);
  console.log(text.slice(0, 1200));
} catch (err) {
  result = { error: err.code || null, message: err.shortMessage || err.message };
  console.log('ERROR', JSON.stringify(result));
}

const gatePath = path.join(tagged.ROOT, 'deployments/x402-gate.json');
const gate = fs.existsSync(gatePath) ? JSON.parse(fs.readFileSync(gatePath, 'utf8')) : null;
const altanaLive = JSON.parse(fs.readFileSync(path.join(tagged.ROOT, 'deployments/altana-live.json'), 'utf8'));

const settlement = {
  attemptedAt: new Date().toISOString(),
  payer: {
    kind: 'Altana Session B (live)',
    wallet: altana,
    sessionKeyId: altanaLive.sessionB.keyId,
    grantTx: altanaLive.sessionB.grantTx,
  },
  gate267: gate,
  billParams: body,
  b1: {
    path: 'Textile cNGN -> USDT, vendor as taker',
    sellAmountAtomic: '1000000000',
    sellAmount: '1000 cNGN',
    result: 'no firm quote: below_minimum',
    minimumAtomic: '1452700000',
    minimum: '1452.7 cNGN',
    vendorCngnAtomic: '1130000000',
    liquidCngnOutsidePotAtomic: '1137299671',
    potUntouched: true,
    reason: '1,000 cNGN is below Textile RFQ minimum 1,452.7 cNGN, and all liquid cNGN outside the Pot after the 10 cNGN cap test is 1,137.299671 (vendor 1,130 + Altana 7.299671). The Pot 60 was not touched.',
  },
  b2: {
    path: 'pool existing USDT, pay 50 NGN Airtel',
    poolTx: altanaLive.usdtPool.tx,
    poolTag: altanaLive.usdtPool.tag,
    altanaUsdtBeforePool: altanaLive.usdtPool.altanaBefore,
    altanaUsdtAfterPool: altanaLive.usdtPool.altanaAfter,
    quote50NgnUsdt: '37130',
    enoughFor50Ngn: BigInt(altanaLive.usdtPool.altanaAfter) >= 37130n,
    attempt: result,
  },
  newSettlement: false,
  reason: result.status === 400 && result.body?.errorCode === 'EXAMPLE_NUMBER'
    ? 'AbaPay refused the fixed recipient 08021234567 as an example number with HTTP 400 before issuing any 402 challenge. Nothing was charged and no settlement transaction exists.'
    : `No settlement completed: ${JSON.stringify(result).slice(0, 400)}`,
  disclosure: 'No new x402 settlement was created. The previously settled real Airtel 100 NGN bill (request 202612050534olza1uh0tmsu, tx 0xe5cfe1d6734127f15e3c29f7adbed002f1ffdfc26854807521d4201a73b683e8) remains the only delivered bill.',
};
fs.writeFileSync(path.join(tagged.ROOT, 'deployments/x402-settlement.json'), JSON.stringify(settlement, null, 2) + '\n');
console.log('\nrecorded deployments/x402-settlement.json');
