import { NextResponse } from "next/server";
export async function POST(request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({message:"Origem inválida."},{status:403});
  const scope = request.nextUrl.searchParams.get("scope");
  if (!["admin", "portal"].includes(scope)) return NextResponse.json({message:"Ambiente inválido."},{status:400});
  const response = NextResponse.json({ok:true});
  const names = ["access_token","refresh_token","profile","organization"].map(key=>`nexus_${scope}_${key}`);
  if(scope === "admin") names.push("plenium_master_context");
  for(const name of names) response.cookies.set(name,"",{httpOnly:true,secure:process.env.NODE_ENV === "production",sameSite:"lax",path:"/",maxAge:0});
  return response;
}
