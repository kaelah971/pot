import { NextResponse } from "next/server";
import { spend } from "@/lib/chain";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    const { action } = await req.json();
    if (action !== "domain" && action !== "design") return NextResponse.json({ error: "bad action" }, { status: 400 });
    return NextResponse.json(await spend(action));
  } catch (e: any) { return NextResponse.json({ error: e?.shortMessage || e?.message || "failed" }, { status: 500 }); }
}
