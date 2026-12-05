"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function PaydayButton() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const router = useRouter();
  async function run() {
    setBusy(true); setResult(null);
    try { const r = await fetch("/api/payday", { method: "POST" }); const j = await r.json(); setResult(j); router.refresh(); }
    catch (e: any) { setResult({ error: e?.message || "failed" }); }
    setBusy(false);
  }
  return <div className="mt-6"><button onClick={run} disabled={busy} className="rounded bg-black px-5 py-3 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Paying…" : "Run payday"}</button>{result && (result.ok ? <div className="mt-4 rounded border border-green-300 bg-green-50 p-3 text-sm"><p className="font-semibold">Paid {result.amount} cNGN.</p><p className="mono break-all">{result.hash}</p></div> : <div className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"><p className="font-semibold">{result.error || "Failed"}</p></div>)}</div>;
}
