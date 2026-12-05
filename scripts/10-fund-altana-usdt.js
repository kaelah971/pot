const { ROOT, account, clients, balanceOf, waitForBalance, sendTagged, loadState, saveState, formatUnits, fs, path } = require('./lib/tagged');
const { encodeFunctionData, parseAbi } = require('viem');
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const erc20=parseAbi(['function transfer(address,uint256) returns (bool)']);
(async()=>{
 const state=loadState(); const altana=state.altana.walletAddress; const agent=account('agent'); const {pub}=clients(agent); const wallet=clients(agent).wallet;
 const before=await balanceOf(pub,USDT,altana); const amount=80_000n; // 0.08 USDT
 const data=encodeFunctionData({abi:erc20,functionName:'transfer',args:[altana,amount]});
 const tx=await sendTagged({account:agent,pub,wallet,to:USDT,data,label:'fund Altana 0.08 USDT'});
 const after=await waitForBalance(pub,USDT,altana,(b)=>b>=before+amount,'Altana USDT topup');
 state.altana={...state.altana,usdtTopupTx:tx.hash,usdtTopupAmount:amount.toString(),altanaUsdtAfterTopup:after.toString()}; saveState(state);
 console.log('Altana USDT',formatUnits(after,6),'tx',tx.hash);
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
