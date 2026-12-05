// Deploy Vessel's clean Pot #3 from Ada's owner key. The contract keeps the
// name Pot; Vessel is the product.
const { ROOT, account, clients, loadState, saveState, sendTagged, fs, path, sleep } = require('./lib/tagged');
const { encodeAbiParameters, formatEther } = require('viem');
const CNGN='0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const abi=JSON.parse(fs.readFileSync(path.join(ROOT,'contracts/Pot.abi.json'),'utf8'));
const bytecodeRaw=fs.readFileSync(path.join(ROOT,'contracts/Pot.bin'),'utf8').trim();
const bytecode=bytecodeRaw.startsWith('0x')?bytecodeRaw:`0x${bytecodeRaw}`;
(async()=>{
 const owner=account('owner'), agent=account('agent'); const {pub}=clients(owner); const ownerWallet=clients(owner).wallet;
 console.log('owner CELO',formatEther(await pub.getBalance({address:owner.address})));
 const args=encodeAbiParameters([{type:'address'},{type:'address'}],[CNGN,agent.address]);
 const data=`${bytecode}${args.slice(2)}`;
 const deploy=await sendTagged({account:owner,pub,wallet:ownerWallet,data,label:'deploy Vessel Pot #3'});
 const pot=deploy.receipt.contractAddress;
 if(!pot) throw new Error('no contract address');
 let onchainOwner,onchainAgent,onchainToken;
 for(let i=0;i<20;i++){try{onchainOwner=await pub.readContract({address:pot,abi,functionName:'owner'});onchainAgent=await pub.readContract({address:pot,abi,functionName:'agent'});onchainToken=await pub.readContract({address:pot,abi,functionName:'token'});if(onchainOwner&&onchainAgent)break}catch{}await sleep(1000)}
 console.log('Vessel Pot #3:',pot,'owner',onchainOwner,'agent',onchainAgent,'token',onchainToken);
 if(onchainOwner.toLowerCase()!==owner.address.toLowerCase())throw new Error('owner mismatch');
 if(onchainAgent.toLowerCase()!==agent.address.toLowerCase())throw new Error('agent mismatch');
 if(onchainOwner.toLowerCase()===onchainAgent.toLowerCase())throw new Error('owner == agent');
 const s=loadState();s.vessel={pot,owner:onchainOwner,agent:onchainAgent,deployTx:deploy.hash,blockNumber:Number(deploy.receipt.blockNumber)};saveState(s);
 console.log(JSON.stringify({pot,deployTx:deploy.hash},null,2));
})().catch(e=>{console.error(e.shortMessage||e.message);process.exit(1)});
