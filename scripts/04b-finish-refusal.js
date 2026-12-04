// Completes the refusal proof after the 5h revoke transaction was mined but
// the RPC briefly hid it from getTransaction. Re-verifies every prior tx,
// then mines 5i and records the complete evidence set.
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
  sleep,
} = require('./lib/tagged');
const {
  decodeErrorResult,
  encodeFunctionData,
  parseEventLogs,
  stringToHex,
} = require('viem');

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f';
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const H = {
  allowed: '0x6f375c9eed65198eae119ed833ff2309e1e7af2f771ae47c8effb9a7f4e97503',
  overCap: '0xfda99cb717c202fcf7cc41d69a622befc4c8bb1eb8b5ddd101b0b38e74e59985',
  request: '0x54559dc8181c88dac6903838c388f9a446249754a09ffe5b6032b84c61544072',
  agentApprove: '0xb29b7c83ef93c139d9c1264713907fef17ceb5e963e4d17fd132f26d06ba0ed4',
  ownerApprove: '0x4245f5316218609bba76ad6daa708dbd5bce231a7df33282b4ea34fbd8320f79',
  retry: '0xa21e595382603d9ac4baf9b6cdd31bd6263476f2a45431a0fcb22a726dc1de53',
  retryTwice: '0x62d3f1d8e94e048b0059867d181f5b953cacb2d16fa869ec587339001505cd59',
  revoke: '0x33ebba92e8f54cabf815809231d6058ba7c57e138b31eafea39c9da0a2605674',
};
const REQUEST_ID = '0x24d2108da630cfb9c474c3a52878b0f158af7e40de20848c80dd7d0719f1f929';

async function getReceipt(pub, hash) {
  for (let i = 0; i < 20; i++) {
    try {
      return await pub.getTransactionReceipt({ hash });
    } catch (_) {
      await sleep(1000);
    }
  }
  throw new Error(`no receipt for ${hash}`);
}

async function getTx(pub, hash) {
  for (let i = 0; i < 20; i++) {
    try {
      return await pub.getTransaction({ hash });
    } catch (_) {
      await sleep(1000);
    }
  }
  throw new Error(`no transaction for ${hash}`);
}

async function verifyTx(pub, hash, expectedStatus) {
  const rc = await getReceipt(pub, hash);
  const tx = await getTx(pub, hash);
  const tag = readTag(tx.input);
  if (!tag || !tag.codes.includes(require('./lib/tagged').TAG)) throw new Error(`tag missing: ${hash}`);
  if (rc.status !== expectedStatus) throw new Error(`${hash}: expected ${expectedStatus}, got ${rc.status}`);
  console.log(`  ${hash}  status=${rc.status}  block=${rc.blockNumber}  tag=${tag.codes.join(',')}`);
  return rc;
}

async function captureRevert(pub, account, to, data) {
  const tagged = withTag(data);
  try {
    await pub.call({ account: account.address, to, data: tagged });
    return null;
  } catch (err) {
    const raw = err.data || err.cause?.data || err.cause?.cause?.data;
    if (raw && /^0x[0-9a-fA-F]+$/.test(raw)) {
      try {
        return decodeErrorResult({ abi, data: raw }).errorName;
      } catch (_) {}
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
  if (!state.newPot || !state.config) throw new Error('new Pot/config state missing');
  const pot = state.newPot;
  const { pub } = clients(owner);
  const { wallet: agentWallet } = clients(agent);

  const ownerOnchain = await pub.readContract({ address: pot, abi, functionName: 'owner' });
  const agentOnchain = await pub.readContract({ address: pot, abi, functionName: 'agent' });
  if (ownerOnchain.toLowerCase() !== owner.address.toLowerCase()) throw new Error('owner mismatch');
  if (agentOnchain !== '0x0000000000000000000000000000000000000000') {
    throw new Error(`agent not revoked: ${agentOnchain}`);
  }

  console.log('Pot          :', pot);
  console.log('owner        :', ownerOnchain);
  console.log('agent        :', agentOnchain, '(revoked)');
  console.log('Pot cNGN     :', formatUnits(await balanceOf(pub, CNGN, pot), 6));
  console.log('vendor cNGN  :', formatUnits(await balanceOf(pub, CNGN, vendor.address), 6));

  console.log('\n--- verify earlier transactions + tags ---');
  await verifyTx(pub, H.allowed, 'success');
  await verifyTx(pub, H.overCap, 'reverted');
  const requestReceipt = await verifyTx(pub, H.request, 'success');
  await verifyTx(pub, H.agentApprove, 'reverted');
  await verifyTx(pub, H.ownerApprove, 'success');
  await verifyTx(pub, H.retry, 'success');
  await verifyTx(pub, H.retryTwice, 'reverted');
  await verifyTx(pub, H.revoke, 'success');

  const requested = parseEventLogs({ abi, eventName: 'ApprovalRequested', logs: requestReceipt.logs });
  if (!requested.length) throw new Error('ApprovalRequested missing from request receipt');
  const requestId = requested[0].args.id;
  if (requestId.toLowerCase() !== REQUEST_ID.toLowerCase()) {
    throw new Error(`request id mismatch: ${requestId}`);
  }
  console.log('  request id  :', requestId);

  const potBefore = await balanceOf(pub, CNGN, pot);
  const vendorBefore = await balanceOf(pub, CNGN, vendor.address);

  console.log('\n--- 5i spend after revoke (must revert NotAgent) ---');
  const spend10Data = encodeFunctionData({
    abi,
    functionName: 'spend',
    args: [member.address, vendor.address, 10_000_000n, stringToHex('step5i-revoked', { size: 32 })],
  });
  const reason = await captureRevert(pub, agent, pot, spend10Data);
  console.log('  eth_call reason:', reason);
  if (reason !== 'NotAgent') throw new Error(`expected NotAgent, got ${reason}`);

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
  const potFinal = await waitForBalance(pub, CNGN, pot, (b) => b === potBefore, 'Pot final');
  const vendorFinal = await waitForBalance(pub, CNGN, vendor.address, (b) => b === vendorBefore, 'vendor final');

  if (potFinal !== 207_299_671n) throw new Error(`unexpected Pot balance ${potFinal}`);
  if (vendorFinal !== 1_100_000_000n) throw new Error(`unexpected vendor balance ${vendorFinal}`);

  state.refusal = {
    completedAt: new Date().toISOString(),
    owner: ownerOnchain,
    agentBeforeRevoke: state.refusal?.agentBeforeRevoke || state.deployment?.agent || '0x9EBDEB2b8A0D1cD3aBFcA49D78FFA281DE02Aaf6',
    agentAfterRevoke: agentOnchain,
    potInitial: '1307299671',
    potFinal: potFinal.toString(),
    vendorFinal: vendorFinal.toString(),
    allowedSpend: {
      tx: H.allowed,
      amount: '200000000',
      spentEvent: true,
      potAfter: '1107299671',
      vendorAfter: '200000000',
    },
    overCap: {
      tx: H.overCap,
      revert: 'OverCap',
      callRevert: 'OverCap',
      potAfter: '1107299671',
      vendorAfter: '200000000',
      fundsUnchanged: true,
    },
    request: { tx: H.request, id: requestId, amount: '900000000' },
    agentApprove: {
      tx: H.agentApprove,
      revert: 'NotOwner',
      callRevert: 'NotOwner',
    },
    ownerApprove: { tx: H.ownerApprove, id: requestId },
    retry: {
      tx: H.retry,
      potAfter: '207299671',
      vendorAfter: '1100000000',
    },
    retryTwice: {
      tx: H.retryTwice,
      revert: 'RequestExecuted',
      callRevert: 'RequestExecuted',
    },
    revoke: { tx: H.revoke },
    revokedSpend: {
      tx: revokedSpend.hash,
      revert: reason,
      callRevert: reason,
      potAfter: potFinal.toString(),
      vendorAfter: vendorFinal.toString(),
      fundsUnchanged: true,
    },
  };
  saveState(state);

  console.log('\nFINAL');
  console.log('Pot cNGN     :', formatUnits(potFinal, 6));
  console.log('vendor cNGN  :', formatUnits(vendorFinal, 6));
  console.log('owner != agent:', ownerOnchain.toLowerCase() !== agentOnchain.toLowerCase());
  console.log('all four reverts tagged:', [H.overCap, H.agentApprove, H.retryTwice, revokedSpend.hash].join(', '));
  console.log('\nREFUSAL FLOW GREEN');
  console.log(JSON.stringify(state.refusal, null, 2));
})().catch((err) => {
  console.error('\nfinish failed:', err.shortMessage || err.message);
  process.exit(1);
});
