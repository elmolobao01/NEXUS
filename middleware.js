import { validLease, needsRefresh, refreshPortal, setPortalTokens } from "./src/lib/auth/portal-lease";
import { NextResponse } from "next/server";

const ADMIN_PROFILES = new Set(["NEXUS_ROOT", "NEXUS_ADMIN"]);
const CLIENT_PROFILES = new Set(["CLIENT_ADMIN", "MANAGER", "SUPERVISOR", "OPERATOR", "VIEWER"]);

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  const scope = pathname.startsWith("/admin") ? "admin" : "portal";
  const token = request.cookies.get(`nexus_${scope}_access_token`)?.value;
  const profile = request.cookies.get(`nexus_${scope}_profile`)?.value;

  if (!token || !profile) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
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
      if(!await validLease(token)) return NextResponse.redirect(new URL('/login',request.url));
      if(needsRefresh(token)) {
        const result=await refreshPortal(token,request.cookies.get('nexus_portal_refresh_token')?.value);
        if(result.status===401) return NextResponse.redirect(new URL('/login',request.url));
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
  matcher: ["/admin/:path*", "/portal/:path*"],
};
