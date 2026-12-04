import { validLease } from "@/lib/auth/portal-lease";
import { commercialScope } from "@/lib/operational/scope.mjs";
export const dynamic = "force-dynamic";
const reply = (data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(request) {
  const base=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token=request.cookies.get("nexus_portal_access_token")?.value;
  if(!base||!key||!service) return reply({message:"Configuração indisponível."},503);
  if(!token || !await validLease(token).catch(()=>false)) return reply({message:"Sessão inválida."},401);
  try {
    const auth=await fetch(`${base}/auth/v1/user`,{headers:{apikey:key,Authorization:`Bearer ${token}`},cache:"no-store"});
    if(!auth.ok) return reply({message:"Sessão inválida."},401);
    const user=await auth.json();
    if(!user.id) return reply({message:"Sessão inválida."},401);
    const headers={apikey:service,Authorization:`Bearer ${service}`};
    async function rows(path){const r=await fetch(`${base}/rest/v1/${path}`,{headers,cache:"no-store"}); if(!r.ok) throw Error("Consulta indisponível"); const d=await r.json(); if(!Array.isArray(d)||d.length>=501) throw Error("Consulta incompleta"); return d;}
    const profiles=await rows(`nexus_user_profiles?select=organization_id,profile&user_id=eq.${encodeURIComponent(user.id)}&active=eq.true&limit=501`);
    if(profiles.length!==1||!["CLIENT_ADMIN","MANAGER","SUPERVISOR","OPERATOR","VIEWER"].includes(profiles[0].profile)||!profiles[0].organization_id) return reply({message:"Acesso não autorizado."},403);
    const org=encodeURIComponent(profiles[0].organization_id);
    const organizations=await rows(`nexus_organizations?select=id&status=eq.active&id=eq.${org}`);
    if(organizations.length!==1) return reply({message:"Organização indisponível."},403);
    const clients=await rows(`nexus_clients?select=id&organization_id=eq.${org}&status=eq.active&limit=501`);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const contractQuery=clients.length?rows(`nexus_contracts?select=id,nexus_contract_items(nexus_products(id,code))&client_id=in.(${clients.map(c=>encodeURIComponent(c.id)).join(',')})&status=eq.active&start_date=lte.${today}&or=(end_date.is.null,end_date.gte.${today})&limit=501`):Promise.resolve([]);
    const planQuery=fetch(`${base}/rest/v1/rpc/nexus_chatbot_entitlement`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({p_organization_id:profiles[0].organization_id}),cache:'no-store'}).then(async r=>{if(!r.ok)return null;const plan=await r.json();return ['CHATBOT_BASIC','CHATBOT_AI'].includes(plan)?plan:'NONE';}).catch(()=>null);
    const [contracts,chatPlan]=await Promise.all([contractQuery,planQuery]);
    const products=contracts.flatMap(c=>(c.nexus_contract_items||[]).map(i=>i.nexus_products).filter(Boolean));
    return reply({products:commercialScope(products),chatPlan});
  } catch {return reply({message:"Não foi possível consultar a contratação."},503);}
}
