// Deploy Pot to Celo mainnet with the ERC-8021 attribution suffix.
//   node scripts/deploy.js
// Requires: .env (AGENT_PRIVATE_KEY), contracts/Pot.bin, contracts/Pot.abi.json
// Constructor args: (token = cNGN, agent = this wallet)
//
// The deployment calldata is tagged before gas estimation and before sending.
// Estimate the tagged calldata, not the plain initcode (BUILD_PROMPT trap #2).
const fs = require('fs');
const path = require('path');
const {
  createWalletClient,
  createPublicClient,
  encodeAbiParameters,
  formatEther,
  http,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');
const { TAG, withTag, readTag } = require('../shared/tag');

const ROOT = path.resolve(__dirname, '..');
const DEPLOYED_PATH = path.join(ROOT, 'contracts/Pot.deployed.json');
const TRACKED_DEPLOYMENT = path.join(ROOT, 'deployments/celo-mainnet.json');
const abi = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/Pot.abi.json'), 'utf8'));
const bytecode = '0x' + fs.readFileSync(path.join(ROOT, 'contracts/Pot.bin'), 'utf8').trim();

const CNGN = '0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f'; // 6 decimals
const RPC = process.env.CELO_RPC || 'https://forno.celo.org';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const guardPath = fs.existsSync(DEPLOYED_PATH) ? DEPLOYED_PATH : TRACKED_DEPLOYMENT;
  if (fs.existsSync(guardPath) && process.env.FORCE_DEPLOY !== '1') {
    const existing = JSON.parse(fs.readFileSync(guardPath, 'utf8'));
    if (existing.address) {
      console.log('Pot is already deployed at', existing.address);
      console.log('Set FORCE_DEPLOY=1 to deploy another instance.');
      return;
    }
  }

  const pk = (process.env.AGENT_PRIVATE_KEY || fs.readFileSync(path.join(ROOT, '.keys/agent.key'), 'utf8')).trim();
  const account = privateKeyToAccount(pk.startsWith('0x') ? pk : '0x' + pk);
  const pub = createPublicClient({ chain: celo, transport: http(RPC) });
  const wallet = createWalletClient({ account, chain: celo, transport: http(RPC) });

  const constructorArgs = encodeAbiParameters(
    [{ type: 'address' }, { type: 'address' }],
    [CNGN, account.address],
  );
  const deployData = withTag(bytecode + constructorArgs.slice(2));
  const parsedTag = readTag(deployData);
  if (!parsedTag || !parsedTag.codes.includes(TAG)) {
    throw new Error('attribution tag missing from deployment calldata');
  }

  console.log('deployer :', account.address);
  console.log('token    :', CNGN, '(cNGN, 6 decimals)');
  console.log('tag      :', TAG);
  console.log('balance  :', formatEther(await pub.getBalance({ address: account.address })), 'CELO');

  // The trap: estimate on the tagged calldata, then add a small buffer.
  const estimate = await pub.estimateGas({ account: account.address, data: deployData });
  const gas = estimate + estimate / 5n;
  console.log('gas est. :', estimate.toString(), '(tagged), sending with', gas.toString());

  const hash = await wallet.sendTransaction({ data: deployData, gas });
  console.log('deploy tx:', hash);

  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== 'success') throw new Error(`deployment reverted: ${hash}`);
  console.log('\nPot deployed at:', rc.contractAddress);
  console.log('status        :', rc.status);
  console.log('gas used      :', rc.gasUsed);

  const tx = await pub.getTransaction({ hash });
  const minedTag = readTag(tx.input);
  if (!minedTag || !minedTag.codes.includes(TAG)) {
    throw new Error('attribution tag missing from mined deployment tx');
  }
  console.log('mined tag    :', minedTag.codes.join(','));

  const pot = { address: rc.contractAddress, abi };
  fs.writeFileSync(DEPLOYED_PATH, JSON.stringify(pot, null, 1));

  async function readWithRetry(functionName) {
    let lastError;
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        return await pub.readContract({ address: pot.address, abi, functionName });
      } catch (error) {
        lastError = error;
        await sleep(1000);
      }
    }
    throw lastError;
  }

  // Read back the constructor state to prove it wired correctly. Nodes can lag
  // one block immediately after a mined deployment, so retry briefly.
  const owner = await readWithRetry('owner');
  const agent = await readWithRetry('agent');
  const token = await readWithRetry('token');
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
