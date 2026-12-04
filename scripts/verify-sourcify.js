// Verify the new Pot on Sourcify v2 using the tested solc standard JSON.
const {
  ROOT,
  loadState,
  saveState,
  fs,
  path,
  sleep,
} = require('./lib/tagged');

const CHAIN = 42220;
const API = 'https://sourcify.dev/server';

(async () => {
  const state = loadState();
  const address = process.env.POT_ADDRESS || state.newPot;
  const creationTransactionHash = process.env.DEPLOY_TX || state.deployment?.deployTx;
  if (!address || !creationTransactionHash) {
    throw new Error('need newPot + deployTx in deployments/migration.json');
  }

  const source = fs.readFileSync(path.join(ROOT, 'contracts/Pot.sol'), 'utf8');
  const artifact = JSON.parse(fs.readFileSync(path.join(ROOT, 'out/Pot.sol/Pot.json'), 'utf8'));
  const metadata = artifact.metadata;
  const settings = { ...metadata.settings };
  delete settings.compilationTarget;
  settings.outputSelection = { '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata'] } };
  const stdJsonInput = {
    language: 'Solidity',
    sources: { 'contracts/Pot.sol': { content: source } },
    settings,
  };
  const body = {
    stdJsonInput,
    compilerVersion: metadata.compiler.version,
    contractIdentifier: 'contracts/Pot.sol:Pot',
    creationTransactionHash,
  };

  console.log('address      :', address);
  console.log('deploy tx    :', creationTransactionHash);
  console.log('compiler     :', metadata.compiler.version);
  console.log('optimizer    :', metadata.settings.optimizer);
  console.log('evmVersion   :', metadata.settings.evmVersion);

  const res = await fetch(`${API}/v2/verify/${CHAIN}/${address}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log('HTTP', res.status);
  console.log(text.slice(0, 2000));

  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    throw new Error('Sourcify returned non-JSON');
  }

  if (json.verificationId) {
    for (let i = 0; i < 30; i++) {
      await sleep(2000);
      const poll = await fetch(`${API}/v2/verify/${json.verificationId}`);
      const pollText = await poll.text();
      let pollJson;
      try {
        pollJson = JSON.parse(pollText);
      } catch (_) {
        console.log('poll non-JSON:', pollText.slice(0, 500));
        continue;
      }
      console.log('poll', i + 1, JSON.stringify(pollJson).slice(0, 1000));
      const status = pollJson.status || pollJson.verificationResult?.status;
      if (status && ['verified', 'failed', 'error', 'completed'].includes(status)) {
        state.sourcify = { address, status, verificationId: json.verificationId, response: pollJson };
        saveState(state);
        if (status !== 'verified') process.exitCode = 1;
        return;
      }
      if (pollJson.isJobCompleted) {
        state.sourcify = { address, verificationId: json.verificationId, response: pollJson };
        saveState(state);
        return;
      }
    }
    throw new Error('Sourcify verification timed out');
  }

  // Some responses are synchronous.
  state.sourcify = { address, response: json };
  saveState(state);
  if (json.error) process.exitCode = 1;
})().catch((err) => {
  console.error('\nverify failed:', err.shortMessage || err.message);
  process.exit(1);
});
