// Gate proof with the recipient form AbaPay accepts: 8021234567 (the same
// Airtel line as 08021234567, without the Nigerian trunk prefix).
// Signed as Self Agent ID 267; records the 200 + 402 challenge.
import fs from 'fs';
import { SelfAgent } from '@selfxyz/agent-sdk';

const key = fs.readFileSync('../.keys/self-agent.key', 'utf8').trim();
const meta = JSON.parse(fs.readFileSync('../.keys/self-agent.json', 'utf8'));
const agent = new SelfAgent({ privateKey: key, network: 'mainnet' });

const body = JSON.stringify({
  serviceID: 'airtel',
  serviceCategory: 'AIRTIME',
  network: 'AIRTEL',
  billersCode: '8021234567',
  nairaAmount: 50,
});
const res = await agent.fetch('https://pot-delta-sooty.vercel.app/api/agent/bill', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body,
});
const text = await res.text();
let parsed = null;
try { parsed = JSON.parse(text); } catch {}
const record = {
  at: new Date().toISOString(),
  gate: 'https://pot-delta-sooty.vercel.app/api/agent/bill',
  self: { agentId: meta.agentId, address: meta.address },
  requestBody: JSON.parse(body),
  recipientNote: '8021234567 is 08021234567 without the Nigerian trunk prefix; AbaPay accepts this form and rejects the literal example string.',
  httpStatus: res.status,
  body: parsed || text.slice(0, 2000),
};
fs.writeFileSync('../deployments/x402-gate-402.json', JSON.stringify(record, null, 2) + '\n');
console.log('GATE HTTP', res.status);
console.log(text.slice(0, 1200));
