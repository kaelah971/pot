const { privateKeyToAccount } = require('viem/accounts');
const fs=require('fs');
const pk=fs.readFileSync('.keys/agent.key','utf8').trim();
const acct=privateKeyToAccount(pk);
const CELO='0x471ece3750da237f93b8e339c536989b8978a438';
const USDT='0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const SELL=37500000000000000000n; // 37.5 CELO
(async()=>{
  const nonce='0x'+require('crypto').randomBytes(32).toString('hex');
  const issuedAt=Date.now();
  const signature=await acct.signTypedData({
    domain:{name:'Textile Taker Control',version:'1',chainId:42220},
    types:{TakerControl:[{name:'taker',type:'address'},{name:'chainId',type:'uint256'},{name:'nonce',type:'bytes32'},{name:'issuedAt',type:'uint256'}]},
    primaryType:'TakerControl',
    message:{taker:acct.address,chainId:42220n,nonce,issuedAt:BigInt(issuedAt)}
  });
  const r=await fetch('https://api.textilecredit.com/v2/rfq/request',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({chainId:42220,sellToken:CELO,buyToken:USDT,sellAmount:SELL.toString(),taker:acct.address,takerProof:{nonce,issuedAt,signature}})
  });
  const j=await r.json();
  console.log('HTTP',r.status);
  fs.writeFileSync('quote.json',JSON.stringify(j,null,1));
  if(j.error){console.log(JSON.stringify(j.error));return;}
  const d=j.data||{};
  console.log('status   :',d.status);
  console.log('takerPays:',d.quote&&d.quote.takerPays);
  console.log('buyAmount:',d.quote&&d.quote.buyAmount, '(',d.quote&&Number(d.quote.buyAmount)/1e6,'USD₮ )');
  console.log('spender  :',d.quote&&d.quote.spender);
  console.log('expiresAt:',d.quote&&d.quote.expiresAt);
  console.log('swap.to  :',d.transactions&&d.transactions.swap&&d.transactions.swap.to);
  console.log('data len :',d.transactions&&d.transactions.swap&&d.transactions.swap.data.length);
})();
