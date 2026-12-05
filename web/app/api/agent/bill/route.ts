import { NextResponse } from "next/server";
import { verifySelfRequest } from "@/lib/self";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DELIVERY = {
  status: "SUCCESS",
  requestId: "202612050534olza1uh0tmsu",
  txHash: "0xe5cfe1d6734127f15e3c29f7adbed002f1ffdfc26854807521d4201a73b683e8",
  note: "Real AbaPay Airtel 100 NGN bill delivered earlier; this gate serves its receipt. It is not a new bill.",
};

export async function POST(req: Request) {
  try {
    const { raw, result } = await verifySelfRequest(req);
    if (!result.valid) {
      return NextResponse.json({ error: "self_agent_required", detail: result.error || "not verified" }, { status: 401 });
    }
    const bill = JSON.parse(raw || "{}");
    const upstream = await fetch("https://agents.abapays.com/api/pay/x402", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Agent-Name": "Vessel", "X-Agent-Id": result.agentId?.toString() || "" },
      body: JSON.stringify({
        serviceID: bill.serviceID || "mtn",
        serviceCategory: bill.serviceCategory || "AIRTIME",
        network: bill.network || "MTN",
        billersCode: bill.billersCode || "08012345678",
        nairaAmount: bill.nairaAmount || 100,
        token: "USDT",
        blockchain: "CELO",
        wallet_address: result.agentAddress,
      }),
    });
    const text = await upstream.text();
    let challenge: any = null;
    try { challenge = JSON.parse(text); } catch {}
    const price = challenge?.accepts?.[0] || null;
    return NextResponse.json({
      ok: true,
      self: { agentId: result.agentId?.toString(), address: result.agentAddress, agentKey: result.agentKey },
      upstreamStatus: upstream.status,
      price,
      delivery: DELIVERY,
    });
  } catch (e: any) {
    return NextResponse.json({ error: "self_agent_required", detail: e?.shortMessage || e?.message || "verification failed" }, { status: 401 });
  }
}
