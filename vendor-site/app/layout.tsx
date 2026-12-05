import type { Metadata } from "next";
export const metadata: Metadata = { title: "Loom Design — vendor demo", description: "A regular website with no API." };
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body style={{margin:0,background:"#f5f3ee",color:"#1b1a17",fontFamily:"ui-sans-serif, system-ui, sans-serif"}}>{children}</body></html>;}
