// Pay one real AbaPay airtime bill from the Altana session over x402.
// AbaPay accepts USDT on Celo; cNGN is not an AbaPay asset, so the x402
// spend cap is on USDT. The 200 cNGN/day cap still covers the cNGN execute tests.
import {
  createClient, CELO, signerFromPrivateKey, deserializeSession,
} from '@altananetwork/sdk';
import tagged from './lib/tagged.js';
const { loadKey, loadState, saveState, fs, path } = tagged;

const adminKey = loadKey('altana-admin');
const sessionKey = loadKey('altana-session');
const signer = signerFromPrivateKey(sessionKey);
const serialized = JSON.parse(fs.readFileSync(path.join(tagged.ROOT, '.keys/altana-session.json'), 'utf8'));
const session = deserializeSession(serialized, signer);
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });
const state = loadState();
const altana = state.altana.walletAddress;
console.log('Altana wallet:', altana);
console.log('session expiry:', session.expiry, 'caps:', session.permissions.spend);

const serviceID = process.env.SERVICE_ID || 'mtn';
const network = process.env.NETWORK || 'MTN';
const phone = process.env.PHONE || '08012345678';
const nairaAmount = Number(process.env.NAIRA || 100);
const body = {
  serviceID,
  serviceCategory: 'AIRTIME',
  network,
  billersCode: phone,
  nairaAmount,
  token: 'USDT',
  blockchain: 'CELO',
  wallet_address: altana,
};
const url = 'https://agents.abapays.com/api/pay/x402';
const init = {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'X-Agent-Name': 'Pot',
    'X-Agent-Id': '10254',
  },
  body: JSON.stringify(body),
};

let res, text;
for (let attempt = 1; attempt <= 3; attempt++) {
  console.log(`\nattempt ${attempt}`);
  try {
    res = await client.fetchWithX402({ session, url, init, chainId: 42220 });
    text = await res.text();
    console.log('HTTP', res.status);
    console.log(text.slice(0, 2000));
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {}
    if (res.status === 200 || parsed?.status === 'FAILED_VENDING') {
      state.altana.billAttempts = state.altana.billAttempts || [];
      if (state.altana.bill) state.altana.billAttempts.push(state.altana.bill);
      state.altana.bill = {
        attempt, httpStatus: res.status, url, body,
        response: parsed || text.slice(0, 2000),
        requestId: parsed?.request_id || null,
        txHash: parsed?.tx_hash || null,
        status: parsed?.status || null,
        paidAt: new Date().toISOString(),
      };
      saveState(state);
      console.log('\nBILL RESULT:', JSON.stringify(state.altana.bill.response, null, 2));
      if (res.status !== 200) process.exitCode = 1;
      process.exit();
    }
    // 402/4xx: payment did not complete. AbaPay says a 402 means no money moved.
    console.log('retryable response; waiting 4s');
    await new Promise(r => setTimeout(r, 4000));
  } catch (err) {
    console.log('ERROR', err.code || '', err.shortMessage || err.message);
    if (err.code === 'spend_limit_exceeded') {
      state.altana.bill = { attempt, error: 'spend_limit_exceeded', message: err.message, paidAt: new Date().toISOString() };
      saveState(state);
      console.error('\nBILL FAILED AT SESSION CAP');
      process.exit(2);
    }
    await new Promise(r => setTimeout(r, 4000));
  }
}
state.altana.bill = { error: 'no successful response after 3 attempts', lastStatus: res?.status, lastBody: text?.slice(0, 2000), paidAt: new Date().toISOString() };
saveState(state);
console.error('\nBILL FAILED AFTER 3 ATTEMPTS');
process.exit(1);
