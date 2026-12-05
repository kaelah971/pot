// The Pot owner EOA has a non-zero nonce (8), which breaks the EIP-7702
// authorization nonce for an Altana private-key wallet. Use a fresh Altana
// admin key (still controlled by Ada) with nonce 0, and fund it.
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { parseEther, formatEther } from 'viem';
import tagged from './lib/tagged.js';
const { loadState, saveState, account, clients, sendTagged, sleep, fs, path } = tagged;
const keyPath = path.join(tagged.ROOT, '.keys/altana-admin.key');
let key = fs.existsSync(keyPath) ? fs.readFileSync(keyPath, 'utf8').trim() : null;
if (!key) { key = generatePrivateKey(); fs.writeFileSync(keyPath, key, { mode: 0o600 }); }
const admin = privateKeyToAccount(key);
console.log('Altana admin:', admin.address);
const owner = account('owner');
const { pub, wallet } = clients(owner);
const balance = await pub.getBalance({ address: admin.address });
console.log('admin CELO before:', formatEther(balance));
let fundTx = null;
if (balance < parseEther('23.8')) {
  const amount = parseEther('24');
  const tx = await sendTagged({ account: owner, pub, wallet, to: admin.address, data: '0x', value: amount, label: 'fund Altana admin 24' });
  fundTx = tx.hash;
  for (let i=0;i<20;i++){ if (await pub.getBalance({address:admin.address}) >= parseEther('23.8')) break; await sleep(1000); }
  console.log('admin CELO after:', formatEther(await pub.getBalance({ address: admin.address })));
}
const state=loadState();
state.altana={...(state.altana||{}),admin:admin.address,walletAddress:admin.address,adminFundingTx:fundTx||null,ownerNonceIssue:'owner EOA nonce 8 cannot be used for Altana EIP-7702 auth nonce 0'};
saveState(state);
console.log(JSON.stringify({admin:admin.address,fundTx},null,2));
