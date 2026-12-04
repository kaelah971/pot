// Step 3 of the ownership fix: fund the new Pot and configure Ada's card,
// vendor allowlist, payday cap, and payee. Owner actions from owner.key.
const {
  ROOT,
  account,
  clients,
  balanceOf,
  waitForBalance,
  sleep,
  sendTagged,
  loadState,
  saveState,
  formatUnits,
  fs,
  path,
} = require('./lib/tagged');
const { encodeFunctionData } = require('viem');

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const PAYEE = '0x09455A618c25d8d14Bcc254Ab2d114f41F49328d'; // existing demo payee, not owner/agent
const CARD_CAP = 500n * 1_000_000n; // 500 cNGN
const PAYDAY_CAP = 1_307_299_671n; // 1,307.299671 cNGN
const PERIOD_DAYS = 30;
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));

(async () => {
  const owner = account('owner');
  const agent = account('agent');
  const member = account('member');
  const vendor = account('vendor');
  const state = loadState();
  if (!state.newPot) throw new Error('no new Pot in state; run scripts/02-deploy-new-pot.js first');
  const pot = state.newPot;
  const { pub } = clients(owner);
  const { wallet: ownerWallet } = clients(owner);
  const { wallet: agentWallet } = clients(agent);

  const ownerOnchain = await pub.readContract({ address: pot, abi, functionName: 'owner' });
  const agentOnchain = await pub.readContract({ address: pot, abi, functionName: 'agent' });
  if (ownerOnchain.toLowerCase() !== owner.address.toLowerCase()) throw new Error('owner mismatch');
  if (agentOnchain.toLowerCase() !== agent.address.toLowerCase()) throw new Error('agent mismatch');
  if (ownerOnchain.toLowerCase() === agentOnchain.toLowerCase()) throw new Error('owner == agent');

  console.log('Pot          :', pot);
  console.log('owner        :', ownerOnchain);
  console.log('agent        :', agentOnchain);
  console.log('member       :', member.address);
  console.log('vendor       :', vendor.address);
  console.log('payee        :', PAYEE);

  const potBefore = await balanceOf(pub, CNGN, pot);
  const agentBefore = await balanceOf(pub, CNGN, agent.address);
  console.log('Pot cNGN     :', formatUnits(potBefore, 6));
  console.log('agent cNGN   :', formatUnits(agentBefore, 6));
  if (agentBefore < PAYDAY_CAP) throw new Error('agent does not hold the recovered cNGN');
  if (potBefore !== 0n) throw new Error('new Pot should be empty before funding');

  console.log('\n--- agent: approve + deposit cNGN ---');
  const approveData = encodeFunctionData({
    abi: [
      {
        type: 'function',
        name: 'approve',
        stateMutability: 'nonpayable',
        inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }],
        outputs: [{ name: '', type: 'bool' }],
      },
    ],
    functionName: 'approve',
    args: [pot, PAYDAY_CAP],
  });
  const approve = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: CNGN,
    data: approveData,
    label: 'cNGN approve Pot',
  });

  const depositData = encodeFunctionData({ abi, functionName: 'deposit', args: [PAYDAY_CAP] });
  const deposit = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: depositData,
    label: 'deposit',
  });

  const potFunded = await waitForBalance(pub, CNGN, pot, (b) => b === PAYDAY_CAP, 'Pot funded');
  console.log('Pot cNGN after deposit:', formatUnits(potFunded, 6));

  console.log('\n--- owner: card + vendor + payday ---');
  const cardData = encodeFunctionData({
    abi,
    functionName: 'setCard',
    args: [member.address, CARD_CAP, PERIOD_DAYS],
  });
  const card = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: cardData,
    label: 'setCard(Sam)',
  });

  const vendorData = encodeFunctionData({
    abi,
    functionName: 'setVendor',
    args: [member.address, vendor.address, true],
  });
  const vendorTx = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: vendorData,
    label: 'setVendor(Sam)',
  });

  const capData = encodeFunctionData({
    abi,
    functionName: 'setPaydayCap',
    args: [PAYDAY_CAP, PERIOD_DAYS],
  });
  const cap = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: capData,
    label: 'setPaydayCap',
  });

  const payeeData = encodeFunctionData({
    abi,
    functionName: 'setPayee',
    args: [PAYEE, true],
  });
  const payee = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: payeeData,
    label: 'setPayee(demo)',
  });

  const [cardOnchain, allowed, capOnchain] = await Promise.all([
    pub.readContract({ address: pot, abi, functionName: 'cards', args: [member.address] }),
    pub.readContract({ address: pot, abi, functionName: 'allowed', args: [member.address, vendor.address] }),
    pub.readContract({ address: pot, abi, functionName: 'paydayCap' }),
  ]);
  let payeeOk = false;
  for (let i = 0; i < 20; i++) {
    payeeOk = await pub.readContract({ address: pot, abi, functionName: 'payees', args: [PAYEE] });
    if (payeeOk) break;
    await sleep(1000);
  }
  const potAfter = await waitForBalance(pub, CNGN, pot, (b) => b === PAYDAY_CAP, 'Pot after config');

  const cardCap = Array.isArray(cardOnchain) ? cardOnchain[0] : cardOnchain.cap;
  const cardActive = Array.isArray(cardOnchain) ? cardOnchain[3] : cardOnchain.active;
  console.log('\ncard cap      :', formatUnits(cardCap, 6), 'active:', cardActive);
  console.log('vendor allowed:', allowed);
  console.log('payday cap    :', formatUnits(capOnchain, 6));
  console.log('payee allowed :', payeeOk);
  console.log('Pot cNGN      :', formatUnits(potAfter, 6));

  if (cardCap !== CARD_CAP || !cardActive) throw new Error('card mismatch');
  if (!allowed) throw new Error('vendor not allowed');
  if (capOnchain !== PAYDAY_CAP) throw new Error('payday cap mismatch');
  if (!payeeOk) throw new Error('payee not allowed');
  if (potAfter !== PAYDAY_CAP) throw new Error('Pot balance mismatch');

  state.config = {
    approveTx: approve.hash,
    depositTx: deposit.hash,
    cardTx: card.hash,
    vendorTx: vendorTx.hash,
    paydayCapTx: cap.hash,
    payeeTx: payee.hash,
    member: member.address,
    vendor: vendor.address,
    payee: PAYEE,
    cardCap: CARD_CAP.toString(),
    periodDays: PERIOD_DAYS,
    paydayCap: PAYDAY_CAP.toString(),
    potBalance: potAfter.toString(),
    completedAt: new Date().toISOString(),
  };
  saveState(state);

  console.log('\nCONFIGURED');
  console.log(JSON.stringify(state.config, null, 2));
})().catch((err) => {
  console.error('\nconfigure failed:', err.shortMessage || err.message);
  process.exit(1);
});
