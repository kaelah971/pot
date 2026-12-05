// Vessel checkout adapter. One PaymentAdapter pipeline:
// policy.check -> checkout adapter -> receipt. The checkout is a real website
// sign-in through Agent Vault; no card and no credential reaches the agent.
import { chromium, tokensForUrl } from '@agentvault/playwright';
import { SelfAgent } from '@selfxyz/agent-sdk';
import { createPublicClient, http } from 'viem';
import { celo } from 'viem/chains';
import fs from 'fs';

const POT='0xdf97446ccb8dd646ee603a5fad685376258606d9';
const MEMBER='0x08737edBC879D641B0Fdb687C36125eD6199C9a6';
const VENDOR='https://vessel-vendor.vercel.app';
const pc=createPublicClient({chain:celo,transport:http('https://forno.celo.org')});

async function remaining(){return pc.readContract({address:POT,abi:[{type:'function',name:'remaining',stateMutability:'view',inputs:[{name:'member',type:'address'}],outputs:[{name:'',type:'uint256'}]}],functionName:'remaining',args:[MEMBER]});}
async function policyCheck(amount){const left=await remaining(); if(BigInt(amount)>left) throw new Error('OverCap'); return {allowed:true,remaining:left.toString()};}

const checkoutAdapter={
 id:'checkout',
 async quote(req){const p=await policyCheck(req.amount);return {amount:req.amount.toString(),remaining:p.remaining,asset:'cNGN'};},
 async execute(req){
   if(BigInt(req.amount)>0n) await policyCheck(req.amount);
   const log=[];
   const browser=await chromium.launch();
   const page=await browser.newPage();
   try{
     const nav=await page.goto(VENDOR+'/login',{waitUntil:'domcontentloaded'});
     log.push('opened '+nav.url);
     await page.screenshot({path:'../web/public/screens/agentvault-login.png',fullPage:true});
     const {logins}=await tokensForUrl(nav.url+'/login');
     const login=logins[0]; if(!login)throw new Error('no login for vendor');
     log.push('login '+login.label+' tokens '+Object.keys(login.tokens).join(','));
     await page.fill('input[name=username]',login.tokens.username);
     await page.fill('input[name=password]',login.tokens.password);
     await page.click('button[type=submit]');
     await page.waitForSelector('text=Design tool renewed',{timeout:30000});
     const obs=await page.observe();
     await page.screenshot({path:'../web/public/screens/agentvault-after-fill.png',fullPage:true});
     let outcome=null;try{outcome=await browser.outcome()}catch{}
     return {confirmed:true,url:nav.url,login:{label:login.label,website:login.website,tokens:Object.keys(login.tokens)},observe:obs,outcome,log};
   } finally {await browser.close();}
 }
};

const result={};
try{result.policy90=await checkoutAdapter.quote({amount:90000000n});}catch(e){result.policy90={refused:e.message,remaining:(await remaining()).toString()};}
try{result.policy80=await checkoutAdapter.quote({amount:80000000n});}catch(e){result.policy80={refused:e.message};}
try{result.signIn=await checkoutAdapter.execute({amount:80000000n});}catch(e){result.signIn={error:e.message};}

const selfKey=fs.readFileSync('../.keys/self-agent.key','utf8').trim();
const self=new SelfAgent({privateKey:selfKey,network:'mainnet'});
const billBody=JSON.stringify({serviceID:'mtn',serviceCategory:'AIRTIME',network:'MTN',billersCode:'08012345678',nairaAmount:100});
const billRes=await self.fetch('https://pot-delta-sooty.vercel.app/api/agent/bill',{method:'POST',headers:{'content-type':'application/json'},body:billBody});
const bill=await billRes.json();
result.x402={status:billRes.status,upstreamStatus:bill.upstreamStatus,price:bill.price,delivery:bill.delivery};

fs.mkdirSync('../deployments',{recursive:true});fs.writeFileSync('../deployments/agentVault.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({policy90:result.policy90,policy80:result.policy80,signIn:{confirmed:result.signIn?.confirmed,url:result.signIn?.url,login:result.signIn?.login},x402:{status:result.x402.status,price:result.x402.price?.amount,asset:result.x402.price?.asset,delivery:result.x402.delivery}},null,2));
