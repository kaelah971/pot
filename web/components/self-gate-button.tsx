"use client";
import { useState } from "react";
export default function SelfGateButton() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  async function ask() {
    setBusy(true); setResult(null);
    try {
      const r = await fetch("/api/agent/spend", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ intent: "domain-renewal" }) });
      setResult({ status: r.status, body: await r.json() });
    } catch (e: any) { setResult({ status: 0, body: { error: e?.message || "failed" } }); }
    setBusy(false);
  }
  return <div className="mt-4"><button onClick={ask} disabled={busy} className="rounded border border-black/20 bg-white px-4 py-2 text-sm font-semibold">{busy ? "Asking…" : "Ask as an unsigned agent"}</button>{result && <div className={`mt-3 rounded border p-3 text-sm ${result.status === 401 ? "border-red-300 bg-red-50 text-red-800" : "border-green-300 bg-green-50 text-green-900"}`}><p className="font-semibold">{result.status} {result.body.error || "served"}</p><p>{result.body.detail || (result.body.price ? `price ${result.body.price.amount} cNGN` : "")}</p></div>}</div>;
}
