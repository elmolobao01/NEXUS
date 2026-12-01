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
    if(profiles.length!==1||!["CLIENT_ADMIN","NEXUS_ROOT","NEXUS_ADMIN"].includes(profiles[0].profile)||!profiles[0].organization_id) return reply({message:"Acesso não autorizado."},403);
    const org=encodeURIComponent(profiles[0].organization_id);
    const organizations=await rows(`nexus_organizations?select=id&status=eq.active&id=eq.${org}`);
    if(organizations.length!==1) return reply({message:"Organização indisponível."},403);
    const clients=await rows(`nexus_clients?select=id&organization_id=eq.${org}&status=eq.active&limit=501`);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const contracts=clients.length?await rows(`nexus_contracts?select=id,start_date,end_date,duration_months,billing_exempt,net_value,gross_value,nexus_contract_items(catalog_snapshot,nexus_products(id,name,code,active))&client_id=in.(${clients.map(c=>encodeURIComponent(c.id)).join(',')})&status=eq.active&start_date=lte.${today}&or=(end_date.is.null,end_date.gte.${today})&limit=501`):[];
    const products=new Map();
    for(const c of contracts) for(const i of c.nexus_contract_items||[]) {const p=i.nexus_products;if(p?.id) products.set(p.id,{id:p.id,nome:i.catalog_snapshot?.name||p.name,code:p.code});}
    const produtos=[...products.values()];
    const monthly=(field)=>contracts.reduce((sum,c)=>sum+(c.billing_exempt?0:Number(c[field]||0)/Number(c.duration_months||1)),0);
    const ends=contracts.map(c=>c.end_date).filter(Boolean).sort();
    return reply({plano:produtos.map(p=>p.nome).join(' + ')||'Sem contratação vigente',modalidade:contracts.length&&contracts.every(c=>c.billing_exempt)?'Isento de cobrança':'Contratação vigente',valorMensal:monthly('net_value'),economiaMensal:contracts.every(c=>c.billing_exempt)?null:monthly('gross_value')-monthly('net_value'),renovacaoEm:ends[0]||null,status:contracts.length?'ativa':'sem contrato vigente',produtos,modulos:commercialScope(produtos),facilities:produtos.filter(p=>['CHATBOT_BASIC','CHATBOT_AI'].includes(p.code)),limites:{}});
  } catch {return reply({message:"Não foi possível consultar a contratação."},503);}
}
