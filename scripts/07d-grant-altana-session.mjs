// Grant the agent a private-key Altana session:
// 200 cNGN/day + 0.10 USDT/day, calls limited to cNGN, USDT and the x402 payee,
// expiry 7 days. Record the grant and read the key back from Keystore.
import {
  createClient, CELO, signerFromPrivateKey, serializeSession,
  getKeys, getKey, keyHashForSessionOrKey, parseAttribution,
} from '@altananetwork/sdk';
import { formatEther } from 'viem';
import tagged from './lib/tagged.js';

const { loadKey, account, clients, loadState, saveState, fs, path } = tagged;
const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const X402_PAYEE = '0x5df8aE2B963165b735B18Ca86B1ea448d2AA032C';
const DAY = 24 * 60 * 60;
const EXPIRY = Math.floor(Date.now() / 1000) + 7 * DAY;

const ownerKey = loadKey('altana-admin');
const owner = account('altana-admin');
const signer = signerFromPrivateKey(ownerKey);
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });
const wallet = await client.createWallet({ signer });
const sessionKey = loadKey('altana-session');
const sessionSigner = signerFromPrivateKey(sessionKey);

console.log('wallet:', wallet.address);
console.log('owner CELO:', formatEther(await clients(owner).pub.getBalance({ address: owner.address })));
console.log('session public key:', sessionSigner.address);

const state = loadState();
state.altana = { ...(state.altana || {}), walletAddress: wallet.address, admin: owner.address };

const session = await client.grantSession({
  wallet,
  signer,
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

console.log('grant status:', session.status);
console.log('grant tx:', session.transactionHash);
console.log('keyId:', session.keyId);
console.log('expiry:', session.expiry);
console.log('permissions:', JSON.stringify(session.permissions, (_, v) => typeof v === 'bigint' ? v.toString() : v, 2));
console.log('legs:', JSON.stringify(session.legs, (_, v) => typeof v === 'bigint' ? v.toString() : v, 2));
console.log('agentIdentity:', JSON.stringify(session.agentIdentity || null, null, 2));

if (session.status !== 'granted') throw new Error('Altana session was not granted');

// Verify the grant transaction carries our ERC-8021 code (plus altana).
if (session.transactionHash) {
  const { pub } = clients(owner);
  let tx;
  for (let i = 0; i < 20; i++) {
    try { tx = await pub.getTransaction({ hash: session.transactionHash }); break; } catch { await new Promise(r => setTimeout(r, 1000)); }
  }
  if (!tx) throw new Error('grant tx not visible');
  let codes = [];
  try { codes = parseAttribution(tx.input) || []; } catch (_) {}
  console.log('grant attribution:', codes);
  state.altana.grantAttribution = codes;
}

// Read the session key back from the account/Keystore.
const { pub } = clients(owner);
const keyHash = keyHashForSessionOrKey(session);
const keys = await getKeys(pub, wallet.address);
const key = await getKey(pub, wallet.address, keyHash);
console.log('keystore key:', JSON.stringify({ ...key, publicKey: key.publicKey.slice(0, 18) + '…' }, (_, v) => typeof v === 'bigint' ? v.toString() : v, 2));
console.log('keystore keys:', keys.keyHashes.length);

const serialized = serializeSession(session);
const sessionPath = path.join(tagged.ROOT, '.keys/altana-session.json');
fs.writeFileSync(sessionPath, JSON.stringify(serialized, null, 2), { mode: 0o600 });

state.altana = {
  ...state.altana,
  walletAddress: wallet.address,
  admin: owner.address,
  sessionPublicKey: session.publicKey,
  sessionKeyId: session.keyId,
  keyHash,
  expiry: session.expiry,
  permissions: JSON.parse(JSON.stringify(session.permissions, (_, v) => typeof v === 'bigint' ? v.toString() : v)),
  grantTx: session.transactionHash,
  grantStatus: session.status,
  grantAttribution: state.altana.grantAttribution || null,
  legs: JSON.parse(JSON.stringify(session.legs, (_, v) => typeof v === 'bigint' ? v.toString() : v)),
  agentIdentity: session.agentIdentity ? JSON.parse(JSON.stringify(session.agentIdentity, (_, v) => typeof v === 'bigint' ? v.toString() : v)) : null,
  keystore: { keyType: key.keyType, expiry: key.expiry, isSuperAdmin: key.isSuperAdmin, keyCount: keys.keyHashes.length },
  grantedAt: new Date().toISOString(),
};
saveState(state);

console.log('\nGRANTED');
console.log(JSON.stringify({ wallet: wallet.address, grantTx: session.transactionHash, keyId: session.keyId, keyHash, expiry: session.expiry }, null, 2));
