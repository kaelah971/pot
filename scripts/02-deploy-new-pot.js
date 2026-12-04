// Step 2 of the ownership fix: create a new Pot whose owner is Ada and whose
// agent is the existing agent wallet. The deploy is sent by the owner key.
const {
  ROOT,
  account,
  clients,
  balanceOf,
  loadState,
  saveState,
  sendTagged,
  formatUnits,
  fs,
  path,
  sleep,
} = require('./lib/tagged');
const {
  encodeAbiParameters,
  formatEther,
  parseEther,
} = require('viem');

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const OLD_POT = '0x584D999a1a635C46318a00C07bE03b09FC41c013';
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const bytecodeRaw = fs.readFileSync(path.join(ROOT, 'contracts/Pot.bin'), 'utf8').trim();
const bytecode = bytecodeRaw.startsWith('0x') ? bytecodeRaw : `0x${bytecodeRaw}`;

async function readWithRetry(pub, address, functionName, args = []) {
  let last;
  for (let i = 0; i < 15; i++) {
    try {
      return await pub.readContract({ address, abi, functionName, args });
    } catch (e) {
      last = e;
      await sleep(1000);
    }
  }
  throw last;
}

(async () => {
  const owner = account('owner');
  const agent = account('agent');
  const state = loadState();
  state.owner = owner.address;
  state.member = account('member').address;
  state.vendor = account('vendor').address;

  if (state.newPot) {
    console.log('new Pot already recorded:', state.newPot);
    return;
  }

  const { pub, wallet: ownerWallet } = clients(owner);
  const { pub: agentPub } = clients(agent);
  const ownerCelo = await pub.getBalance({ address: owner.address });
  const agentCelo = await pub.getBalance({ address: agent.address });
  const oldPotBalance = await balanceOf(pub, CNGN, OLD_POT);
  const agentCngn = await balanceOf(agentPub, CNGN, agent.address);

  console.log('owner        :', owner.address);
  console.log('agent        :', agent.address);
  console.log('owner CELO   :', formatEther(ownerCelo));
  console.log('agent CELO   :', formatEther(agentCelo));
  console.log('old Pot cNGN :', formatUnits(oldPotBalance, 6));
  console.log('agent cNGN   :', formatUnits(agentCngn, 6));
  console.log('tag          :', require('./lib/tagged').TAG);

  if (oldPotBalance !== 0n) {
    throw new Error('old Pot is not empty; run scripts/01-recover-old-pot.js first');
  }
  if (agentCngn < 1_307_299_671n) {
    throw new Error(`agent does not hold the recovered cNGN (${agentCngn})`);
  }

  if (ownerCelo < parseEther('0.5')) {
    const fund = await sendTagged({
      account: agent,
      pub: agentPub,
      wallet: clients(agent).wallet,
      to: owner.address,
      data: '0x',
      value: parseEther('0.8'),
      label: 'fund owner (CELO)',
    });
    state.deployment = { ...(state.deployment || {}), ownerFundingTx: fund.hash };
    saveState(state);
    let after = 0n;
    for (let i = 0; i < 15; i++) {
      after = await pub.getBalance({ address: owner.address });
      if (after >= parseEther('0.5')) break;
      await sleep(1000);
    }
    console.log('owner CELO after funding:', formatEther(after));
    if (after < parseEther('0.5')) throw new Error('owner funding did not land');
  } else {
    console.log('owner already has gas; skipping funding.');
  }

  const constructorArgs = encodeAbiParameters(
    [{ type: 'address' }, { type: 'address' }],
    [CNGN, agent.address],
  );
  const deployData = `${bytecode}${constructorArgs.slice(2)}`;
  const deploy = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    data: deployData,
    label: 'deploy Pot (Ada owner)',
  });

  const newPot = deploy.receipt.contractAddress;
  if (!newPot) throw new Error('deployment receipt has no contractAddress');
  console.log('\nnew Pot      :', newPot);
  console.log('deploy tx    :', deploy.hash);

  const ownerOnchain = await readWithRetry(pub, newPot, 'owner');
  const agentOnchain = await readWithRetry(pub, newPot, 'agent');
  const tokenOnchain = await readWithRetry(pub, newPot, 'token');
  console.log('owner()      :', ownerOnchain);
  console.log('agent()      :', agentOnchain);
  console.log('token()      :', tokenOnchain);

  if (ownerOnchain.toLowerCase() !== owner.address.toLowerCase()) throw new Error('owner mismatch');
  if (agentOnchain.toLowerCase() !== agent.address.toLowerCase()) throw new Error('agent mismatch');
  if (ownerOnchain.toLowerCase() === agentOnchain.toLowerCase()) throw new Error('owner == agent');
  if (tokenOnchain.toLowerCase() !== CNGN.toLowerCase()) throw new Error('token mismatch');

  state.newPot = newPot;
  state.deployment = {
    ...(state.deployment || {}),
    address: newPot,
    owner: ownerOnchain,
    agent: agentOnchain,
    token: tokenOnchain,
    deployTx: deploy.hash,
    blockNumber: Number(deploy.receipt.blockNumber),
    gasUsed: Number(deploy.receipt.gasUsed),
    completedAt: new Date().toISOString(),
  };
  saveState(state);

  console.log('\nASSERTED: owner != agent');
  console.log(JSON.stringify({ newPot, deployTx: deploy.hash, owner: ownerOnchain, agent: agentOnchain }, null, 2));
})().catch((err) => {
  console.error('\ndeploy failed:', err.shortMessage || err.message);
  process.exit(1);
});
