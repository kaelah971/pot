import { NextResponse } from "next/server";
import { verifySelfRequest } from "@/lib/self";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { result } = await verifySelfRequest(req);
    if (!result.valid) {
      return NextResponse.json({ error: "self_agent_required", detail: result.error || "not verified" }, { status: 401 });
    }
    return NextResponse.json({
      ok: true,
      service: "domain-renewal",
      price: { amount: "20", asset: "cNGN", chainId: 42220 },
      self: { agentId: result.agentId?.toString(), address: result.agentAddress, agentKey: result.agentKey },
    });
  } catch (e: any) {
    return NextResponse.json({ error: "self_agent_required", detail: e?.shortMessage || e?.message || "verification failed" }, { status: 401 });
  }
}
