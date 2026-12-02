import { validLease } from "@/lib/auth/portal-lease";
import {db} from '@/lib/finance/service.mjs';
import {PLATFORM,OPERATION} from '@/lib/auth/master-context';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export async function GET(request){
 const base=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 const token=request.cookies.get('nexus_portal_access_token')?.value;
 if(!token||!await validLease(token).catch(()=>false))return reply({message:'Sessão inválida.'},401);
 if(!base||!key)return reply({message:'Serviço indisponível.'},503);
 try{
  const auth=await fetch(`${base}/auth/v1/user`,{headers:{apikey:key,Authorization:`Bearer ${token}`},cache:'no-store'});
  if(!auth.ok)return reply({message:'Sessão inválida.'},401);
  const user=await auth.json();if(!uuid(user.id))return reply({message:'Sessão inválida.'},401);
  const profiles=await db(`nexus_user_profiles?select=organization_id,profile&user_id=eq.${user.id}&active=eq.true&limit=2`);
  const p=profiles[0];
  if(profiles.length!==1||p.profile!=='CLIENT_ADMIN'||!uuid(p.organization_id)||[PLATFORM,OPERATION].includes(p.organization_id))return reply({message:'Acesso não autorizado.'},403);
  const org=await db(`nexus_organizations?select=id&id=eq.${p.organization_id}&status=eq.active&limit=1`);
  if(org.length!==1)return reply({message:'Organização indisponível.'},403);
  // Read-only release gate; never expose sandbox or internal scheduled titles.
  if(process.env.FINANCE_PORTAL_ENABLED!=='true')return reply({rows:[],available:false});
  const rows=[];
  for(let offset=0;;offset+=200){
   const page=await db(`nexus_finance_titles?select=id,description,due_date,amount_cents,status,paid_at,billing_type,invoice_url,client:nexus_clients!inner(organization_id)&client.organization_id=eq.${p.organization_id}&environment=eq.production&status=in.(open,overdue,confirmed,paid,refunded,cancelled)&provider_id=not.is.null&order=due_date.desc,id.desc&limit=200&offset=${offset}`);
   rows.push(...page.map(({client,...t})=>t));
   if(page.length<200)break;
  }
  return reply({rows,available:true});
 }catch{return reply({message:'Não foi possível consultar o financeiro.'},503);}
}
