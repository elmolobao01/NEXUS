import { digest, leaseRpc } from "@/lib/auth/portal-lease";
export async function POST(request) {
 if(request.headers.get("origin")!==new URL(request.url).origin) return Response.json({ok:false},{status:403});
 const token=request.cookies.get("nexus_portal_access_token")?.value;
 if(!token) return Response.json({ok:false},{status:401});
 try { const ok=await leaseRpc("touch",{p_hash:await digest(token)}); return Response.json({ok},{status:ok?200:409}); }
 catch { return Response.json({ok:false},{status:503}); }
}
