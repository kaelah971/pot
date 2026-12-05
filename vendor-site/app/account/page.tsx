import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export default async function Account(){
 const c=await cookies();
 if(c.get("vendor_session")?.value!==(process.env.VENDOR_SESSION||"vessel-vendor-session")) redirect("/login");
 return <main style={{maxWidth:560,margin:"0 auto",padding:"48px 20px"}}><p style={{fontSize:12,letterSpacing:2,textTransform:"uppercase",color:"#777"}}>Loom Design</p><h1 style={{fontSize:34,margin:"8px 0"}}>Design tool renewed</h1><p style={{fontSize:17,color:"#555"}}>Signed in as <b>sam@vessel.test</b>.</p><div style={{marginTop:24,padding:18,border:"1px solid #ccc",borderRadius:8,background:"#fff"}}><p style={{margin:0,fontWeight:700}}>Receipt DTL-2026-1205</p><p style={{margin:"6px 0 0",color:"#555"}}>Loom Design · Team plan · renewal confirmed by the site.</p></div><p style={{marginTop:28,fontSize:14,color:"#777"}}>This confirmation is rendered by Loom Design itself, not by Vessel or Agent Vault.</p></main>;
}
