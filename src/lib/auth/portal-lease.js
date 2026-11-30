export async function digest(token) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
}
export async function leaseRpc(name, body) {
  const base=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw Error("Session service unavailable");
  const r=await fetch(`${base}/rest/v1/rpc/nexus_portal_${name}`,{method:"POST",headers:{apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
  if (!r.ok) throw Error("Session service unavailable");
  return await r.json() === true;
}
export async function validLease(token) {
  if (!token) return false;
  const base=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw Error("Session service unavailable");
  const hash=await digest(token);
  const r=await fetch(`${base}/rest/v1/nexus_portal_sessions?select=expires_at&token_hash=eq.${hash}&limit=1`,{headers:{apikey:key,Authorization:`Bearer ${key}`},cache:"no-store"});
  if (!r.ok) throw Error("Session service unavailable");
  return Date.parse((await r.json())?.[0]?.expires_at)>Date.now();
}
