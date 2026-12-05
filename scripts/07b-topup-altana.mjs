import { parseEther, formatEther } from 'viem';
import tagged from './lib/tagged.js';
const { account, clients, sendTagged, loadState, saveState, sleep } = tagged;
const agent = account('agent');
const owner = account('owner');
const { pub, wallet } = clients(agent);
const before = await pub.getBalance({ address: owner.address });
const tx = await sendTagged({ account: agent, pub, wallet, to: owner.address, data: '0x', value: parseEther('3'), label: 'top up Altana 3 CELO' });
let after = 0n;
for (let i=0;i<20;i++){ after=await pub.getBalance({address:owner.address}); if(after>=before+parseEther('2.9')) break; await sleep(1000); }
const state=loadState(); state.altana={...(state.altana||{}),topupTx:tx.hash,ownerCeloAfterTopup:after.toString()}; saveState(state);
console.log('owner CELO before/after:',formatEther(before),formatEther(after));
console.log('topup tx:',tx.hash);
