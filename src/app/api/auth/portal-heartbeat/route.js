import { sessionHash, leaseRpc, needsRefresh, refreshPortal, setPortalTokens } from "@/lib/auth/portal-lease";
import { NextResponse } from "next/server";
export async function POST(request) {
 if(request.headers.get("origin")!==new URL(request.url).origin) return Response.json({ok:false},{status:403});
 const token=request.cookies.get("nexus_portal_access_token")?.value;
 const hash=await sessionHash(token);
 if(!hash) return Response.json({ok:false},{status:401});
 try {
  let data;
  if(needsRefresh(token)) {
   const result=await refreshPortal(token,request.cookies.get('nexus_portal_refresh_token')?.value);
   if(result.status!==200) return Response.json({ok:false},{status:result.status});
   data=result.data;
  }
  const ok=await leaseRpc('touch',{p_hash:hash});
  const response=NextResponse.json({ok},{status:ok?200:409});
  if(ok&&data) setPortalTokens(response,{...data,profile:request.cookies.get('nexus_portal_profile')?.value,organization:request.cookies.get('nexus_portal_organization')?.value},request.cookies.get('nexus_portal_remember')?.value==='1');
  return response;
 } catch { return Response.json({ok:false},{status:503}); }
}
