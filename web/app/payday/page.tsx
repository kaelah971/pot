import Link from "next/link";
import { getPayday } from "@/lib/chain";
import PaydayButton from "@/components/payday-button";

export const dynamic = "force-dynamic";

export default async function PaydayPage() {
  const p = await getPayday();
  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm">← Team</Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-black/50">Payday</p>
        <h1 className="mt-1 text-3xl font-black">Pay the people.</h1>
        <p className="mt-1 text-sm text-black/60">One allowlisted payee, paid directly from the Pot in cNGN.</p>
      </div>
      <section className="rounded-lg border border-black/10 bg-white p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold">Payees</h2>
          <p className="text-xs text-black/50">cap {p.cap} · spent {p.spent}</p>
        </div>
        <div className="mt-3 divide-y divide-black/10">
          <div className="flex items-center justify-between py-3">
            <div>
              <p className="font-semibold">Demo contractor</p>
              <p className="mono text-xs text-black/50">{p.payee}</p>
            </div>
            <p className="font-bold">{p.amount} cNGN</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-black/50">Currency: cNGN · allowlisted: {p.allowed ? "yes" : "no"}</p>
        <PaydayButton />
      </section>
      <section>
        <h2 className="text-lg font-bold">Receipts</h2>
        <div className="mt-3 divide-y divide-black/10 rounded-lg border border-black/10 bg-white">
          {p.receipts.length === 0 && <p className="p-4 text-sm text-black/50">No payday has run yet.</p>}
          {p.receipts.map((a: any) => (
            <div key={a.id} className="p-4">
              <div className="flex justify-between">
                <p className="text-sm font-semibold">{a.title}</p>
                <p className="text-sm font-bold">{a.amount} cNGN</p>
              </div>
              <p className="text-xs text-black/50">{a.actor}</p>
              <a href={`https://celoscan.io/tx/${a.txHash}`} target="_blank" className="mono mt-1 block break-all text-xs text-black/50">{a.txHash}</a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
