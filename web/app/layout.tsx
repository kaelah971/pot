import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
export const metadata: Metadata = { title: "Vessel — team money, onchain", description: "An agent that runs a small company's money." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><header className="border-b border-black/10 bg-white"><div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3"><Link href="/" className="text-lg font-bold no-underline">Vessel</Link><nav className="flex gap-4 text-sm"><Link href="/">Team</Link><Link href="/payday">Payday</Link></nav></div></header><main className="mx-auto max-w-3xl px-4 py-6">{children}</main></body></html>;
}
