const { ROOT, account, clients, sendTagged, loadState, saveState, fs, path, sleep } = require('./lib/tagged');
const { encodeFunctionData, parseEther, formatEther } = require('viem');
const POT='0xdf97446ccb8dd646ee603a5fad685376258606d9';
const MEMBER='0x08737edBC879D641B0Fdb687C36125eD6199C9a6';
const VENDOR='0x46e907cf4695797F3e41300Aa9505F797D5Ce962';
const SELF='0x929Eb2079a5CA73D401C5906A294984Dd924Dc57';
const OLD='0x9EBDEB2b8A0D1cD3aBFcA49D78FFA281DE02Aaf6';
const abi=JSON.parse(fs.readFileSync(path.join(ROOT,'contracts/Pot.abi.json'),'utf8'));
(async()=>{
 const oldAgent=account('agent'), owner=account('owner'); const {pub}=clients(oldAgent); const oldWallet=clients(oldAgent).wallet, ownerWallet=clients(owner).wallet;
 console.log('old',oldAgent.address,'owner',owner.address,'self',SELF);
 if((await pub.getBalance({address:SELF}))<parseEther('1.5')){
  const fund=await sendTagged({account:oldAgent,pub,wallet:oldWallet,to:SELF,data:'0x',value:parseEther('1.5'),label:'fund self agent 1.5'});
  console.log('fund',fund.hash);
  for(let i=0;i<20;i++){if(await pub.getBalance({address:SELF})>=parseEther('1.5'))break;await sleep(1000)}
 }
 const set=await sendTagged({account:owner,pub,wallet:ownerWallet,to:POT,data:encodeFunctionData({abi,functionName:'setAgent',args:[SELF]}),label:'setAgent(self)'});
 let agent='0x0';for(let i=0;i<20;i++){agent=await pub.readContract({address:POT,abi,functionName:'agent'});if(agent.toLowerCase()===SELF.toLowerCase())break;await sleep(1000)}
 console.log('agent()',agent);if(agent.toLowerCase()!==SELF.toLowerCase())throw new Error('agent mismatch');
 const memo=require('viem').stringToHex('old-key-refused',{size:32});
 const refused=await sendTagged({account:oldAgent,pub,wallet:oldWallet,to:POT,data:encodeFunctionData({abi,functionName:'spend',args:[MEMBER,VENDOR,10_000_000n,memo]}),gas:150_000n,expectRevert:true,label:'old key spend'});
 const s=loadState();s.vessel=s.vessel||{};s.vessel.selfAgent={address:SELF,agentId:267,fundTx:null,setAgentTx:set.hash,oldKeyRefusedTx:refused.hash,agentAfter:agent,at:new Date().toISOString()};saveState(s);
 console.log(JSON.stringify({setAgentTx:set.hash,oldKeyRefusedTx:refused.hash,agent},null,2));
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
