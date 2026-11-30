export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const officialPhoneId = "1453993444467017";
const officialOrgId = "11de735a-4dfb-4b8d-b817-bda83d6df03a";

async function authorized(request, action) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !anon || !service) return reply({ message: "Serviço não configurado." }, 503);
  const token = request.cookies.get("nexus_admin_access_token")?.value;
  if (!token) return reply({ message: "Faça login na PLENIUM." }, 401);
  try {
    const identity = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    if (!identity.ok) return reply({ message: "Sessão inválida." }, 401);
    const user = await identity.json();
    if (!user?.id) return reply({ message: "Sessão inválida." }, 401);
    const headers = { apikey: service, Authorization: `Bearer ${service}` };
    const membership = await fetch(`${base}/rest/v1/nexus_user_profiles?select=profile,active,organization_id&user_id=eq.${encodeURIComponent(user.id)}&active=eq.true`, { headers, cache: "no-store" });
    if (!membership.ok) return reply({ message: "Não foi possível validar permissões." }, 503);
    const profiles = await membership.json();
    if (!Array.isArray(profiles) || !profiles.some((p) => p.profile === "NEXUS_ROOT" && p.active === true && p.organization_id === "7ca2ee92-6b12-4f54-ba7b-986bab2f9434")) {
      return reply({ message: "Acesso ROOT necessário." }, 403);
    }
    return await action({base,headers,user});
  } catch { return reply({message:"Falha temporária na central comercial."},503); }
}
const table = base => `${base}/rest/v1/nexus_commercial_handoffs`;
export async function GET(request) {
 return authorized(request,async ({base,headers})=>{
  const r=await fetch(`${table(base)}?select=id,contact_phone,proposal,status,created_at,updated_at,assigned_to&order=created_at.desc&limit=100`,{headers,cache:'no-store'});
  if(!r.ok)return reply({message:'Consulta indisponível.'},503);
  const rows=await r.json();
  const count=await fetch(`${table(base)}?status=eq.nova&select=id&limit=1`,{headers:{...headers,Prefer:'count=exact'},cache:'no-store'});
  const total=count.ok?Number(count.headers.get('content-range')?.split('/')[1]):NaN;
  return reply({rows,newCount:Number.isFinite(total)?total:null});
 });
}
const transitions={nova:['em_atendimento'],em_atendimento:['aguardando_cliente','contratado','nao_convertido'],aguardando_cliente:['em_atendimento','contratado','nao_convertido']};
export async function PATCH(request) {
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({message:'Origem inválida.'},403);
 return authorized(request,async ({base,headers,user})=>{
  const {id,from,to}=await request.json();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'')||!Object.hasOwn(transitions,from)||!transitions[from].includes(to))return reply({message:'Transição inválida.'},400);
  const r=await fetch(`${table(base)}?id=eq.${id}&status=eq.${from}`,{method:'PATCH',headers:{...headers,'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify({status:to,updated_at:new Date().toISOString(),...(to==='em_atendimento'?{assigned_to:user.id}:{})})});
  if(!r.ok)return reply({message:'Atualização indisponível.'},503);
  const rows=await r.json();
  return rows.length===1?reply({ok:true}):reply({message:'Solicitação já atualizada. Recarregue.'},409);
 });
}
