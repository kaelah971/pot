const { ROOT, account, clients, balanceOf, waitForBalance, sendTagged, loadState, saveState, formatUnits, fs, path } = require('./lib/tagged');
const { encodeFunctionData, parseAbi } = require('viem');
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const MEMBER='0x08737edBC879D641B0Fdb687C36125eD6199C9a6';
const VENDOR='0x46e907cf4695797F3e41300Aa9505F797D5Ce962';
const PAYEE='0x09455A618c25d8d14Bcc254Ab2d114f41F49328d';
const FUND=220_000_000n; // 200 requested + 20 reserve so pot >= card remaining after payday
const CARD=100_000_000n, PAYDAY_CAP=200_000_000n, DAYS=30;
const erc20=parseAbi(['function approve(address,uint256) returns (bool)']);
const potAbi=JSON.parse(fs.readFileSync(path.join(ROOT,'contracts/Pot.abi.json'),'utf8'));
(async()=>{
 const s=loadState();const pot=s.vessel?.pot;if(!pot)throw new Error('no vessel pot');
 const owner=account('owner'),vendor=account('vendor');const {pub}=clients(owner);const ownerWallet=clients(owner).wallet,vendorWallet=clients(vendor).wallet;
 console.log('pot before',formatUnits(await balanceOf(pub,CNGN,pot),6),'vendor',formatUnits(await balanceOf(pub,CNGN,VENDOR),6));
 if(await balanceOf(pub,CNGN,pot)!==0n)throw new Error('pot not empty');
 const approve=await sendTagged({account:vendor,pub,wallet:vendorWallet,to:CNGN,data:encodeFunctionData({abi:erc20,functionName:'approve',args:[pot,FUND]}),label:'vendor approve 220'});
 const deposit=await sendTagged({account:vendor,pub,wallet:vendorWallet,to:pot,data:encodeFunctionData({abi:potAbi,functionName:'deposit',args:[FUND]}),label:'vendor deposit 220'});
 await waitForBalance(pub,CNGN,pot,(b)=>b===FUND,'Vessel funded');
 const card=await sendTagged({account:owner,pub,wallet:ownerWallet,to:pot,data:encodeFunctionData({abi:potAbi,functionName:'setCard',args:[MEMBER,CARD,DAYS]}),label:'setCard 100'});
 const vendorTx=await sendTagged({account:owner,pub,wallet:ownerWallet,to:pot,data:encodeFunctionData({abi:potAbi,functionName:'setVendor',args:[MEMBER,VENDOR,true]}),label:'setVendor'});
 const cap=await sendTagged({account:owner,pub,wallet:ownerWallet,to:pot,data:encodeFunctionData({abi:potAbi,functionName:'setPaydayCap',args:[PAYDAY_CAP,DAYS]}),label:'setPaydayCap 200'});
 const payee=await sendTagged({account:owner,pub,wallet:ownerWallet,to:pot,data:encodeFunctionData({abi:potAbi,functionName:'setPayee',args:[PAYEE,true]}),label:'setPayee'});
 const [bal,cardRaw,allowed,capRaw,payeeOk]=await Promise.all([balanceOf(pub,CNGN,pot),pub.readContract({address:pot,abi:potAbi,functionName:'cards',args:[MEMBER]}),pub.readContract({address:pot,abi:potAbi,functionName:'allowed',args:[MEMBER,VENDOR]}),pub.readContract({address:pot,abi:potAbi,functionName:'paydayCap'}),pub.readContract({address:pot,abi:potAbi,functionName:'payees',args:[PAYEE]})]);
 const c=cardRaw;const capVal=Array.isArray(c)?c[0]:c.cap;
 console.log('pot',formatUnits(bal,6),'card',formatUnits(capVal,6),'vendor',allowed,'paydayCap',formatUnits(capRaw,6),'payee',payeeOk);
 if(bal!==FUND||capVal!==CARD||!allowed||capRaw!==PAYDAY_CAP||!payeeOk)throw new Error('config mismatch');
 s.vessel={...s.vessel,fundTx:deposit.hash,fundApproveTx:approve.hash,fundedAmount:FUND.toString(),cardTx:card.hash,vendorTx:vendorTx.hash,paydayCapTx:cap.hash,payeeTx:payee.hash,configuredAt:new Date().toISOString()};saveState(s);
 console.log(JSON.stringify({pot,deposit:deposit.hash,card:card.hash,vendor:vendorTx.hash,cap:cap.hash,payee:payee.hash},null,2));
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
