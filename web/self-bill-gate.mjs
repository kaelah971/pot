// Gate proof: POST /api/agent/bill signed as Self Agent ID 267 with the same
// Airtel params. The gate verifies the Self proof; the upstream x402 challenge
// (or its refusal) is recorded. No money moves here.
import fs from 'fs';
import { SelfAgent } from '@selfxyz/agent-sdk';

const key = fs.readFileSync('../.keys/self-agent.key', 'utf8').trim();
const meta = JSON.parse(fs.readFileSync('../.keys/self-agent.json', 'utf8'));
const agent = new SelfAgent({ privateKey: key, network: 'mainnet' });

const body = JSON.stringify({
  serviceID: 'airtel',
  serviceCategory: 'AIRTIME',
  network: 'AIRTEL',
  billersCode: '08021234567',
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
  httpStatus: res.status,
  body: parsed || text.slice(0, 2000),
};
fs.writeFileSync('../deployments/x402-gate.json', JSON.stringify(record, null, 2) + '\n');
console.log('GATE HTTP', res.status);
console.log(text.slice(0, 1200));
