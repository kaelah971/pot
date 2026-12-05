import Link from "next/link";
import { notFound } from "next/navigation";
import { getRequest } from "@/lib/chain";
import ApproveButton from "@/components/approve-button";

export const dynamic = "force-dynamic";

export default async function ApprovePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await getRequest(id);
  if (!req) notFound();
  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm">← Team</Link>
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-black/50">Approval request</p>
        <h1 className="mt-1 text-3xl font-black">{req.amount} cNGN</h1>
        <p className="mt-1 text-sm text-black/60">1 of 1 approvals · owner is Ada</p>
      </div>
      <section className="rounded-lg border border-red-300 bg-red-50 p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-red-700">Why it was refused</p>
        <p className="mt-2 text-xl font-bold text-red-900">{req.reason}</p>
        <p className="mt-1 text-sm text-red-800">
          {req.amount} cNGN exceeds Sam’s remaining card balance of {req.remaining} cNGN. The chain refused the spend; no funds moved.
        </p>
      </section>
      <section className="rounded-lg border border-black/10 bg-white p-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-black/50">Who</dt><dd className="font-semibold">Sam · {req.member}</dd></div>
          <div><dt className="text-black/50">What</dt><dd className="font-semibold">Domain & tools · {req.to}</dd></div>
          <div><dt className="text-black/50">Memo</dt><dd className="font-semibold">{req.memo}</dd></div>
          <div><dt className="text-black/50">Status</dt><dd className="font-semibold">{req.executed ? "paid" : req.approved ? "approved, waiting for agent" : "waiting for owner"}</dd></div>
        </dl>
        <p className="mono mt-4 break-all text-xs text-black/50">request {req.id}</p>
        {!req.executed && <ApproveButton id={req.id} />}
        {req.executed && (
          <div className="mt-5 rounded border border-green-300 bg-green-50 p-3 text-sm">
            <p className="font-semibold">Paid once.</p>
            {req.payoutHash && <a href={`https://celoscan.io/tx/${req.payoutHash}`} target="_blank" className="mono break-all">{req.payoutHash}</a>}
          </div>
        )}
      </section>
      <section>
        <h2 className="text-lg font-bold">Request trail</h2>
        <div className="mt-3 divide-y divide-black/10 rounded-lg border border-black/10 bg-white">
          {req.activity.length === 0 && <p className="p-4 text-sm text-black/50">No events yet.</p>}
          {req.activity.map((a: any) => (
            <div key={a.id} className="p-4">
              <p className="text-sm font-semibold">{a.title}</p>
              <p className="text-xs text-black/50">{a.actor}</p>
              <a href={`https://celoscan.io/tx/${a.txHash}`} target="_blank" className="mono mt-1 block break-all text-xs text-black/50">{a.txHash}</a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
