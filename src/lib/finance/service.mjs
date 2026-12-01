import {isRequiredDocument,normalizeDocument} from '../../core/clientes/documentos.mjs';
import {paymentStatus} from './engine.mjs';
const base=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const env=process.env.FINANCE_ENVIRONMENT||'sandbox';
if(!['sandbox','production'].includes(env))throw Error('Ambiente financeiro inválido');
if(env==='production'&&process.env.FINANCE_PRODUCTION_ENABLED!=='true')throw Error('Produção financeira não liberada');
export async function db(path,method='GET',body){if(!base||!key)throw Error('Banco indisponível');const r=await fetch(`${base}/rest/v1/${path}`,{method,headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error('Operação financeira no banco falhou');return r.json();}
export async function asaas(path,method='GET',body,environment=env){if(!['sandbox','production'].includes(environment))throw Error('Ambiente inválido');const prod=environment==='production';const url=(prod?process.env.ASAAS_PRODUCTION_API_URL:process.env.ASAAS_API_URL)?.replace(/\/$/,'');const token=prod?process.env.ASAAS_PRODUCTION_API_KEY:process.env.ASAAS_API_KEY;if(url!==(prod?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3')||!token)throw Error('Asaas não configurado');const r=await fetch(url+path,{method,headers:{access_token:token,'Content-Type':'application/json','User-Agent':'PLENIUM-NEXUS'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok){const payload=await r.json().catch(()=>null);const code=String(payload?.errors?.[0]?.code||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60);const detail=String(payload?.errors?.[0]?.description||'').replace(/[\w.+-]+@[\w.-]+/g,'[email]').replace(/\d[\d.\/ -]{5,}\d/g,'[documento]').replace(/\$aact_[^\s]+/g,'[credencial]').slice(0,250);throw Error(`Asaas HTTP ${r.status} ${code} ${detail}`.trim());}return r.json();}
export const titles='nexus_finance_titles';
export async function sync(t,p){if(p.externalReference!==t.id||Math.round(Number(p.value)*100)!==t.amount_cents||!p.id||(t.provider_id&&t.provider_id!==p.id))throw Error('Divergência de cobrança');const status=p.deleted===true?'cancelled':paymentStatus(p.status);const rows=await db(`${titles}?id=eq.${t.id}&environment=eq.${t.environment}&status=eq.${t.status}&updated_at=eq.${encodeURIComponent(t.updated_at)}`,'PATCH',{provider_id:p.id,status,provider_status:p.status,invoice_url:p.invoiceUrl||null,bank_slip_url:p.bankSlipUrl||null,net_cents:p.netValue==null?null:Math.round(p.netValue*100),paid_at:p.paymentDate||null,updated_at:new Date().toISOString()});if(!rows.length)throw Error('Título alterado simultaneamente; repetir consulta');return rows;}
export const validClient=c=>!!c?.legal_name?.trim()&&isRequiredDocument(c.document_number,c.document_type);
export async function issue(t,actor=null){const [locked]=await db(`${titles}?id=eq.${t.id}&environment=eq.${env}&status=eq.${t.status}&updated_at=eq.${encodeURIComponent(t.updated_at)}`,'PATCH',{status:'issuing',last_error:null,updated_at:new Date().toISOString()});if(!locked)return;try{
 if(actor)await db("nexus_finance_events","POST",{title_id:t.id,event:"root_retry",actor});
 const prior=await asaas("/payments?externalReference="+t.id);if(prior.data?.length>1)throw Error("Cobranças duplicadas");if(prior.data?.length===1){await sync(locked,prior.data[0]);return;}if(!Array.isArray(prior.data)||prior.hasMore)throw Error("Consulta de cobranças inconclusiva");
 if(t.due_date<today())throw Error('Vencimento passado');
 if(t.contract_id){const [c]=await db(`nexus_contracts?id=eq.${t.contract_id}&select=status,billing_exempt,client_id`);if(!c||c.status!=='active'||c.billing_exempt||c.client_id!==t.client_id)throw Error('Contrato não elegível');}
 const [c]=await db(`nexus_clients?id=eq.${t.client_id}&select=id,legal_name,document_number,document_type,status,organization_id`);if(!c||c.status==='cancelled'||c.organization_id==='11de735a-4dfb-4b8d-b817-bda83d6df03a')throw Error('Cliente não elegível');
 // Never transmit actual customer personal data to sandbox.
 const ref=env+'-'+c.id;if(env==='production'&&!validClient(c))throw Error('Cadastro incompleto');const existing=await asaas('/customers?externalReference='+encodeURIComponent(ref));const customer=existing.data?.[0]||await asaas('/customers','POST',{name:env==='production'?c.legal_name:'Cliente fictício PLENIUM',cpfCnpj:env==='production'?normalizeDocument(c.document_number,c.document_type):'12345678909',externalReference:ref,notificationDisabled:true});
 const found=await asaas('/payments?externalReference='+t.id);if(found.data?.length>1)throw Error('Cobranças duplicadas');if(t.contract_id&&!found.data?.length){const [current]=await db(`nexus_contracts?id=eq.${t.contract_id}&select=status`);if(current?.status!=='active')throw Error('Contrato não ativo');}const p=found.data?.[0]||await asaas('/payments','POST',{customer:customer.id,billingType:t.billing_type,value:t.amount_cents/100,dueDate:t.due_date,description:env==='production'?t.description:'TESTE PLENIUM',externalReference:t.id});await sync(locked,p);
 }catch(e){await db(`${titles}?id=eq.${t.id}&environment=eq.${env}&status=eq.issuing`,'PATCH',{status:'review',last_error:String(e.message||'Falha de emissão').slice(0,400),updated_at:new Date().toISOString()});}}
export async function reviewAction(t,actor,action){if(t.environment!==env||t.status!=='review'||t.provider_id)throw Error('Título não elegível');if(action==='retry'){if(t.last_error?.startsWith('Asaas HTTP 5')||!t.last_error||/timeout|fetch failed|simultaneamente|banco/i.test(t.last_error))throw Error('Resultado anterior incerto: concilie ou confirme no Asaas antes de reemitir');return issue(t,actor);}const [locked]=await db(`${titles}?id=eq.${t.id}&environment=eq.${env}&status=eq.review&updated_at=eq.${encodeURIComponent(t.updated_at)}`,'PATCH',{status:'issuing',updated_at:new Date().toISOString()});if(!locked)throw Error('Título alterado');try{const p=await asaas('/payments?externalReference='+t.id);if(!Array.isArray(p.data)||p.hasMore||p.data.length)throw Error('Cobrança existente ou consulta inconclusiva; concilie');await db(`${titles}?id=eq.${t.id}&environment=eq.${env}&status=eq.issuing`,'PATCH',{status:'cancelled',updated_at:new Date().toISOString()});await db('nexus_finance_events','POST',{title_id:t.id,event:'root_cancel_review',actor});}catch(e){await db(`${titles}?id=eq.${t.id}&environment=eq.${env}&status=eq.issuing`,'PATCH',{status:'review',updated_at:new Date().toISOString()});throw e;}}
export async function reconcile(t){let p;if(t.provider_id)p=await asaas('/payments/'+encodeURIComponent(t.provider_id),'GET',undefined,t.environment);else {const found=await asaas('/payments?externalReference='+t.id,'GET',undefined,t.environment);if(found.data?.length!==1)throw Error('Cobrança ausente ou duplicada');p=found.data[0];}return sync(t,p);}
export async function run({limit=20,deadline=Date.now()+20000}={}){const rows=await db(`${titles}?environment=eq.${env}&status=eq.scheduled&issue_date=lte.${today()}&order=issue_date.asc,id.asc&limit=${Math.min(50,Math.max(1,limit))}`);let processed=0;for(const t of rows){if(Date.now()>=deadline)break;await issue(t);processed++;}return processed;}

// Rotate through unresolved and recently settled titles, without creating charges.
export async function reconcileBatch({limit=10,deadline=Date.now()+15000}={}){
 const rows=await db(`${titles}?environment=eq.${env}&status=in.(open,overdue,confirmed,review,issuing,paid)&order=last_reconciled_at.asc.nullsfirst,id.asc&limit=${Math.min(50,Math.max(1,limit))}`);
 let checked=0,failed=0;
 for(const t of rows){if(Date.now()+1500>=deadline)break;try{await reconcile(t);checked++;}catch{failed++;await db('nexus_finance_events','POST',{title_id:t.id,event:'reconcile_failed'});}finally{await db(`${titles}?id=eq.${t.id}&environment=eq.${env}`,'PATCH',{last_reconciled_at:new Date().toISOString()});}}
 return {checked,failed};
}
export async function cancelScheduled(t,actor){
 if(t.status!=='scheduled'||t.provider_id)throw Error('Somente título ainda não emitido');
 const rows=await db(`rpc/nexus_finance_cancel_scheduled_env`,'POST',{p_id:t.id,p_actor:actor,p_environment:env});
 if(rows!==true)throw Error('Título alterado simultaneamente');
}

// Mutations are claimed once; uncertain outcomes require reconciliation, never automatic retry.
export async function providerOperation(t,actor,action){
 if(t.environment!==env||!t.provider_id||!['cancel','refund'].includes(action))throw Error('Operação inválida');
 const path='/payments/'+encodeURIComponent(t.provider_id);
 const p=await asaas(path);
 if(p.externalReference!==t.id||p.id!==t.provider_id||Math.round(Number(p.value)*100)!==t.amount_cents)throw Error('Divergência');
 if(action==='cancel'&&(!['open','overdue'].includes(t.status)||!['PENDING','OVERDUE'].includes(p.status)))throw Error('Cancelamento não permitido');
 if(action==='refund'&&(t.status!=='paid'||p.status!=='RECEIVED'||t.billing_type!=='PIX'))throw Error('Estorno disponível somente para Pix recebido');
 const claimed=await db('rpc/nexus_finance_claim_operation','POST',{p_id:t.id,p_actor:actor,p_environment:env,p_action:action,p_updated:t.updated_at});
 if(!claimed)throw Error('Operação já solicitada ou título alterado');
 try{await asaas(path+(action==='refund'?'/refund':''),action==='refund'?'POST':'DELETE',action==='refund'?{}:undefined);await db('nexus_finance_events','POST',{title_id:t.id,event:'provider_'+action+'_accepted',actor});}catch{await db('nexus_finance_events','POST',{title_id:t.id,event:'provider_'+action+'_uncertain',actor});throw Error('Resultado incerto; concilie antes de qualquer ação');}
 const [current]=await db(`${titles}?id=eq.${t.id}&environment=eq.${env}`);await reconcile(current);
}
