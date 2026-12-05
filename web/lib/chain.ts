import {
  createPublicClient, createWalletClient, http, encodeFunctionData, formatUnits,
  hexToString, parseEventLogs, decodeErrorResult, stringToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { potAbi } from "./abi";
import { TAG, withTag, readTag } from "./tag";

export const POT = (process.env.POT_ADDRESS || "0xdf97446ccb8dd646ee603a5fad685376258606d9") as `0x${string}`;
export const MEMBER = (process.env.MEMBER_ADDRESS || "0x08737edBC879D641B0Fdb687C36125eD6199C9a6") as `0x${string}`;
export const VENDOR = (process.env.VENDOR_ADDRESS || "0x46e907cf4695797F3e41300Aa9505F797D5Ce962") as `0x${string}`;
export const PAYEE = (process.env.PAYEE_ADDRESS || "0x09455A618c25d8d14Bcc254Ab2d114f41F49328d") as `0x${string}`;
const DEPLOY_BLOCK = 84522432n;
const RPC = process.env.CELO_RPC || "https://forno.celo.org";
const UNIT = 1_000_000n;

export const publicClient = createPublicClient({ chain: celo, transport: http(RPC) });

function account(role: "agent" | "owner") {
  const raw = role === "agent" ? process.env.AGENT_PRIVATE_KEY : process.env.OWNER_PRIVATE_KEY;
  if (!raw) throw new Error(`missing ${role.toUpperCase()}_PRIVATE_KEY`);
  return privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as `0x${string}`);
}

function wallet(role: "agent" | "owner") {
  return createWalletClient({ account: account(role), chain: celo, transport: http(RPC) });
}

export function cngn(n: bigint | string | number) {
  return formatUnits(BigInt(n), 6);
}

function memoText(memo: string) {
  try { return hexToString(memo as `0x${string}`).replace(/\0/g, "") || memo.slice(0, 10); }
  catch { return memo.slice(0, 10); }
}

function labels(addr: string) {
  const a = addr.toLowerCase();
  const map: Record<string, string> = {
    [MEMBER.toLowerCase()]: "Sam",
    [VENDOR.toLowerCase()]: "Domain & tools",
    [PAYEE.toLowerCase()]: "Contractor",
    "0x9ebdeb2b8a0d1cd3abfca49d78ffa281de02aaf6": "Agent",
    "0xca9774d53057950dbb210f0218ff72b4ef69cd56": "Ada",
    "0x5aeadd9da2ba4cee68bb489036ffb6851d09a22d": "Altana wallet",
  };
  return map[a] || `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

async function sendTagged(role: "agent" | "owner", data: `0x${string}`, opts: { to?: `0x${string}`; gas?: bigint } = {}) {
  const to = opts.to || POT;
  const tagged = withTag(data);
  if (!readTag(tagged)?.codes?.includes(TAG)) throw new Error("tag missing");
  const acc = account(role);
  const gas = opts.gas || (await publicClient.estimateGas({ account: acc.address, to, data: tagged })) * 5n / 4n;
  const hash = await wallet(role).sendTransaction({ to, data: tagged, gas });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const tx = await publicClient.getTransaction({ hash });
  if (!readTag(tx.input)?.codes?.includes(TAG)) throw new Error("mined tag missing");
  return { hash, status: receipt.status, receipt };
}

async function revertReason(data: `0x${string}`) {
  try {
    await publicClient.call({ account: account("agent").address, to: POT, data: withTag(data) });
    return "";
  } catch (err: any) {
    const raw = err?.data || err?.cause?.data || err?.cause?.cause?.data;
    if (typeof raw === "string" && /^0x[0-9a-fA-F]+$/.test(raw)) {
      try { return decodeErrorResult({ abi: potAbi, data: raw as `0x${string}` }).errorName; } catch {}
    }
    return err?.shortMessage || err?.message || "reverted";
  }
}

const memo = (s: string) => stringToHex(s, { size: 32 });

export type ActivityItem = {
  id: string; kind: "payment" | "approval" | "payout" | "funding";
  title: string; detail: string; amount?: string; to?: string;
  actor: string; txHash: string; blockNumber: string; requestId?: string;
};

export async function getActivity(): Promise<ActivityItem[]> {
  // forno rejects eth_getLogs ranges over 5,000 blocks; walk the range.
  const latest = await publicClient.getBlockNumber();
  const logs: any[] = [];
  for (let from = DEPLOY_BLOCK; from <= latest; from += 5000n) {
    const to = from + 4999n > latest ? latest : from + 4999n;
    const chunk = await publicClient.getContractEvents({ address: POT, abi: potAbi, fromBlock: from, toBlock: to });
    logs.push(...chunk);
  }
  const items: ActivityItem[] = [];
  for (const log of logs) {
    const a: any = log.args || {};
    const base = { id: `${log.transactionHash}-${log.logIndex}`, txHash: log.transactionHash, blockNumber: log.blockNumber?.toString() || "" };
    if (log.eventName === "Spent") {
      items.push({ ...base, kind: "payment", title: `Card payment · ${labels(a.member)}`, detail: `${memoText(a.memo)} · ${labels(a.to)}`, amount: cngn(a.amount), to: a.to, actor: "Agent · inside card" });
    } else if (log.eventName === "Paid") {
      items.push({ ...base, kind: "payout", title: "Payday", detail: `${memoText(a.memo)} · ${labels(a.payee)}`, amount: cngn(a.amount), to: a.payee, actor: "Agent · payday" });
    } else if (log.eventName === "ApprovalRequested") {
      items.push({ ...base, kind: "approval", title: "Refused spend · owner approval needed", detail: `${labels(a.member)} → ${labels(a.to)} · ${memoText(a.memo)}`, amount: cngn(a.amount), to: a.to, actor: "Agent · over cap", requestId: a.id });
    } else if (log.eventName === "Approved") {
      items.push({ ...base, kind: "approval", title: "Owner approved", detail: `request ${a.id.slice(0, 10)}…`, actor: "Ada", requestId: a.id });
    } else if (log.eventName === "Retried") {
      items.push({ ...base, kind: "payout", title: "Approved payout", detail: `request ${a.id.slice(0, 10)}…`, actor: "Ada → Agent", requestId: a.id });
    } else if (log.eventName === "Deposited") {
      items.push({ ...base, kind: "funding", title: "Vessel funded", detail: labels(a.by), amount: cngn(a.amount), actor: "Depositor" });
    }
  }
  return items.sort((x, y) => Number(y.blockNumber) - Number(x.blockNumber)).slice(0, 40);
}

export async function getState() {
  const [balance, cardRaw, spent, remaining, allowed, paydayCap, paydaySpent, payeeOk, agent, activity] = await Promise.all([
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "balance" }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "cards", args: [MEMBER] }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "spent", args: [MEMBER] }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "remaining", args: [MEMBER] }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "allowed", args: [MEMBER, VENDOR] }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "paydayCap" }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "paydaySpent" }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "payees", args: [PAYEE] }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "agent" }),
    getActivity(),
  ]);
  const c: any = cardRaw;
  const cap = Array.isArray(c) ? c[0] : c.cap;
  const periodStart = Array.isArray(c) ? c[1] : c.periodStart;
  const periodDays = Array.isArray(c) ? c[2] : c.periodDays;
  const active = Array.isArray(c) ? c[3] : c.active;
  return {
    pot: POT, member: MEMBER, vendor: VENDOR, payee: PAYEE, agent,
    balance: cngn(balance),
    card: { cap: cngn(cap), spent: cngn(spent), remaining: cngn(remaining), periodStart: Number(periodStart), periodDays: Number(periodDays), active, allowed },
    payday: { cap: cngn(paydayCap), spent: cngn(paydaySpent), payeeAllowed: payeeOk, payee: PAYEE },
    activity,
  };
}

export async function spend(action: "domain" | "design") {
  const amount = action === "domain" ? 20n * UNIT : 90n * UNIT;
  const data = encodeFunctionData({ abi: potAbi, functionName: "spend", args: [MEMBER, VENDOR, amount, memo(action === "domain" ? "domain-renewal" : "design-tool")] });
  if (action === "design") {
    const reason = await revertReason(data);
    const result = await sendTagged("agent", data, { gas: 250_000n });
    if (result.status === "success") return { ok: true, hash: result.hash, amount: cngn(amount) };
    const reqData = encodeFunctionData({ abi: potAbi, functionName: "requestSpend", args: [MEMBER, VENDOR, amount, memo("design-tool")] });
    const req = await sendTagged("agent", reqData);
    const requested = parseEventLogs({ abi: potAbi, eventName: "ApprovalRequested", logs: req.receipt.logs });
    return { ok: false, error: reason || "OverCap", hash: result.hash, requestId: requested[0]?.args.id || null, amount: cngn(amount) };
  }
  const result = await sendTagged("agent", data);
  return { ok: result.status === "success", hash: result.hash, amount: cngn(amount), error: result.status === "success" ? null : await revertReason(data) };
}

export async function approveRequest(id: `0x${string}`) {
  const approveData = encodeFunctionData({ abi: potAbi, functionName: "approve", args: [id] });
  const approve = await sendTagged("owner", approveData);
  if (approve.status !== "success") return { ok: false, approveHash: approve.hash, error: "approve failed" };
  const retryData = encodeFunctionData({ abi: potAbi, functionName: "retry", args: [id] });
  const retry = await sendTagged("agent", retryData);
  return { ok: retry.status === "success", approveHash: approve.hash, retryHash: retry.hash, error: retry.status === "success" ? null : await revertReason(retryData) };
}

export async function getRequest(id: string) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(id)) return null;
  const raw: any = await publicClient.readContract({ address: POT, abi: potAbi, functionName: "requestOf", args: [id as `0x${string}`] });
  const member = Array.isArray(raw) ? raw[0] : raw.member;
  const to = Array.isArray(raw) ? raw[1] : raw.to;
  const amount = Array.isArray(raw) ? raw[2] : raw.amount;
  const reqMemo = Array.isArray(raw) ? raw[3] : raw.memo;
  const approved = Array.isArray(raw) ? raw[4] : raw.approved;
  const executed = Array.isArray(raw) ? raw[5] : raw.executed;
  const remaining = await publicClient.readContract({ address: POT, abi: potAbi, functionName: "remaining", args: [MEMBER] });
  const activity = (await getActivity()).filter((a) => a.requestId?.toLowerCase() === id.toLowerCase());
  const payoutHash = activity.find((a) => a.title === "Approved payout")?.txHash || null;
  return {
    id, member, to, amount: cngn(amount), memo: memoText(reqMemo), approved, executed: executed || Boolean(payoutHash),
    remaining: cngn(remaining), reason: BigInt(amount) > remaining ? "OverCap" : "policy refusal",
    activity,
    payoutHash,
  };
}

export async function runPayday() {
  const amount = 30n * UNIT;
  const data = encodeFunctionData({ abi: potAbi, functionName: "pay", args: [PAYEE, amount, memo("contractor-payday")] });
  const result = await sendTagged("agent", data);
  return { ok: result.status === "success", hash: result.hash, amount: cngn(amount), error: result.status === "success" ? null : await revertReason(data) };
}

export async function getPayday() {
  const [cap, spent, allowed, activity] = await Promise.all([
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "paydayCap" }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "paydaySpent" }),
    publicClient.readContract({ address: POT, abi: potAbi, functionName: "payees", args: [PAYEE] }),
    getActivity(),
  ]);
  return { cap: cngn(cap), spent: cngn(spent), allowed, payee: PAYEE, amount: "30.000000", receipts: activity.filter((a) => a.title === "Payday" && a.to?.toLowerCase() === PAYEE.toLowerCase()) };
}
