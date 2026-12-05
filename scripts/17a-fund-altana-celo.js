// Fund the Altana wallet with CELO for the Session B key registration.
// This is an internal move between our own generated demo keys, not external
// funding.
//
// The Altana wallet is an EIP-7702 account: its delegated fallback reverts on
// any calldata it does not recognise, so the ERC-8021 suffix cannot be appended
// to a value-only deposit (the tagged estimate reverts; the plain one passes).
// This top-up is therefore untagged and recorded as such. Every spend/action
// transaction remains tagged.
const { ROOT, account, clients, loadState, formatUnits, fs, path } = require('./lib/tagged');
(async () => {
  const state = loadState();
  const from = account('agent'); // old agent EOA, holds CELO
  const { pub, wallet } = clients(from);
  const to = state.altana.walletAddress;
  const amount = 13_000_000_000_000_000_000n; // 13 CELO
  const before = await pub.getBalance({ address: to });

  const gas = await pub.estimateGas({ account: from.address, to, value: amount });
  const hash = await wallet.sendTransaction({ to, value: amount, gas: gas + gas / 4n });
  const receipt = await pub.waitForTransactionReceipt({ hash });

  let after = before;
  for (let i = 0; i < 20; i++) {
    after = await pub.getBalance({ address: to });
    if (after >= before + amount) break;
    await new Promise(r => setTimeout(r, 1000));
  }

  const record = {
    from: from.address,
    to,
    amountAtomic: amount.toString(),
    amount: '13 CELO',
    tx: hash,
    status: receipt.status,
    tag: null,
    tagNote: 'Untagged by necessity: the EIP-7702 Altana account rejects unrecognised calldata, so a tagged value-only deposit reverts. The tagged estimate is in the log; every spend/action tx stays tagged.',
    before: before.toString(),
    after: after.toString(),
    sentAt: new Date().toISOString(),
    note: 'Internal move between demo keys for the Session B key registration fee; not external funding.',
  };
  const p = path.join(ROOT, 'deployments/altana-live.json');
  const ev = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  ev.celoTopup = record;
  fs.writeFileSync(p, JSON.stringify(ev, null, 2) + '\n');
  console.log('Altana CELO', formatUnits(before, 18), '->', formatUnits(after, 18), 'tx', hash, 'status', receipt.status);
})().catch(e => { console.error(e.shortMessage || e.message); process.exit(1); });
