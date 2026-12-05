// Move the Pot's remaining cNGN and 0.10 USDT into the Altana wallet.
const { ROOT, account, clients, balanceOf, waitForBalance, sendTagged, loadState, saveState, formatUnits, fs, path } = require('./lib/tagged');
const { encodeFunctionData, stringToHex } = require('viem');
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const POT='0x49a4f397e70f45d5e4dc5b79b0b7fca643fe95f1';
const abi=JSON.parse(fs.readFileSync(path.join(ROOT,'contracts/Pot.abi.json'),'utf8'));
const erc20=require('viem').parseAbi(['function transfer(address,uint256) returns (bool)']);
(async()=>{
 const state=loadState(); const altana=state.altana?.walletAddress;
 if(!altana) throw new Error('no Altana wallet');
 const owner=account('owner'), agent=account('agent');
 const {pub}=clients(owner); const ownerWallet=clients(owner).wallet; const agentWallet=clients(agent).wallet;
 const potBal=await balanceOf(pub,CNGN,POT);
 const altBefore=await balanceOf(pub,CNGN,altana);
 const usdtBefore=await balanceOf(pub,USDT,altana);
 console.log('Pot cNGN',formatUnits(potBal,6),'| Altana cNGN',formatUnits(altBefore,6),'| Altana USDT',formatUnits(usdtBefore,6));
 if(potBal<=0n) throw new Error('Pot is empty');

 const setPayeeData=encodeFunctionData({abi,functionName:'setPayee',args:[altana,true]});
 const setPayee=await sendTagged({account:owner,pub,wallet:ownerWallet,to:POT,data:setPayeeData,label:'setPayee(Altana)'});

 const payData=encodeFunctionData({abi,functionName:'pay',args:[altana,potBal,stringToHex('altana-funding',{size:32})]});
 const pay=await sendTagged({account:agent,pub,wallet:agentWallet,to:POT,data:payData,label:'pay(Altana cNGN)'});
 const altAfter=await waitForBalance(pub,CNGN,altana,(b)=>b>=altBefore+potBal,'Altana cNGN');
 const potAfter=await waitForBalance(pub,CNGN,POT,(b)=>b===0n,'Pot empty');

 const usdtAmount=100_000n; // 0.10 USDT
 const transferData=encodeFunctionData({abi:erc20,functionName:'transfer',args:[altana,usdtAmount]});
 const transfer=await sendTagged({account:agent,pub,wallet:agentWallet,to:USDT,data:transferData,label:'transfer 0.10 USDT'});
 const usdtAfter=await waitForBalance(pub,USDT,altana,(b)=>b>=usdtBefore+usdtAmount,'Altana USDT');

 state.altana={...state.altana,potSetPayeeTx:setPayee.hash,potPayCngnTx:pay.hash,cngnAmount:potBal.toString(),usdtTransferTx:transfer.hash,usdtAmount:usdtAmount.toString(),altanaCngnAfter:altAfter.toString(),altanaUsdtAfter:usdtAfter.toString(),potCngnAfter:potAfter.toString(),fundedAt:new Date().toISOString()};
 saveState(state);
 console.log('Altana cNGN',formatUnits(altAfter,6),'USDT',formatUnits(usdtAfter,6),'Pot',formatUnits(potAfter,6));
 console.log(JSON.stringify({setPayee:setPayee.hash,pay:pay.hash,usdtTransfer:transfer.hash},null,2));
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
