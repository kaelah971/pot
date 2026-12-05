// Prove the Altana session cap and one-transaction revoke.
// 6a: 10 cNGN execute -> allowed, tagged.
// 6b: 250 cNGN execute -> must fail at the wallet layer (cap 200).
// 6c: revoke the session in one transaction.
// 6d: retry -> must fail.
import {
  createClient, CELO, signerFromPrivateKey, deserializeSession, parseAttribution,
} from '@altananetwork/sdk';
import { encodeFunctionData, parseAbi, formatUnits } from 'viem';
import tagged from './lib/tagged.js';
const { loadKey, loadState, saveState, fs, path } = tagged;
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const X402_PAYEE='0x5df8aE2B963165b735B18Ca86B1ea448d2AA032C';
const erc20=parseAbi(['function transfer(address,uint256) returns (bool)']);
const transferData=(amount)=>encodeFunctionData({abi:erc20,functionName:'transfer',args:[X402_PAYEE,amount]});
const adminKey=loadKey('altana-admin');
const sessionKey=loadKey('altana-session');
const adminSigner=signerFromPrivateKey(adminKey);
const sessionSigner=signerFromPrivateKey(sessionKey);
const serialized=JSON.parse(fs.readFileSync(path.join(tagged.ROOT,'.keys/altana-session.json'),'utf8'));
const session=deserializeSession(serialized,sessionSigner);
const client=createClient({chains:[CELO],appCode:'celo_ea3016c702c6'});
const wallet=await client.createWallet({signer:adminSigner});
const state=loadState();
const proof={};
console.log('wallet:',wallet.address,'session:',session.publicKey.slice(0,18)+'…');

async function tagOf(hash){
  const {pub}=tagged.clients(tagged.account('altana-admin'));
  let tx; for(let i=0;i<20;i++){try{tx=await pub.getTransaction({hash});break}catch{await new Promise(r=>setTimeout(r,1000))}}
  if(!tx) return {codes:null,error:'tx not visible'};
  let codes=[]; try{codes=parseAttribution(tx.input)||[]}catch{}
  return {codes,inputLength:tx.input.length,to:tx.to};
}

// 6a — inside cap.
console.log('\n--- 6a execute 10 cNGN (inside 200 cap) ---');
const res1=await client.execute({session,calls:[{to:CNGN,data:transferData(10_000_000n)}],chainId:42220});
console.log('6a result:',res1.status,res1.transactionHash);
proof.allowed={status:res1.status,tx:res1.transactionHash,tag:res1.transactionHash?await tagOf(res1.transactionHash):null};
state.altana.capProof={...proof};saveState(state);

// 6b — over cap.
console.log('\n--- 6b execute 250 cNGN (over 200 cap) ---');
try {
  const res2=await client.execute({session,calls:[{to:CNGN,data:transferData(250_000_000n)}],chainId:42220});
  console.log('6b UNEXPECTED result:',res2.status,res2.transactionHash);
  proof.overCap={status:res2.status,tx:res2.transactionHash||null,unexpected:true,tag:res2.transactionHash?await tagOf(res2.transactionHash):null};
} catch (err) {
  console.log('6b error:',err.code||'',err.shortMessage||err.message);
  proof.overCap={error:err.code||null,message:err.shortMessage||err.message,tx:err.transactionHash||null};
}
state.altana.capProof={...proof};saveState(state);

// 6c — revoke.
console.log('\n--- 6c revoke session ---');
const revoke=await client.revokeSession({wallet,signer:adminSigner,session});
console.log('6c result:',revoke.status,revoke.transactionHash);
proof.revoke={status:revoke.status,tx:revoke.transactionHash||null,keyId:revoke.keyId,legs:JSON.parse(JSON.stringify(revoke.legs,(_,v)=>typeof v==='bigint'?v.toString():v)),tag:revoke.transactionHash?await tagOf(revoke.transactionHash):null};
state.altana.capProof={...proof};saveState(state);

// 6d — retry after revoke.
console.log('\n--- 6d execute after revoke ---');
try {
  const res3=await client.execute({session,calls:[{to:CNGN,data:transferData(10_000_000n)}],chainId:42220});
  console.log('6d UNEXPECTED result:',res3.status,res3.transactionHash);
  proof.afterRevoke={status:res3.status,tx:res3.transactionHash||null,unexpected:true};
} catch (err) {
  console.log('6d error:',err.code||'',err.shortMessage||err.message);
  proof.afterRevoke={error:err.code||null,message:err.shortMessage||err.message,tx:err.transactionHash||null};
}
state.altana.capProof={...proof,completedAt:new Date().toISOString()};saveState(state);
console.log('\nPROOF:',JSON.stringify(proof,null,2));
