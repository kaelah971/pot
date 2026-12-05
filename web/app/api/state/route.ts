import { NextResponse } from "next/server";
import { getState } from "@/lib/chain";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  try { return NextResponse.json(await getState()); }
  catch (e: any) { return NextResponse.json({ error: e?.shortMessage || e?.message || "failed" }, { status: 500 }); }
}
