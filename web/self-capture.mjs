import fs from 'fs';
import { SelfAgent } from '@selfxyz/agent-sdk';

const SESSION = '../.keys/self-session3.json';
const EVIDENCE = '../deployments/self-evidence.json';
let j = JSON.parse(fs.readFileSync(SESSION, 'utf8'));
const start = Date.now();
let completed = null;

for (let i = 1; i <= 120; i++) {
  try {
    const r = await fetch('https://agent-api.self.xyz/api/agent/register/status', {
      headers: { Authorization: `Bearer ${j.sessionToken}` },
    });
    const d = await r.json();
    if (d.sessionToken) {
      j.sessionToken = d.sessionToken;
      fs.writeFileSync(SESSION, JSON.stringify(j, null, 2), { mode: 0o600 });
    }
    fs.writeFileSync('../.keys/self-status.json', JSON.stringify(d, null, 2));
    console.log(new Date().toISOString(), 'HTTP', r.status, 'stage', d.stage || d.error, 'agentId', d.agentId || null);
    if (d.stage === 'completed') { completed = d; break; }
    if (d.stage && d.stage !== 'qr-ready') { completed = d; break; }
  } catch (e) { console.log(new Date().toISOString(), 'poll error', e.message); }
  await new Promise(r => setTimeout(r, 5000));
  if (Date.now() - start > 600000) { console.log('10_MINUTES'); break; }
}

if (!completed || completed.stage !== 'completed') {
  console.log('NOT_COMPLETED', completed?.stage || 'timeout');
  process.exit(1);
}

const exportRes = await fetch('https://agent-api.self.xyz/api/agent/register/export', {
  method: 'POST',
  headers: { Authorization: `Bearer ${j.sessionToken}` },
});
const exported = await exportRes.json();
if (!exported.privateKey || !exported.agentId) {
  console.log('EXPORT_FAILED', exportRes.status, JSON.stringify({ ...exported, privateKey: exported.privateKey ? '<redacted>' : undefined }));
  process.exit(1);
}
fs.writeFileSync('../.keys/self-agent.key', exported.privateKey, { mode: 0o600 });
fs.writeFileSync('../.keys/self-agent.json', JSON.stringify({ agentId: exported.agentId, address: exported.agentAddress || exported.address }, null, 2), { mode: 0o600 });
console.log('EXPORTED agentId', exported.agentId, 'address', exported.agentAddress || exported.address);

const agent = new SelfAgent({ privateKey: exported.privateKey, network: 'mainnet' });
const spendBody = JSON.stringify({ intent: 'domain-renewal' });
const spend = await agent.fetch('https://pot-delta-sooty.vercel.app/api/agent/spend', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: spendBody,
});
const spendText = await spend.text();
console.log('SPEND', spend.status, spendText);

const billBody = JSON.stringify({ serviceID: 'mtn', serviceCategory: 'AIRTIME', network: 'MTN', billersCode: '08012345678', nairaAmount: 100 });
const bill = await agent.fetch('https://pot-delta-sooty.vercel.app/api/agent/bill', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: billBody,
});
const billText = await bill.text();
console.log('BILL', bill.status, billText);

const infoRes = await fetch(`https://agent-api.self.xyz/api/agent/info/42220/${exported.agentId}`);
const info = await infoRes.json();
const evidence = {
  completedAt: new Date().toISOString(),
  agentId: exported.agentId,
  agentAddress: exported.agentAddress || exported.address,
  spend: { status: spend.status, body: JSON.parse(spendText) },
  bill: { status: bill.status, body: JSON.parse(billText) },
  proof: info,
};
fs.writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2));
console.log('EVIDENCE_WRITTEN');
