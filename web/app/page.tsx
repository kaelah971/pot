"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SelfGateButton from "@/components/self-gate-button";

type State = any;

export default function TeamPage() {
  const [state, setState] = useState<State>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "state failed");
      setState(j); setError(null);
    } catch (e: any) { setError(e?.message || "state failed"); }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function run(action: "domain" | "design") {
    setBusy(action); setResult(null); setError(null);
    try {
      const r = await fetch("/api/spend", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const j = await r.json();
      setResult({ action, ...j });
      await load();
    } catch (e: any) { setError(e?.message || "spend failed"); }
    setBusy(null);
  }

  if (!state) return <p className="text-sm text-black/60">Loading onchain state…</p>;

  return (
    <div className="space-y-8">
      <section>
        <p className="text-xs font-semibold uppercase tracking-widest text-black/50">Team money</p>
        <div className="mt-2 flex items-end gap-2">
          <h1 className="text-4xl font-black">{state.balance}</h1>
          <span className="pb-1 text-sm font-semibold">cNGN</span>
        </div>
        <p className="mt-1 text-sm text-black/60">Vessel · <span className="mono">Pot contract {state.pot}</span> · live from Celo</p>
      </section>

      <section className="rounded-lg border border-black/10 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-black/50">Sam’s card</p>
            <p className="mt-1 text-lg font-bold">{state.card.cap} cNGN / {state.card.periodDays} days</p>
          </div>
          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${state.card.active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{state.card.active ? "active" : "inactive"}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded bg-black/[0.03] p-3"><p className="text-black/50">Remaining</p><p className="text-xl font-bold">{state.card.remaining}</p></div>
          <div className="rounded bg-black/[0.03] p-3"><p className="text-black/50">Spent</p><p className="text-xl font-bold">{state.card.spent}</p></div>
        </div>
        <p className="mt-3 text-sm text-black/60">Vendor allowlist: <span className="font-semibold text-black">{state.card.allowed ? "Domain & tools" : "not allowed"}</span></p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button onClick={() => run("domain")} disabled={!!busy} className="rounded bg-black px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">{busy === "domain" ? "Paying…" : "Renew the domain · 20"}</button>
          <button onClick={() => run("design")} disabled={!!busy} className="rounded border border-black/20 bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40">{busy === "design" ? "Trying…" : "Renew the design tool · 90"}</button>
        </div>
        {error && <div className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {result?.ok && <div className="mt-4 rounded border border-green-300 bg-green-50 p-3 text-sm"><p className="font-semibold">Paid {result.amount} cNGN.</p><a href={`https://celoscan.io/tx/${result.hash}`} target="_blank" className="mono break-all text-green-900">{result.hash}</a></div>}
        {result && !result.ok && result.error && <div className="mt-4 rounded border border-red-400 bg-red-50 p-3 text-sm text-red-900"><p className="text-base font-bold">Refused onchain: {result.error}</p><p className="mt-1">{result.amount} cNGN is over the card’s remaining {state.card.remaining} cNGN. No funds moved.</p><a href={`https://celoscan.io/tx/${result.hash}`} target="_blank" className="mono break-all">{result.hash}</a>{result.requestId && <p className="mt-2"><Link href={`/approve/${result.requestId}`} className="font-semibold">Owner approval needed →</Link></p>}</div>}
      </section>

      <section className="rounded-lg border border-black/10 bg-white p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-black/50">Self Agent ID gate</p>
        <p className="mt-1 text-sm text-black/60">No Self ID, no price, no service. This is the unsigned branch.</p>
        <SelfGateButton />
      </section>

      <section>
        <div className="flex items-baseline justify-between"><h2 className="text-lg font-bold">Activity</h2><span className="text-xs text-black/50">Vessel events · no database</span></div>
        <div className="mt-3 divide-y divide-black/10 rounded-lg border border-black/10 bg-white">
          {state.activity.length === 0 && <p className="p-4 text-sm text-black/50">No Vessel events yet.</p>}
          {state.activity.map((a: any) => (
            <div key={a.id} className="p-4">
              <div className="flex items-start justify-between gap-4"><p className="text-sm font-semibold">{a.title}</p>{a.amount && <p className="text-sm font-bold">{a.amount} cNGN</p>}</div>
              <p className="mt-1 text-sm text-black/60">{a.detail}</p>
              <p className="mt-1 text-xs text-black/45">{a.actor} · block {a.blockNumber}</p>
              <a href={`https://celoscan.io/tx/${a.txHash}`} target="_blank" className="mono mt-1 block break-all text-xs text-black/50">{a.txHash}</a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
