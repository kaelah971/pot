// Step 4 of the ownership fix: prove the policy, the owner boundary, and
// revocation on the new Pot. Four intentional reverts are mined and recorded.
const {
  ROOT,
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
  withTag,
  readTag,
} = require('./lib/tagged');
const {
  decodeErrorResult,
  encodeFunctionData,
  parseEventLogs,
  stringToHex,
} = require('viem');

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const UNIT = 1_000_000n; // cNGN 6 decimals
const ALLOWED = 200n * UNIT;
const OVER_CAP = 900n * UNIT;
const REVOKED = 10n * UNIT;

const memo = (text) => stringToHex(text, { size: 32 });

async function captureRevert(pub, account, to, data) {
  const tagged = withTag(data);
  try {
    await pub.call({ account: account.address, to, data: tagged });
    return null;
  } catch (err) {
    const raw = err.data || err.cause?.data || err.cause?.cause?.data;
    if (raw && /^0x[0-9a-fA-F]+$/.test(raw)) {
      try {
        const decoded = decodeErrorResult({ abi, data: raw });
        return decoded.errorName;
      } catch (_) {
        // fall through to the RPC message
      }
    }
    return err.shortMessage || err.message || 'reverted';
  }
}

(async () => {
  const owner = account('owner');
  const agent = account('agent');
  const member = account('member');
  const vendor = account('vendor');
  const state = loadState();
  if (!state.newPot) throw new Error('no new Pot in state; run scripts/02-deploy-new-pot.js first');
  if (!state.config) throw new Error('new Pot is not configured; run scripts/03-configure-new-pot.js first');
  const pot = state.newPot;
  const { pub } = clients(owner);
  const { wallet: ownerWallet } = clients(owner);
  const { wallet: agentWallet } = clients(agent);

  const ownerOnchain = await pub.readContract({ address: pot, abi, functionName: 'owner' });
  const agentOnchain = await pub.readContract({ address: pot, abi, functionName: 'agent' });
  if (ownerOnchain.toLowerCase() !== owner.address.toLowerCase()) throw new Error('owner mismatch');
  if (agentOnchain.toLowerCase() !== agent.address.toLowerCase()) throw new Error('agent mismatch');
  if (ownerOnchain.toLowerCase() === agentOnchain.toLowerCase()) throw new Error('owner == agent');

  let potBalance = await balanceOf(pub, CNGN, pot);
  let vendorBalance = await balanceOf(pub, CNGN, vendor.address);
  const initialPot = potBalance;
  console.log('Pot          :', pot);
  console.log('owner        :', ownerOnchain);
  console.log('agent        :', agentOnchain);
  console.log('member       :', member.address);
  console.log('vendor       :', vendor.address);
  console.log('Pot cNGN     :', formatUnits(potBalance, 6));
  console.log('vendor cNGN  :', formatUnits(vendorBalance, 6));

  if (potBalance !== 1_307_299_671n) throw new Error('unexpected Pot balance before proof');

  // 5a — allowed spend.
  console.log('\n--- 5a allowed spend 200 cNGN ---');
  const spend200Data = encodeFunctionData({
    abi,
    functionName: 'spend',
    args: [member.address, vendor.address, ALLOWED, memo('step5a-allowed')],
  });
  const spend200 = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: spend200Data,
    label: 'spend 200 (allowed)',
  });
  const spentEvents = parseEventLogs({ abi, eventName: 'Spent', logs: spend200.receipt.logs });
  if (!spentEvents.length) throw new Error('Spent event missing');
  potBalance = await waitForBalance(pub, CNGN, pot, (b) => b === initialPot - ALLOWED, 'Pot after allowed spend');
  vendorBalance = await waitForBalance(pub, CNGN, vendor.address, (b) => b === ALLOWED, 'vendor after allowed spend');
  console.log('  event:', spentEvents[0].args.member, spentEvents[0].args.to, spentEvents[0].args.amount);

  // 5b — over cap must revert; no funds move.
  console.log('\n--- 5b over-cap spend 900 cNGN (must revert) ---');
  const spend900Data = encodeFunctionData({
    abi,
    functionName: 'spend',
    args: [member.address, vendor.address, OVER_CAP, memo('step5b-overcap')],
  });
  const overCapReason = await captureRevert(pub, agent, pot, spend900Data);
  console.log('  eth_call reason:', overCapReason);
  const potBeforeRefusal = potBalance;
  const vendorBeforeRefusal = vendorBalance;
  const overCap = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: spend900Data,
    gas: 250_000n,
    expectRevert: true,
    label: 'spend 900 (OverCap)',
  });
  const potAfterOverCap = await waitForBalance(pub, CNGN, pot, (b) => b === potBeforeRefusal, 'Pot after OverCap');
  const vendorAfterOverCap = await waitForBalance(
    pub,
    CNGN,
    vendor.address,
    (b) => b === vendorBeforeRefusal,
    'vendor after OverCap',
  );
  if (overCapReason !== 'OverCap') throw new Error(`expected OverCap, got ${overCapReason}`);

  // 5c — file the request.
  console.log('\n--- 5c requestSpend 900 cNGN ---');
  const requestData = encodeFunctionData({
    abi,
    functionName: 'requestSpend',
    args: [member.address, vendor.address, OVER_CAP, memo('step5c-refused')],
  });
  const request = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: requestData,
    label: 'requestSpend 900',
  });
  const requested = parseEventLogs({ abi, eventName: 'ApprovalRequested', logs: request.receipt.logs });
  if (!requested.length) throw new Error('ApprovalRequested event missing');
  const requestId = requested[0].args.id;
  console.log('  request id:', requestId);

  // 5d — agent must not approve its own request.
  console.log('\n--- 5d agent approve (must revert NotOwner) ---');
  const approveData = encodeFunctionData({ abi, functionName: 'approve', args: [requestId] });
  const agentApproveReason = await captureRevert(pub, agent, pot, approveData);
  console.log('  eth_call reason:', agentApproveReason);
  const agentApprove = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: approveData,
    gas: 150_000n,
    expectRevert: true,
    label: 'agent approve (NotOwner)',
  });
  if (agentApproveReason !== 'NotOwner') throw new Error(`expected NotOwner, got ${agentApproveReason}`);

  // 5e — owner approves.
  console.log('\n--- 5e owner approve ---');
  const approve = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: approveData,
    label: 'owner approve',
  });

  // 5f — agent retries once; funds move.
  console.log('\n--- 5f retry once ---');
  const retryData = encodeFunctionData({ abi, functionName: 'retry', args: [requestId] });
  const retry = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: retryData,
    label: 'retry once',
  });
  const potAfterRetry = await waitForBalance(
    pub,
    CNGN,
    pot,
    (b) => b === potAfterOverCap - OVER_CAP,
    'Pot after retry',
  );
  const vendorAfterRetry = await waitForBalance(
    pub,
    CNGN,
    vendor.address,
    (b) => b === vendorAfterOverCap + OVER_CAP,
    'vendor after retry',
  );
  console.log('  Pot:', formatUnits(potAfterRetry, 6), 'vendor:', formatUnits(vendorAfterRetry, 6));

  // 5g — second retry must revert RequestExecuted.
  console.log('\n--- 5g retry twice (must revert RequestExecuted) ---');
  const retryTwiceReason = await captureRevert(pub, agent, pot, retryData);
  console.log('  eth_call reason:', retryTwiceReason);
  const retryTwice = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: retryData,
    gas: 150_000n,
    expectRevert: true,
    label: 'retry twice',
  });
  if (retryTwiceReason !== 'RequestExecuted') throw new Error(`expected RequestExecuted, got ${retryTwiceReason}`);

  // 5h — owner revokes.
  console.log('\n--- 5h revoke agent ---');
  const revokeData = encodeFunctionData({ abi, functionName: 'revokeAgent' });
  const revoke = await sendTagged({
    account: owner,
    pub,
    wallet: ownerWallet,
    to: pot,
    data: revokeData,
    label: 'revokeAgent',
  });
  const agentAfterRevoke = await pub.readContract({ address: pot, abi, functionName: 'agent' });
  if (agentAfterRevoke.toLowerCase() !== '0x0000000000000000000000000000000000000000') {
    throw new Error('agent not revoked');
  }

  // 5i — revoked agent must not spend.
  console.log('\n--- 5i spend after revoke (must revert NotAgent) ---');
  const spend10Data = encodeFunctionData({
    abi,
    functionName: 'spend',
    args: [member.address, vendor.address, REVOKED, memo('step5i-revoked')],
  });
  const revokedReason = await captureRevert(pub, agent, pot, spend10Data);
  console.log('  eth_call reason:', revokedReason);
  const potBeforeRevokedSpend = await balanceOf(pub, CNGN, pot);
  const vendorBeforeRevokedSpend = await balanceOf(pub, CNGN, vendor.address);
  const revokedSpend = await sendTagged({
    account: agent,
    pub,
    wallet: agentWallet,
    to: pot,
    data: spend10Data,
    gas: 150_000n,
    expectRevert: true,
    label: 'spend after revoke',
  });
  if (revokedReason !== 'NotAgent') throw new Error(`expected NotAgent, got ${revokedReason}`);
  const potFinal = await waitForBalance(pub, CNGN, pot, (b) => b === potBeforeRevokedSpend, 'Pot final');
  const vendorFinal = await waitForBalance(
    pub,
    CNGN,
    vendor.address,
    (b) => b === vendorBeforeRevokedSpend,
    'vendor final',
  );

  console.log('\nFINAL');
  console.log('owner        :', ownerOnchain);
  console.log('agent        :', agentAfterRevoke);
  console.log('Pot cNGN     :', formatUnits(potFinal, 6));
  console.log('vendor cNGN  :', formatUnits(vendorFinal, 6));
  console.log('all four reverts mined and tagged:', [overCap.hash, agentApprove.hash, retryTwice.hash, revokedSpend.hash].join(', '));

  state.refusal = {
    completedAt: new Date().toISOString(),
    owner: ownerOnchain,
    agentBeforeRevoke: agentOnchain,
    agentAfterRevoke,
    potInitial: initialPot.toString(),
    potFinal: potFinal.toString(),
    vendorFinal: vendorFinal.toString(),
    allowedSpend: {
      tx: spend200.hash,
      amount: ALLOWED.toString(),
      spentEvent: true,
      potAfter: (initialPot - ALLOWED).toString(),
      vendorAfter: ALLOWED.toString(),
    },
    overCap: {
      tx: overCap.hash,
      revert: overCapReason,
      callRevert: overCapReason,
      potAfter: potAfterOverCap.toString(),
      vendorAfter: vendorAfterOverCap.toString(),
      fundsUnchanged: true,
    },
    request: { tx: request.hash, id: requestId, amount: OVER_CAP.toString() },
    agentApprove: {
      tx: agentApprove.hash,
      revert: agentApproveReason,
      callRevert: agentApproveReason,
    },
    ownerApprove: { tx: approve.hash, id: requestId },
    retry: {
      tx: retry.hash,
      potAfter: potAfterRetry.toString(),
      vendorAfter: vendorAfterRetry.toString(),
    },
    retryTwice: {
      tx: retryTwice.hash,
      revert: retryTwiceReason,
      callRevert: retryTwiceReason,
    },
    revoke: { tx: revoke.hash },
    revokedSpend: {
      tx: revokedSpend.hash,
      revert: revokedReason,
      callRevert: revokedReason,
      potAfter: potFinal.toString(),
      vendorAfter: vendorFinal.toString(),
      fundsUnchanged: true,
    },
  };
  saveState(state);

  if (ownerOnchain.toLowerCase() === agentOnchain.toLowerCase()) throw new Error('owner == agent');
  if (potFinal !== 207_299_671n) throw new Error(`unexpected final Pot balance ${potFinal}`);
  if (vendorFinal !== 1_100_000_000n) throw new Error(`unexpected final vendor balance ${vendorFinal}`);
  console.log('\nREFUSAL FLOW GREEN');
  console.log(JSON.stringify(state.refusal, null, 2));
})().catch((err) => {
  console.error('\nrefusal proof failed:', err.shortMessage || err.message);
  process.exit(1);
});
