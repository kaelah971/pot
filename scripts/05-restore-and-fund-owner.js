// Step 1-2 of the Altana/x402 build: restore the agent, then move 22 CELO
// from the agent to Ada's owner key for Altana's native-CELO registrations.
const {
  ROOT, account, clients, loadState, saveState, sendTagged,
  fs, path, sleep,
} = require('./lib/tagged');
const { encodeFunctionData, formatEther, parseEther } = require('viem');

const POT = '0x49a4f397e70f45d5e4dc5b79b0b7fca643fe95f1';
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));

(async () => {
  const owner = account('owner');
  const agent = account('agent');
  const state = loadState();
  const { pub } = clients(owner);
  const ownerWallet = clients(owner).wallet;
  const agentWallet = clients(agent).wallet;

  console.log('owner:', owner.address, 'agent:', agent.address);
  console.log('owner CELO:', formatEther(await pub.getBalance({ address: owner.address })));
  console.log('agent CELO:', formatEther(await pub.getBalance({ address: agent.address })));

  const setAgentData = encodeFunctionData({
    abi,
    functionName: 'setAgent',
    args: [agent.address],
  });
  const setAgent = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: POT,
    data: setAgentData,
    label: 'setAgent',
  });
  let currentAgent = '0x0';
  for (let i = 0; i < 20; i++) {
    currentAgent = await pub.readContract({ address: POT, abi, functionName: 'agent' });
    if (currentAgent.toLowerCase() === agent.address.toLowerCase()) break;
    await sleep(1000);
  }
  if (currentAgent.toLowerCase() !== agent.address.toLowerCase()) {
    throw new Error(`agent not restored: ${currentAgent}`);
  }
  console.log('agent() after setAgent:', currentAgent);

  const fund = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: owner.address,
    data: '0x',
    value: parseEther('22'),
    label: 'fund owner 22 CELO',
  });
  let ownerAfter = 0n;
  for (let i = 0; i < 20; i++) {
    ownerAfter = await pub.getBalance({ address: owner.address });
    if (ownerAfter >= parseEther('22')) break;
    await sleep(1000);
  }
  console.log('owner CELO after:', formatEther(ownerAfter));
  if (ownerAfter < parseEther('22')) throw new Error('owner funding did not land');

  state.altana = {
    ...(state.altana || {}),
    setAgentTx: setAgent.hash,
    ownerFundingTx: fund.hash,
    ownerFundingCelo: '22',
    ownerBalanceAfterFunding: ownerAfter.toString(),
    agentBalanceAfterFunding: (await pub.getBalance({ address: agent.address })).toString(),
    restoredAt: new Date().toISOString(),
  };
  saveState(state);

  console.log('\nRESTORED + FUNDED');
  console.log(JSON.stringify({ setAgentTx: setAgent.hash, ownerFundingTx: fund.hash }, null, 2));
})().catch((err) => {
  console.error('\nrestore/fund failed:', err.shortMessage || err.message);
  process.exit(1);
});
