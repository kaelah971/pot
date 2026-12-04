const { privateKeyToAccount } = require('viem/accounts');
const { createWalletClient, createPublicClient, http, parseAbi, formatUnits } = require('viem');
const { celo } = require('viem/chains');
const fs=require('fs');
const acct=privateKeyToAccount(fs.readFileSync('.keys/agent.key','utf8').trim());
const pub=createPublicClient({chain:celo,transport:http('https://forno.celo.org')});
const wal=createWalletClient({account:acct,chain:celo,transport:http('https://forno.celo.org')});
const CELO='0x471ece3750da237f93b8e339c536989b8978a438';
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const SELL=5n*10n**18n;
const erc20=parseAbi(['function balanceOf(address) view returns (uint256)','function approve(address,uint256) returns (bool)','function allowance(address,address) view returns (uint256)']);

async function firm(){
  const nonce='0x'+require('crypto').randomBytes(32).toString('hex');
  const issuedAt=Date.now();
  const signature=await acct.signTypedData({
    domain:{name:'Textile Taker Control',version:'1',chainId:42220},
    types:{TakerControl:[{name:'taker',type:'address'},{name:'chainId',type:'uint256'},{name:'nonce',type:'bytes32'},{name:'issuedAt',type:'uint256'}]},
    primaryType:'TakerControl',
    message:{taker:acct.address,chainId:42220n,nonce,issuedAt:BigInt(issuedAt)}
  });
  const r=await fetch('https://api.textilecredit.com/v2/rfq/request',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({chainId:42220,sellToken:CELO,buyToken:USDT,sellAmount:SELL.toString(),taker:acct.address,takerProof:{nonce,issuedAt,signature}})});
  const j=await r.json();
  return j.data||j;
}

(async()=>{
  console.log('CELO native :', formatUnits(await pub.getBalance({address:acct.address}),18));
  console.log('CELO erc20  :', formatUnits(await pub.readContract({address:CELO,abi:erc20,functionName:'balanceOf',args:[acct.address]}),18));
  let d=null;
  for(let i=0;i<12;i++){ d=await firm(); console.log('attempt',i+1,d.quote?'QUOTE':(d.status+' '+(d.reason||''))); if(d.quote) break; await new Promise(r=>setTimeout(r,2500)); }
  if(!d||!d.quote){ console.log('no quote after retries'); return; }
  const q=d.quote, tx=d.transactions.swap;
  console.log('\nQUOTE  sell 5 CELO -> buy', Number(q.buyAmount)/1e6, 'USD₮');
  console.log('  takerPays', q.takerPays, '\n  spender  ', q.spender, '\n  swap.to  ', tx.to, '\n  expires  ', q.expiresAt);

  const h1=await wal.writeContract({address:CELO,abi:erc20,functionName:'approve',args:[q.spender,BigInt(q.takerPays)]});
  console.log('\napprove tx:', h1);
  await pub.waitForTransactionReceipt({hash:h1});
  console.log('approved.');

  const before=await pub.readContract({address:USDT,abi:erc20,functionName:'balanceOf',args:[acct.address]});
  const h2=await wal.sendTransaction({to:tx.to,data:tx.data,gas:900000n});
  console.log('swap tx   :', h2);
  const rc=await pub.waitForTransactionReceipt({hash:h2});
  console.log('status    :', rc.status);
  const after=await pub.readContract({address:USDT,abi:erc20,functionName:'balanceOf',args:[acct.address]});
  console.log('USD₮ before/after:', formatUnits(before,6), '->', formatUnits(after,6));
})();
