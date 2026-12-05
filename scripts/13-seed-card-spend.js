// Seed a prior-month hosting spend so the demo card has 500 cap and only
// 70 remaining. The demo vendor returns 230 cNGN to the Pot first, so the
// Pot ends at 180 cNGN after the seeded 230 cNGN spend.
const { ROOT, account, clients, balanceOf, waitForBalance, sendTagged, loadState, saveState, formatUnits, fs, path } = require('./lib/tagged');
const { encodeFunctionData, parseAbi, stringToHex } = require('viem');
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const POT='0x49a4f397e70f45d5e4dc5b79b0b7fca643fe95f1';
const MEMBER='0x08737edBC879D641B0Fdb687C36125eD6199C9a6';
const VENDOR='0x46e907cf4695797F3e41300Aa9505F797D5Ce962';
const AMOUNT=230_000_000n;
const erc20=parseAbi(['function transfer(address,uint256) returns (bool)']);
const potAbi=JSON.parse(fs.readFileSync(path.join(ROOT,'contracts/Pot.abi.json'),'utf8'));
(async()=>{
 const vendor=account('vendor'), agent=account('agent'); const {pub}=clients(vendor);
 const vendorWallet=clients(vendor).wallet, agentWallet=clients(agent).wallet;
 let potBal=await balanceOf(pub,CNGN,POT); const vendorBal=await balanceOf(pub,CNGN,VENDOR);
 console.log('before Pot',formatUnits(potBal,6),'vendor',formatUnits(vendorBal,6));
 if(vendorBal<AMOUNT) throw new Error('vendor lacks seed funds');
 const transferData=encodeFunctionData({abi:erc20,functionName:'transfer',args:[POT,AMOUNT]});
 const transfer=await sendTagged({account:vendor,pub,wallet:vendorWallet,to:CNGN,data:transferData,label:'vendor seed transfer'});
 potBal=await waitForBalance(pub,CNGN,POT,(b)=>b===180_000_000n+AMOUNT,'Pot seed balance');
 const spendData=encodeFunctionData({abi:potAbi,functionName:'spend',args:[MEMBER,VENDOR,AMOUNT,stringToHex('prior-hosting-seed',{size:32})]});
 const spend=await sendTagged({account:agent,pub,wallet:agentWallet,to:POT,data:spendData,label:'seed spend 230'});
 const potAfter=await waitForBalance(pub,CNGN,POT,(b)=>b===180_000_000n,'Pot after seed');
 const spent=await pub.readContract({address:POT,abi:potAbi,functionName:'spent',args:[MEMBER]});
 const remaining=await pub.readContract({address:POT,abi:potAbi,functionName:'remaining',args:[MEMBER]});
 const state=loadState();state.altana={...state.altana,seedTransferTx:transfer.hash,seedSpendTx:spend.hash,seedAmount:AMOUNT.toString(),potAfterSeed:potAfter.toString(),cardSpentAfterSeed:spent.toString(),cardRemainingAfterSeed:remaining.toString()};saveState(state);
 console.log('after Pot',formatUnits(potAfter,6),'spent',formatUnits(spent,6),'remaining',formatUnits(remaining,6));
 console.log(JSON.stringify({transferTx:transfer.hash,spendTx:spend.hash},null,2));
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
