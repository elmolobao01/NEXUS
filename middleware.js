import { refreshAdmin, setAdminTokens, renewedContext } from "./src/lib/auth/admin-refresh";
import { validLease, needsRefresh, refreshPortal, setPortalTokens } from "./src/lib/auth/portal-lease";
import { NextResponse } from "next/server";

const ADMIN_PROFILES = new Set(["NEXUS_ROOT", "NEXUS_ADMIN"]);
const CLIENT_PROFILES = new Set(["CLIENT_ADMIN", "MANAGER", "SUPERVISOR", "OPERATOR", "VIEWER"]);

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  const api = pathname.startsWith("/api/");
  const scope = pathname.startsWith("/admin") || pathname.startsWith("/api/admin/") || pathname === "/api/auth/admin-heartbeat" || pathname === "/api/portal-sessions" || (pathname === "/api/auth/session" && request.nextUrl.searchParams.get("scope") === "admin") ? "admin" : "portal";
  const denied = () => api ? NextResponse.json({message:"Sessão inválida."},{status:401}) : NextResponse.redirect(new URL("/login",request.url));
  const token = request.cookies.get(`nexus_${scope}_access_token`)?.value;
  const profile = request.cookies.get(`nexus_${scope}_profile`)?.value;

  if (!token || !profile) {
    if(api) return denied();
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if(scope === "admin" && !ADMIN_PROFILES.has(profile)) return api ? NextResponse.json({message:"Acesso negado."},{status:403}) : NextResponse.redirect(new URL(CLIENT_PROFILES.has(profile)?"/portal":"/acesso-negado",request.url));
  if(pathname === "/api/auth/admin-heartbeat" && (request.method !== "POST" || request.headers.get("origin") !== request.nextUrl.origin)) return NextResponse.json({message:"Origem inválida."},{status:403});
  if(scope === "admin" && needsRefresh(token)) {
    try {
      const result=await refreshAdmin(token,request.cookies.get("nexus_admin_refresh_token")?.value);
      if(result.status===401) return denied();
      if(result.status!==200) return NextResponse.json({message:"Autenticação temporariamente indisponível."},{status:503});
      const context=await renewedContext(request.cookies.get("plenium_master_context")?.value,token,result.data.access_token);
      request.cookies.set("nexus_admin_access_token",result.data.access_token);
      request.cookies.set("nexus_admin_refresh_token",result.data.refresh_token);
      if(context) request.cookies.set("plenium_master_context",context);
      const response=NextResponse.next({request:{headers:request.headers}});
      setAdminTokens(response,result.data,profile,request.cookies.get("nexus_admin_organization")?.value);
      if(context) response.cookies.set("plenium_master_context",context,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:2592000});
      return response;
    } catch { return NextResponse.json({message:"Autenticação temporariamente indisponível."},{status:503}); }
  }
  // Roteamento contextual: se um usuário autenticado tentar abrir o ambiente
  // errado, o NEXUS o conduz automaticamente ao ambiente correspondente.
  if (pathname.startsWith("/admin") && CLIENT_PROFILES.has(profile)) {
    return NextResponse.redirect(new URL("/portal", request.url));
  }

  if (pathname.startsWith("/admin") && !ADMIN_PROFILES.has(profile)) {
    return NextResponse.redirect(new URL("/acesso-negado", request.url));
  }

  if (pathname.startsWith("/portal") && !CLIENT_PROFILES.has(profile) && !ADMIN_PROFILES.has(profile)) {
    return NextResponse.redirect(new URL("/acesso-negado", request.url));
  }

  if(scope === 'portal') {
    try {
      if(!await validLease(token)) return denied();
      if(needsRefresh(token)) {
        const result=await refreshPortal(token,request.cookies.get('nexus_portal_refresh_token')?.value);
        if(result.status===401) return denied();
        if(result.status!==200) return new NextResponse('Autenticação temporariamente indisponível. Atualize a página.',{status:503});
        request.cookies.set('nexus_portal_access_token',result.data.access_token);
        request.cookies.set('nexus_portal_refresh_token',result.data.refresh_token);
        const response=NextResponse.next({request:{headers:request.headers}});
        setPortalTokens(response,{...result.data,profile,organization:request.cookies.get('nexus_portal_organization')?.value},request.cookies.get('nexus_portal_remember')?.value==='1');
        return response;
      }
    } catch { return new NextResponse('Autenticação temporariamente indisponível. Atualize a página.',{status:503}); }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/portal/:path*", "/api/admin/:path*", "/api/auth/admin-heartbeat", "/api/portal-sessions", "/api/auth/session"],
};
