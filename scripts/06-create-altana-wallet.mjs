// Create the private-key Altana wallet owned by Ada, fund it with 20 CELO,
// and persist its address. No passkey / WebAuthn path.
import { createClient, CELO, signerFromPrivateKey } from '@altananetwork/sdk';
import { parseEther, formatEther } from 'viem';
import { generatePrivateKey } from 'viem/accounts';
import tagged from './lib/tagged.js';

const { loadKey, account, clients, sendTagged, loadState, saveState, sleep, fs, path } = tagged;
const ownerKey = loadKey('owner');
const signer = signerFromPrivateKey(ownerKey);
const client = createClient({ chains: [CELO], appCode: 'celo_ea3016c702c6' });
const wallet = await client.createWallet({ signer });
console.log('Altana wallet:', wallet.address);

const state = loadState();
state.altana = { ...(state.altana || {}), admin: account('owner').address, walletAddress: wallet.address };
saveState(state);

const owner = account('owner');
const { pub, wallet: ownerWallet } = clients(owner);
const before = await pub.getBalance({ address: wallet.address });
console.log('Altana wallet CELO before:', formatEther(before));
if (before < parseEther('20')) {
  const fund = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: wallet.address,
    data: '0x',
    value: parseEther('20'),
    label: 'fund Altana 20 CELO',
  });
  let after = 0n;
  for (let i = 0; i < 20; i++) {
    after = await pub.getBalance({ address: wallet.address });
    if (after >= parseEther('20')) break;
    await sleep(1000);
  }
  console.log('Altana wallet CELO after:', formatEther(after));
  if (after < parseEther('20')) throw new Error('Altana wallet funding did not land');
  state.altana.fundingTx = fund.hash;
  state.altana.walletCeloAfterFunding = after.toString();
  saveState(state);
  console.log('funding tx:', fund.hash);
} else {
  console.log('already funded');
}

const sessionKeyPath = path.join(tagged.ROOT, '.keys/altana-session.key');
if (!fs.existsSync(sessionKeyPath)) {
  const key = generatePrivateKey();
  fs.writeFileSync(sessionKeyPath, key, { mode: 0o600 });
  console.log('session key created (gitignored)');
}
console.log(JSON.stringify({ walletAddress: wallet.address, fundingTx: state.altana.fundingTx || null }, null, 2));
