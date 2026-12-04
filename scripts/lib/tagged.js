// Shared tagged-send and state helpers for the ownership migration.
const fs = require('fs');
const path = require('path');
const {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { celo } = require('viem/chains');

const ROOT = path.resolve(__dirname, '../..');
const STATE_PATH = path.join(ROOT, 'deployments/migration.json');
const RPC = process.env.CELO_RPC || 'https://forno.celo.org';

if (!process.env.ATTRIBUTION_TAG) {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, 'utf8').match(/^ATTRIBUTION_TAG=(.+)$/m);
    if (m) process.env.ATTRIBUTION_TAG = m[1].trim();
  }
}
const { TAG, withTag, readTag } = require('../../shared/tag');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadState() {
  if (!fs.existsSync(STATE_PATH)) return {};
  return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
}

function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

function loadKey(name) {
  const envName = name.toUpperCase() + '_PRIVATE_KEY';
  if (process.env[envName]) return process.env[envName].trim();
  const file = path.join(ROOT, '.keys', `${name}.key`);
  if (!fs.existsSync(file)) throw new Error(`missing ${file}`);
  return fs.readFileSync(file, 'utf8').trim();
}

function account(name) {
  return privateKeyToAccount(loadKey(name));
}

function clients(account) {
  return {
    pub: createPublicClient({ chain: celo, transport: http(RPC) }),
    wallet: createWalletClient({ account, chain: celo, transport: http(RPC) }),
  };
}

async function balanceOf(pub, token, address) {
  return pub.readContract({
    address: token,
    abi: [
      {
        type: 'function',
        name: 'balanceOf',
        stateMutability: 'view',
        inputs: [{ name: 'owner', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }],
      },
    ],
    functionName: 'balanceOf',
    args: [address],
  });
}

async function waitForBalance(pub, token, address, predicate, label, attempts = 20) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      last = await balanceOf(pub, token, address);
      if (predicate(last)) return last;
    } catch (_) {
      // retry
    }
    await sleep(1000);
  }
  throw new Error(`${label}: balance did not reach expected state (last ${last})`);
}

async function sendTagged(opts) {
  const {
    account,
    pub,
    wallet,
    to,
    data = '0x',
    value = 0n,
    label,
    gas,
    expectRevert = false,
    gasBuffer = 4n, // 25%
  } = opts;

  const tagged = withTag(data);
  const parsed = readTag(tagged);
  if (!parsed || !parsed.codes.includes(TAG)) {
    throw new Error(`${label}: attribution tag missing from calldata`);
  }

  const request = { account, data: tagged, value };
  if (to) request.to = to;

  let gasLimit = gas;
  if (!gasLimit) {
    if (expectRevert) throw new Error(`${label}: expectRevert needs an explicit gas limit`);
    const estimate = await pub.estimateGas({
      account: account.address,
      ...(to ? { to } : {}),
      data: tagged,
      value,
    });
    gasLimit = estimate + estimate / gasBuffer;
    console.log(`  ${label.padEnd(24)} estimate ${estimate} -> gas ${gasLimit}`);
  }
  request.gas = gasLimit;

  const hash = await wallet.sendTransaction(request);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  // Public Celo RPCs can return the receipt before the transaction is visible.
  let tx;
  for (let i = 0; i < 20; i++) {
    try {
      tx = await pub.getTransaction({ hash });
      break;
    } catch (_) {
      await sleep(1000);
    }
  }
  if (!tx) throw new Error(`${label}: transaction not visible after receipt (${hash})`);
  const mined = readTag(tx.input);
  if (!mined || !mined.codes.includes(TAG)) {
    throw new Error(`${label}: tag missing from mined tx ${hash}`);
  }

  const expected = expectRevert ? 'reverted' : 'success';
  if (receipt.status !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${receipt.status} (${hash})`);
  }

  console.log(
    `  ${label.padEnd(24)} ${hash}  status=${receipt.status}  block=${receipt.blockNumber}  gas=${receipt.gasUsed}`,
  );
  return { hash, receipt, tx, tag: mined.codes.join(',') };
}

module.exports = {
  ROOT,
  STATE_PATH,
  RPC,
  TAG,
  withTag,
  readTag,
  sleep,
  loadState,
  saveState,
  loadKey,
  account,
  clients,
  balanceOf,
  waitForBalance,
  sendTagged,
  formatUnits,
  path,
  fs,
};
