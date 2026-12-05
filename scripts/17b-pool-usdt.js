// B2 fallback: pool the old agent's USDT into the Altana wallet so the payer
// balance covers a 50 NGN bill. Tagged like every Vessel-signed spend.
const { ROOT, account, clients, balanceOf, waitForBalance, sendTagged, loadState, formatUnits, fs, path } = require('./lib/tagged');
const { encodeFunctionData, parseAbi } = require('viem');
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e';
const erc20 = parseAbi(['function transfer(address,uint256) returns (bool)']);
(async () => {
  const state = loadState();
  const altana = state.altana.walletAddress;
  const oldAgent = account('agent');
  const { pub, wallet } = clients(oldAgent);
  const before = await balanceOf(pub, USDT, oldAgent.address);
  const altanaBefore = await balanceOf(pub, USDT, altana);
  const amount = 20_053n; // the old agent's whole 0.020053 USDT
  if (before < amount) throw new Error(`old agent USDT ${before} < ${amount}`);
  const data = encodeFunctionData({ abi: erc20, functionName: 'transfer', args: [altana, amount] });
  const tx = await sendTagged({ account: oldAgent, pub, wallet, to: USDT, data, label: 'pool 0.020053 USDT' });
  const altanaAfter = await waitForBalance(pub, USDT, altana, (b) => b >= altanaBefore + amount, 'Altana USDT pool');
  const record = {
    from: oldAgent.address,
    to: altana,
    amountAtomic: amount.toString(),
    amount: '0.020053 USDT',
    tx: tx.hash,
    tag: tx.tag,
    oldAgentBefore: before.toString(),
    altanaBefore: altanaBefore.toString(),
    altanaAfter: altanaAfter.toString(),
    sentAt: new Date().toISOString(),
    note: 'B2 fallback pool: the Altana session is the payer.',
  };
  const p = path.join(ROOT, 'deployments/altana-live.json');
  const ev = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  ev.usdtPool = record;
  ev.balances = {
    altana: { cngn: (await balanceOf(pub, '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f', altana)).toString(), usdt: altanaAfter.toString() },
    oldAgent: { usdt: (await balanceOf(pub, USDT, oldAgent.address)).toString() },
    vendor: { cngn: (await balanceOf(pub, '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f', '0x46e907cf4695797F3e41300Aa9505F797D5Ce962')).toString() },
  };
  fs.writeFileSync(p, JSON.stringify(ev, null, 2) + '\n');
  console.log('pooled', formatUnits(amount, 6), 'USDT -> Altana', formatUnits(altanaBefore, 6), '->', formatUnits(altanaAfter, 6), 'tx', tx.hash);
})().catch(e => { console.error(e.shortMessage || e.message); process.exit(1); });
