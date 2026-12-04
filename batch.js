const { privateKeyToAccount } = require('viem/accounts');
const { createWalletClient, createPublicClient, http, parseAbi, formatUnits, formatEther } = require('viem');
const { celo } = require('viem/chains');
const fs=require('fs');
const acct=privateKeyToAccount(fs.readFileSync('.keys/agent.key','utf8').trim());
const pub=createPublicClient({chain:celo,transport:http('https://forno.celo.org')});
const wal=createWalletClient({account:acct,chain:celo,transport:http('https://forno.celo.org')});
const CELO='0x471ece3750da237f93b8e339c536989b8978a438';
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const erc20=parseAbi(['function balanceOf(address) view returns (uint256)','function approve(address,uint256) returns (bool)']);
const sleep=m=>new Promise(r=>setTimeout(r,m));
const usdtBal=()=>pub.readContract({address:USDT,abi:erc20,functionName:'balanceOf',args:[acct.address]});

async function firm(wei){
  const nonce='0x'+require('crypto').randomBytes(32).toString('hex');
  const issuedAt=Date.now();
  const signature=await acct.signTypedData({
    domain:{name:'Textile Taker Control',version:'1',chainId:42220},
    types:{TakerControl:[{name:'taker',type:'address'},{name:'chainId',type:'uint256'},{name:'nonce',type:'bytes32'},{name:'issuedAt',type:'uint256'}]},
    primaryType:'TakerControl',
    message:{taker:acct.address,chainId:42220n,nonce,issuedAt:BigInt(issuedAt)}
  });
  const r=await fetch('https://api.textilecredit.com/v2/rfq/request',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({chainId:42220,sellToken:CELO,buyToken:USDT,sellAmount:wei.toString(),taker:acct.address,takerProof:{nonce,issuedAt,signature}})});
  const j=await r.json(); return j.data||j;
}

(async()=>{
  const target=1050000n; // 1.05 USD₮
  for(let round=1; round<=4; round++){
    let bal=await usdtBal();
    console.log(`\n-- round ${round} | USD₮ ${formatUnits(bal,6)} | CELO ${formatEther(await pub.getBalance({address:acct.address}))}`);
    if(bal>=target){ console.log('target reached'); break; }
    const wei=5n*10n**18n;
    let d=null;
    for(let i=0;i<15;i++){ d=await firm(wei); if(d.quote) break; await sleep(2500); }
    if(!d||!d.quote){ console.log('  no quote, skipping round'); continue; }
    const q=d.quote, tx=d.transactions.swap;
    console.log(`  quote: 5 CELO -> ${Number(q.buyAmount)/1e6} USD₮ (exp ${q.expiresAt})`);
    const h1=await wal.writeContract({address:CELO,abi:erc20,functionName:'approve',args:[q.spender,BigInt(q.takerPays)]});
    await pub.waitForTransactionReceipt({hash:h1});
    const h2=await wal.sendTransaction({to:tx.to,data:tx.data,gas:900000n});
    const rc=await pub.waitForTransactionReceipt({hash:h2});
    await sleep(3000);
    console.log(`  swap ${h2} status=${rc.status}`);
  }
  // final, with a fresh node read
  await sleep(2000);
  console.log('\nFINAL  CELO:',formatEther(await pub.getBalance({address:acct.address})));
  console.log('FINAL  USD₮:',formatUnits(await usdtBal(),6));
})();
