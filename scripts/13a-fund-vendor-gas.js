const { account, clients, sendTagged, loadState, saveState, sleep } = require('./lib/tagged');
const { parseEther, formatEther } = require('viem');
(async()=>{
 const agent=account('agent'); const vendor='0x46e907cf4695797F3e41300Aa9505F797D5Ce962'; const {pub}=clients(agent); const wallet=clients(agent).wallet;
 const before=await pub.getBalance({address:vendor}); console.log('vendor CELO before',formatEther(before));
 const tx=await sendTagged({account:agent,pub,wallet,to:vendor,data:'0x',value:parseEther('0.2'),label:'fund vendor gas'});
 let after=0n;for(let i=0;i<20;i++){after=await pub.getBalance({address:vendor});if(after>before)break;await sleep(1000)}
 const s=loadState();s.altana={...s.altana,vendorGasTx:tx.hash,vendorCeloAfter:after.toString()};saveState(s);
 console.log('vendor CELO after',formatEther(after),'tx',tx.hash);
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
