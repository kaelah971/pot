// Move 180 cNGN from the Altana wallet back into the Pot.
// The Altana session is revoked; use the admin key (super-admin) and a single
// execute with approve(Pot) + Pot.deposit(180 cNGN).
import { createClient, CELO, signerFromPrivateKey, parseAttribution } from '@altananetwork/sdk';
import { encodeFunctionData, parseAbi, formatUnits } from 'viem';
import tagged from './lib/tagged.js';
const { loadKey, account, clients, balanceOf, waitForBalance, loadState, saveState, fs, path } = tagged;
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const POT='0x49a4f397e70f45d5e4dc5b79b0b7fca643fe95f1';
const AMOUNT=180_000_000n;
const erc20=parseAbi(['function approve(address,uint256) returns (bool)']);
const potAbi=JSON.parse(fs.readFileSync(path.join(tagged.ROOT,'contracts/Pot.abi.json'),'utf8'));
const adminKey=loadKey('altana-admin');
const adminSigner=signerFromPrivateKey(adminKey);
const client=createClient({chains:[CELO],appCode:'celo_ea3016c702c6'});
const wallet=await client.createWallet({signer:adminSigner});
const {pub}=clients(account('altana-admin'));
const before=await balanceOf(pub,CNGN,wallet.address); const potBefore=await balanceOf(pub,CNGN,POT);
console.log('Altana cNGN:',formatUnits(before,6),'Pot:',formatUnits(potBefore,6));
if(before<AMOUNT) throw new Error('Altana wallet does not hold 180 cNGN');
const calls=[
 {to:CNGN,data:encodeFunctionData({abi:erc20,functionName:'approve',args:[POT,AMOUNT]})},
 {to:POT,data:encodeFunctionData({abi:potAbi,functionName:'deposit',args:[AMOUNT]})},
];
const res=await client.execute({wallet,signer:adminSigner,calls,chainId:42220});
console.log('restore:',res.status,res.transactionHash);
const potAfter=await waitForBalance(pub,CNGN,POT,(b)=>b===potBefore+AMOUNT,'Pot restore');
const altAfter=await waitForBalance(pub,CNGN,wallet.address,(b)=>b===before-AMOUNT,'Altana after restore');
let codes=[];let tx;for(let i=0;i<20;i++){try{tx=await pub.getTransaction({hash:res.transactionHash});break}catch{await new Promise(r=>setTimeout(r,1000))}}
try{codes=parseAttribution(tx?.input||'0x')||[]}catch{}
const state=loadState();state.altana={...state.altana,restorePotTx:res.transactionHash,restorePotAmount:AMOUNT.toString(),restorePotBalance:potAfter.toString(),restoreAltanaBalance:altAfter.toString(),restoreAttribution:codes,restoredPotAt:new Date().toISOString()};saveState(state);
console.log('Pot after:',formatUnits(potAfter,6),'Altana after:',formatUnits(altAfter,6),'tags:',codes);
if(potAfter!==AMOUNT) throw new Error('Pot balance mismatch');
