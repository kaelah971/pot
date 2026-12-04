// Deploy Pot to Celo mainnet.
//   node scripts/deploy.js
// Requires: .env (AGENT_PRIVATE_KEY), contracts/Pot.bin, contracts/Pot.abi.json
// Constructor args: (token = cNGN, agent = this wallet)
const fs = require('fs');
const path = require('path');
const { createWalletClient, createPublicClient, http, parseAbi } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');

const ROOT = path.resolve(__dirname, '..');
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const bytecode = '0x' + fs.readFileSync(path.join(ROOT, 'contracts/Pot.bin'), 'utf8').trim();

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f'; // 6 decimals
const RPC = process.env.CELO_RPC || 'https://forno.celo.org';

(async () => {
  const pk = (process.env.AGENT_PRIVATE_KEY || fs.readFileSync(path.join(ROOT, '.keys/agent.key'), 'utf8')).trim();
  const account = privateKeyToAccount(pk.startsWith('0x') ? pk : '0x' + pk);
  const pub = createPublicClient({ chain: celo, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: celo, transport: http(RPC) });

  console.log('deployer :', account.address);
  console.log('token    :', CNGN, '(cNGN, 6 decimals)');
  console.log('balance  :', (await pub.getBalance({ address: account.address })) / 10n ** 18n, 'CELO');

  const hash = await wallet.deployContract({
    abi,
    bytecode,
    args: [CNGN, account.address],
    gas: 2_000_000n,
  });
  console.log('deploy tx:', hash);

  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log('\nPot deployed at:', rc.contractAddress);
  console.log('status        :', rc.status);
  console.log('gas used      :', rc.gasUsed);

  const pot = { address: rc.contractAddress, abi };
  fs.writeFileSync(path.join(ROOT, 'contracts/Pot.deployed.json'), JSON.stringify(pot, null, 1));

  // Read back the constructor state to prove it wired correctly
  const [owner, agent, token] = await Promise.all([
    pub.readContract({ address: pot.address, abi, functionName: 'owner' }),
    pub.readContract({ address: pot.address, abi, functionName: 'agent' }),
    pub.readContract({ address: pot.address, abi, functionName: 'token' }),
  ]);
  console.log('\nowner:', owner, '\nagent:', agent, '\ntoken:', token);
  console.log('\nNEXT — set these before payday or every pay() reverts:');
  console.log('  pot.setPaydayCap(<cap in cNGN atomic units>, 30)');
  console.log('  pot.setCard(<member>, <cap>, 30)');
  console.log('  pot.setVendor(<member>, <vendor>, true)');
  console.log('  pot.setPayee(<payee>, true)');
  console.log('  token.approve(pot, <amount>) then pot.deposit(<amount>)');
})().catch((e) => {
  console.error('deploy failed:', e.shortMessage || e.message);
  process.exit(1);
});
