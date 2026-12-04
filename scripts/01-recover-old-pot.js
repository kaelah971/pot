// Step 1 of the ownership fix: recover all cNGN from the old Pot.
// The old Pot has owner == agent, so the agent key can set the agent as a
// payee and pay out the remaining payday capacity. Every send is tagged.
const {
  account,
  clients,
  balanceOf,
  waitForBalance,
  sendTagged,
  loadState,
  saveState,
  formatUnits,
  fs,
  path,
  ROOT,
} = require('./lib/tagged');
const { encodeFunctionData, keccak256, stringToHex } = require('viem');

const OLD_POT = '0x584D999a1a635C46318a00C07bE03b09FC41c013';
const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));

(async () => {
  const ag = account('agent');
  const { pub, wallet } = clients(ag);
  const state = loadState();
  state.oldPot = OLD_POT;
  state.agent = ag.address;

  const potBalance = await balanceOf(pub, CNGN, OLD_POT);
  const agentBalance = await balanceOf(pub, CNGN, ag.address);
  const cap = await pub.readContract({ address: OLD_POT, abi, functionName: 'paydayCap' });
  const spent = await pub.readContract({ address: OLD_POT, abi, functionName: 'paydaySpent' });
  const allowed = await pub.readContract({
    address: OLD_POT,
    abi,
    functionName: 'payees',
    args: [ag.address],
  });

  console.log('old Pot cNGN  :', formatUnits(potBalance, 6));
  console.log('agent cNGN    :', formatUnits(agentBalance, 6));
  console.log('payday cap    :', formatUnits(cap, 6), 'spent:', formatUnits(spent, 6));
  console.log('agent payee   :', allowed);

  if (potBalance === 0n) {
    console.log('old Pot already empty; nothing to recover.');
    state.recovery = { ...(state.recovery || {}), alreadyEmpty: true, agentBalanceAfter: agentBalance.toString() };
    saveState(state);
    return;
  }

  if (cap - spent < potBalance) {
    throw new Error(`remaining payday cap ${cap - spent} is less than Pot balance ${potBalance}`);
  }

  if (!allowed) {
    const setPayeeData = encodeFunctionData({
      abi,
      functionName: 'setPayee',
      args: [ag.address, true],
    });
    const setPayee = await sendTagged({
      account: ag,
      pub,
      wallet,
      to: OLD_POT,
      data: setPayeeData,
      label: 'old setPayee(agent)',
    });
    state.recovery = { ...(state.recovery || {}), setPayeeTx: setPayee.hash };
    saveState(state);
  } else {
    console.log('agent is already an allowlisted payee; skipping setPayee.');
  }

  const memo = stringToHex('recover', { size: 32 });
  const payData = encodeFunctionData({
    abi,
    functionName: 'pay',
    args: [ag.address, potBalance, memo],
  });
  const pay = await sendTagged({
    account: ag,
    pub,
    wallet,
    to: OLD_POT,
    data: payData,
    label: 'old pay(recover)',
  });

  const agentAfter = await waitForBalance(
    pub,
    CNGN,
    ag.address,
    (b) => b >= agentBalance + potBalance,
    'agent recovery balance',
  );
  const oldPotAfter = await waitForBalance(pub, CNGN, OLD_POT, (b) => b === 0n, 'old Pot empty');

  state.recovery = {
    ...(state.recovery || {}),
    amount: potBalance.toString(),
    setPayeeTx: state.recovery?.setPayeeTx || null,
    payTx: pay.hash,
    agentBalanceBefore: agentBalance.toString(),
    agentBalanceAfter: agentAfter.toString(),
    oldPotBalanceAfter: oldPotAfter.toString(),
    completedAt: new Date().toISOString(),
  };
  saveState(state);

  console.log('\nrecovered :', formatUnits(potBalance, 6), 'cNGN');
  console.log('agent now :', formatUnits(agentAfter, 6), 'cNGN');
  console.log('old Pot   :', formatUnits(oldPotAfter, 6), 'cNGN');
  console.log(JSON.stringify({ setPayeeTx: state.recovery.setPayeeTx, payTx: pay.hash }, null, 2));
})().catch((err) => {
  console.error('\nrecovery failed:', err.shortMessage || err.message);
  process.exit(1);
});
