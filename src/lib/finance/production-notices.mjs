import {db,env,titles,today} from './service.mjs';
export async function sendNotices({deadline=Date.now()+10000}={}){
 if(env!=='production'||process.env.FINANCE_EMAIL_ENABLED!=='true')return 0;
 if(!process.env.RESEND_API_KEY)throw Error('Resend indisponível');
 const rows=await db('rpc/nexus_finance_production_candidates','POST',{p_today:today()});let sent=0;
 for(const r of rows){if(Date.now()+1500>=deadline)break;
 const [t]=await db(`${titles}?id=eq.${r.id}&environment=eq.production`);if(!t)continue;
 const [c]=await db(`nexus_clients?id=eq.${t.client_id}&select=email,status,organization_id`);
 if(!c||c.status==='cancelled'||c.organization_id==='11de735a-4dfb-4b8d-b817-bda83d6df03a'||!/^\S+@[^\s@]+\.[^\s@]+$/.test(c.email||''))continue;
 const claimed=await db('rpc/nexus_finance_claim_notice','POST',{p_id:t.id,p_kind:r.kind,p_today:today()});if(!claimed)continue;
 const subject={issued:'Cobrança disponível',due_5:'Cobrança próxima do vencimento',overdue:'Cobrança vencida',paid:'Pagamento recebido'}[r.kind];
 const text=`PLENIUM — ${subject}. Valor: ${(t.amount_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}. Vencimento: ${t.due_date.split('-').reverse().join('/')}. Consulte Meu Financeiro no Portal PLENIUM: https://portal.pleniumgestao.com.br`;
 let status='uncertain';let provider=null;
 try{const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`finance-${t.id}-${r.kind}`},body:JSON.stringify({from:process.env.PLENIUM_EMAIL_FROM||'PLENIUM <convites@pleniumgestao.com.br>',to:[c.email],subject,text}),signal:AbortSignal.timeout(5000)});if(response.ok){provider=(await response.json()).id;status='sent';sent++;}else if(response.status>=400&&response.status<500&&response.status!==429)status='failed';}catch{}
 await db(`nexus_finance_notice_log?title_id=eq.${t.id}&kind=eq.${r.kind}&environment=eq.production`,'PATCH',{status,recipient:c.email,provider_message_id:provider});
 }return sent;
}
