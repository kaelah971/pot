import { NextResponse } from "next/server";
import { runPayday } from "@/lib/chain";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST() {
  try { return NextResponse.json(await runPayday()); }
  catch (e: any) { return NextResponse.json({ error: e?.shortMessage || e?.message || "failed" }, { status: 500 }); }
}
