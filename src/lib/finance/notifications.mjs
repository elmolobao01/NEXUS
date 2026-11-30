import {dateShift} from './engine.mjs';
import {db,titles,today} from './service.mjs';
export function noticeKinds(t,date){
 if(t.environment!=='sandbox'||!t.provider_id)return [];
 if(t.status==='paid')return ['paid'];
 if(!['open','overdue'].includes(t.status))return [];
 const kinds=['issued'];
 if(date>t.due_date)kinds.push('overdue');
 else if(date>=dateShift(t.due_date,0,-5))kinds.push('due_5');
 return kinds;
}
// Sandbox only: durable simulated notices, never resolve customer addresses or send email.
export async function simulateNotices({limit=100,deadline=Date.now()+15000}={}){
 let recorded=0;
 const rows=await db(`rpc/nexus_finance_notice_candidates`,'POST',{p_today:today(),p_limit:limit});
 for(const t of rows){
  if(Date.now()>=deadline)break;
  const [current]=await db(`${titles}?id=eq.${t.id}&environment=eq.sandbox&select=id,environment,status,provider_id,due_date`);
  if(!current||!noticeKinds(current,today()).includes(t.kind))continue;
  const result=await db('rpc/nexus_finance_record_simulated_notice','POST',{p_title:t.id,p_kind:t.kind,p_today:today()});
  if(result===true)recorded++;
 }
 return recorded;
}
