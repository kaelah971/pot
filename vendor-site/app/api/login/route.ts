import { NextResponse } from "next/server";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 const {username,password}=await req.json().catch(()=>({}));
 const ok=username===process.env.VENDOR_EMAIL && password===process.env.VENDOR_PASSWORD;
 if(!ok) return NextResponse.json({error:"Wrong email or password"},{status:401});
 console.log(JSON.stringify({event:"vessel_vendor_login_success",username,at:new Date().toISOString()}));
 const res=NextResponse.json({ok:true});
 res.cookies.set("vendor_session",process.env.VENDOR_SESSION||"vessel-vendor-session",{httpOnly:true,sameSite:"lax",path:"/",maxAge:900});
 return res;
}
