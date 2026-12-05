// Session B: a fresh Altana session left live for inspection.
// Session A stays revoked as the revocation proof (scripts/11-*).
//
// 1. Grant a new session key: 200 cNGN/day + 0.10 USDT/day, calls limited to
//    cNGN, USDT and the x402 payee, 7-day expiry.
// 2. Execute 10 cNGN to the vendor (inside cap, tagged by the SDK's appCode).
// 3. Execute 250 cNGN -> must fail at the wallet layer (cap 200) with no tx.
// 4. Leave the session ACTIVE. Do not revoke.
//
// Writes new evidence to deployments/altana-live.json. The revoked session's
// files are backed up as .keys/altana-session-revoked.{json,key}.
import {
  createClient, CELO, signerFromPrivateKey, serializeSession,
  deserializeSession, parseAttribution,
} from '@altananetwork/sdk';
import { encodeFunctionData, parseAbi } from 'viem';
import tagged from './lib/tagged.js';

const { loadKey, account, clients, balanceOf, loadState, fs, path, formatUnits } = tagged;

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const X402_PAYEE = '0x5df8aE2B963165b735B18Ca86B1ea448d2AA032C';
const VENDOR = '0x46e907cf4695797F3e41300Aa9505F797D5Ce962';
const DAY = 24 * 60 * 60;
const EXPIRY = Math.floor(Date.now() / 1000) + 7 * DAY;
const SESSION_PATH = path.join(tagged.ROOT, '.keys/altana-session.json');
const SESSION_KEY_PATH = path.join(tagged.ROOT, '.keys/altana-session.key');
const EVIDENCE_PATH = path.join(tagged.ROOT, 'deployments/altana-live.json');

const erc20 = parseAbi(['function transfer(address,uint256) returns (bool)']);
const transferData = (amount) => encodeFunctionData({ abi: erc20, functionName: 'transfer', args: [VENDOR, amount] });

const state = loadState();
const evidence = fs.existsSync(EVIDENCE_PATH)
  ? JSON.parse(fs.readFileSync(EVIDENCE_PATH, 'utf8'))
  : { startedAt: new Date().toISOString() };
const saveEvidence = () => fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n');

const { pub } = clients(account('altana-admin'));

async function tagOf(hash) {
  let tx;
  for (let i = 0; i < 20; i++) {
    try { tx = await pub.getTransaction({ hash }); break; } catch { await new Promise(r => setTimeout(r, 1000)); }
  }
  if (!tx) return null;
  const parsed = parseAttribution(tx.input);
  return parsed?.codes || null;
}

const adminKey = loadKey('altana-admin');
const adminSigner = signerFromPrivateKey(adminKey);
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });

let session;
if (!evidence.sessionB) {
  // --- Grant session B ---
  const sessionKey = loadKey('altana-session-b');
  fs.writeFileSync(SESSION_KEY_PATH, sessionKey, { mode: 0o600 });
  const sessionSigner = signerFromPrivateKey(sessionKey);
  const wallet = await client.createWallet({ signer: adminSigner });
  console.log('wallet:', wallet.address, 'session B signer:', sessionSigner.address);

  const granted = await client.grantSession({
    wallet,
    signer: adminSigner,
    sessionSigner,
    chainId: 42220,
    expiry: EXPIRY,
    permissions: {
      calls: [{ to: CNGN }, { to: USDT }, { to: X402_PAYEE }],
      spend: [
        { token: CNGN, limit: 200_000_000n, period: 'day' },
        { token: USDT, limit: 100_000n, period: 'day' },
      ],
    },
    x402Tokens: [USDT],
  });
  if (granted.status !== 'granted') throw new Error('Altana session B was not granted');

  fs.writeFileSync(SESSION_PATH, JSON.stringify(serializeSession(granted), null, 2), { mode: 0o600 });

  evidence.wallet = wallet.address;
  evidence.sessionA = {
    keyId: state.altana.sessionKeyId,
    keyHash: state.altana.keyHash,
    grantTx: state.altana.grantTx,
    revokeTx: state.altana.capProof?.revoke?.tx || null,
    revokedAt: state.altana.capProof?.completedAt || null,
    status: 'revoked',
  };
  evidence.sessionB = {
    status: granted.status,
    keyId: granted.keyId,
    keyHash: granted.keyHash,
    publicKey: granted.publicKey,
    grantTx: granted.transactionHash,
    grantAttribution: granted.transactionHash ? await tagOf(granted.transactionHash) : null,
    expiry: granted.expiry,
    expiryISO: new Date(granted.expiry * 1000).toISOString(),
    permissions: JSON.parse(JSON.stringify(granted.permissions, (_, v) => typeof v === 'bigint' ? v.toString() : v)),
    legs: JSON.parse(JSON.stringify(granted.legs, (_, v) => typeof v === 'bigint' ? v.toString() : v)),
    grantedAt: new Date().toISOString(),
    note: 'Session B is left ACTIVE for inspection. Session A (revoked) proves revocation.',
  };
  saveEvidence();
  console.log('GRANTED', granted.transactionHash, granted.keyId);
  session = granted;
} else {
  const serialized = JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  session = deserializeSession(serialized, signerFromPrivateKey(loadKey('altana-session')));
  console.log('session B already granted:', evidence.sessionB.grantTx);
}

// --- 10 cNGN inside the cap ---
if (!evidence.allowed) {
  const walletBefore = await balanceOf(pub, CNGN, evidence.wallet);
  const vendorBefore = await balanceOf(pub, CNGN, VENDOR);
  console.log('\n10 cNGN execute (inside 200/day cap)');
  const res = await client.execute({ session, calls: [{ to: CNGN, data: transferData(10_000_000n) }], chainId: 42220 });
  console.log('result:', res.status, res.transactionHash);
  let walletAfter = walletBefore, vendorAfter = vendorBefore;
  for (let i = 0; i < 20; i++) {
    walletAfter = await balanceOf(pub, CNGN, evidence.wallet);
    vendorAfter = await balanceOf(pub, CNGN, VENDOR);
    if (vendorAfter >= vendorBefore + 10_000_000n) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  evidence.allowed = {
    amountAtomic: '10000000',
    amount: '10 cNGN',
    to: VENDOR,
    tx: res.transactionHash,
    status: res.status,
    tag: res.transactionHash ? await tagOf(res.transactionHash) : null,
    walletCngnBefore: walletBefore.toString(),
    walletCngnAfter: walletAfter.toString(),
    vendorCngnBefore: vendorBefore.toString(),
    vendorCngnAfter: vendorAfter.toString(),
    executedAt: new Date().toISOString(),
  };
  saveEvidence();
  console.log('10 cNGN moved, vendor cNGN', formatUnits(vendorBefore, 6), '->', formatUnits(vendorAfter, 6));
}

// --- 250 cNGN over the cap: must fail before anything is sent ---
if (!evidence.overCap) {
  console.log('\n250 cNGN execute (over the 200/day cap)');
  try {
    const res = await client.execute({ session, calls: [{ to: CNGN, data: transferData(250_000_000n) }], chainId: 42220 });
    evidence.overCap = { unexpected: true, status: res.status, tx: res.transactionHash || null };
    console.log('UNEXPECTED: over-cap execute returned', res.status);
  } catch (err) {
    evidence.overCap = {
      error: err.code || null,
      message: err.shortMessage || err.message,
      tx: err.transactionHash || null,
      expected: 'spend_limit_exceeded',
    };
    console.log('refused:', err.code || '', err.shortMessage || err.message);
  }
  saveEvidence();
}

evidence.completedAt = new Date().toISOString();
saveEvidence();
console.log('\nEVIDENCE deployments/altana-live.json');
console.log(JSON.stringify({
  sessionB: { grantTx: evidence.sessionB.grantTx, keyId: evidence.sessionB.keyId, expiry: evidence.sessionB.expiryISO },
  allowed: evidence.allowed && { tx: evidence.allowed.tx, tag: evidence.allowed.tag },
  overCap: evidence.overCap,
}, null, 2));
