// Registers this agent on the ERC-8004 Identity Registry (Celo mainnet).
// Gas is set from a measured estimate (627k) with headroom; the call itself
// is built manually so the ERC-8021 suffix can be appended to the calldata.
const fs = require('fs'), path = require('path');
const { createWalletClient, createPublicClient, http, encodeFunctionData, parseEventLogs } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');
const { withTag } = require('../shared/tag');

const ROOT = path.resolve(__dirname, '..');
const REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const registerAbi = [{
  type: 'function', name: 'register', stateMutability: 'nonpayable',
  inputs: [{ name: 'agentURI', type: 'string' }],
  outputs: [{ name: 'agentId', type: 'uint256' }],
}];
const eventAbi = [{
  type: 'event', name: 'Registered',
  inputs: [
    { name: 'agentId', type: 'uint256', indexed: true },
    { name: 'agentURI', type: 'string' },
    { name: 'owner', type: 'address', indexed: true },
  ],
}];

(async () => {
  const pk = (process.env.AGENT_PRIVATE_KEY || fs.readFileSync(path.join(ROOT, '.keys/agent.key'), 'utf8')).trim();
  const account = privateKeyToAccount(pk.startsWith('0x') ? pk : '0x' + pk);
  const pub = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') });
  const wallet = createWalletClient({ account, chain: celo, transport: http('https://forno.celo.org') });

  const json = JSON.parse(fs.readFileSync(path.join(ROOT, '.well-known/agent.json'), 'utf8'));
  const agentURI = 'data:application/json;base64,' + Buffer.from(JSON.stringify(json)).toString('base64');

  const data = withTag(encodeFunctionData({ abi: registerAbi, functionName: 'register', args: [agentURI] }));
  console.log('agent    :', account.address);
  console.log('uri bytes:', agentURI.length);
  console.log('calldata :', data.length, 'chars (tag included)');

  const hash = await wallet.sendTransaction({ to: REGISTRY, data, gas: 900000n });
  console.log('tx       :', hash);
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log('status   :', rc.status, '| block', rc.blockNumber, '| gas used', rc.gasUsed);
  if (rc.status !== 'success') { console.error('reverted'); process.exit(1); }

  for (const l of parseEventLogs({ abi: eventAbi, logs: rc.logs })) {
    if (l.eventName === 'Registered') {
      console.log('\nagentId  :', l.args.agentId);
      console.log('owner    :', l.args.owner);
      console.log('8004scan :', `https://8004scan.io/agents/celo/${l.args.agentId}`);
      const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8').replace(/^ERC8004_AGENT_ID=.*\n?/gm, '');
      fs.writeFileSync(path.join(ROOT, '.env'), env + `ERC8004_AGENT_ID=${l.args.agentId}\n`);
    }
  }
})().catch(e => { console.error('error:', e.shortMessage || e.message); process.exit(1); });
