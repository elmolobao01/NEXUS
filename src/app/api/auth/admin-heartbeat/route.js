export async function POST(request) {
  if(request.headers.get("origin")!==new URL(request.url).origin) return Response.json({ok:false},{status:403});
  // Middleware renews only near expiry; protected APIs retain their own authorization.
  return new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
}
