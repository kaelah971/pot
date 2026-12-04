// Sends one mainnet transaction carrying the ERC-8021 attribution suffix,
// then reads the tag back out of the mined transaction.
const fs = require('fs'), path = require('path');
const { createWalletClient, createPublicClient, http } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');
const { TAG, SUFFIX, readTag } = require('../shared/tag');

const ROOT = path.resolve(__dirname, '..');
const pk = (process.env.AGENT_PRIVATE_KEY || fs.readFileSync(path.join(ROOT, '.keys/agent.key'), 'utf8')).trim();

(async () => {
  const account = privateKeyToAccount(pk.startsWith('0x') ? pk : '0x' + pk);
  const pub = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') });
  const wallet = createWalletClient({ account, chain: celo, transport: http('https://forno.celo.org') });

  console.log('tag    :', TAG);
  console.log('wallet :', account.address);

  const hash = await wallet.sendTransaction({ to: account.address, data: SUFFIX, value: 0n });
  console.log('tx     :', hash);
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log('status :', rc.status, '| block', rc.blockNumber);

  const tx = await pub.getTransaction({ hash });
  const found = readTag(tx.input);
  console.log('tag in calldata:', JSON.stringify(found));
  console.log(found && found.codes.includes(TAG) ? '\nOK — tag is on chain.' : '\nFAILED to read tag back.');
})().catch(e => { console.error('error:', e.shortMessage || e.message); process.exit(1); });
