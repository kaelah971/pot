const { privateKeyToAccount } = require('viem/accounts');
const fs=require('fs');
const acct=privateKeyToAccount(fs.readFileSync('.keys/agent.key','utf8').trim());
const CELO='0x471ece3750da237f93b8e339c536989b8978a438';
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function firm(amountWei){
  const nonce='0x'+require('crypto').randomBytes(32).toString('hex');
  const issuedAt=Date.now();
  const signature=await acct.signTypedData({
    domain:{name:'Textile Taker Control',version:'1',chainId:42220},
    types:{TakerControl:[{name:'taker',type:'address'},{name:'chainId',type:'uint256'},{name:'nonce',type:'bytes32'},{name:'issuedAt',type:'uint256'}]},
    primaryType:'TakerControl',
    message:{taker:acct.address,chainId:42220n,nonce,issuedAt:BigInt(issuedAt)}
  });
  const r=await fetch('https://api.textilecredit.com/v2/rfq/request',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({chainId:42220,sellToken:CELO,buyToken:USDT,sellAmount:amountWei.toString(),taker:acct.address,takerProof:{nonce,issuedAt,signature}})});
  const j=await r.json();
  return j.data||j;
}
(async()=>{
  for(const amt of [22n,28n,37n]){
    for(let i=0;i<4;i++){
      const d=await firm(amt*10n**18n);
      const got=d.quote?('QUOTE '+Number(d.quote.buyAmount)/1e6+' USD₮'):(d.status+' ('+(d.reason||'')+') quotes='+(d.routing?d.routing.openMarketQuotesReceived:'?'));
      console.log(`${amt} CELO attempt ${i+1}: ${got}`);
      if(d.quote){ fs.writeFileSync('quote.json',JSON.stringify({data:d},null,1)); console.log('  -> saved. spender', d.quote.spender, 'expires', d.quote.expiresAt); return; }
      await sleep(3000);
    }
  }
})();
