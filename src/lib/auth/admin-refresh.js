import { claims, needsRefresh } from "./portal-lease.js";
export { needsRefresh };
const age=2592000;
export async function refreshAdmin(token, refresh) {
  const old=claims(token);
  if(!refresh || !old.sub || !old.session_id) return {status:401};
  const base=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!base||!key) return {status:503};
  const r=await fetch(`${base}/auth/v1/token?grant_type=refresh_token`,{method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:refresh}),cache:"no-store"});
  if(!r.ok) return {status:[400,401,403].includes(r.status)?401:503};
  const data=await r.json(), next=claims(data.access_token);
  if(!data.refresh_token||next.sub!==old.sub||next.session_id!==old.session_id||!(next.exp>Date.now()/1000)) return {status:401};
  return {status:200,data};
}
export function setAdminTokens(response,data,profile,organization) {
  const opts={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:age};
  for(const [name,value] of Object.entries({access_token:data.access_token,refresh_token:data.refresh_token,profile,organization})) if(value) response.cookies.set(`nexus_admin_${name}`,value,opts);
}
// Preserve the signed ROOT context only when it was valid for the previous token.
export async function renewedContext(value,oldToken,newToken) {
  const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!secret||!value||!/^[a-f0-9]{64}$/.test(value)) return null;
  const enc=new TextEncoder(), key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
  const payload=t=>enc.encode(JSON.stringify([t,claims(t).sub,"11de735a-4dfb-4b8d-b817-bda83d6df03a"]));
  const bytes=Uint8Array.from(value.match(/../g),x=>parseInt(x,16));
  if(!await crypto.subtle.verify("HMAC",key,bytes,payload(oldToken))) return null;
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,payload(newToken))),x=>x.toString(16).padStart(2,"0")).join("");
}
