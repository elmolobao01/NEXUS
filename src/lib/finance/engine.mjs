export function dateShift(date, months=0, days=0) {
 const d=new Date(date+'T12:00:00Z'); if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date) throw Error('Data inválida');
 const day=d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+months); const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); d.setUTCDate(Math.min(day,last)+days); return d.toISOString().slice(0,10);
}
export function schedule({first, count, step=1, lead, total}) {
 if(!Number.isInteger(count)||count<1||count>120||!Number.isInteger(total)||total<count||total>2147483647||!Number.isInteger(lead)||lead<0||lead>60) throw Error('Programação inválida');
 return Array.from({length:count},(_,i)=>{const due_date=dateShift(first,i*step);return {due_date,issue_date:dateShift(due_date,0,-lead),amount_cents:Math.floor(total/count)+(i<total%count?1:0)};});
}
export function paymentStatus(s){return ({PENDING:'open',OVERDUE:'overdue',CONFIRMED:'confirmed',RECEIVED:'paid',RECEIVED_IN_CASH:'review',REFUNDED:'refunded',REFUND_REQUESTED:'review',REFUND_IN_PROGRESS:'review',CHARGEBACK_REQUESTED:'review',CHARGEBACK_DISPUTE:'review',AWAITING_CHARGEBACK_REVERSAL:'review',DUNNING_REQUESTED:'review',DUNNING_RECEIVED:'review'})[s]||'review';}

// Contract total is distributed in cents; the first due day is on or after start.
export function contractPlan(c,lead=10){
 if(!['annual','monthly'].includes(c.billing_cycle))throw Error('Periodicidade inválida');
 const step=1;
 const count=c.billing_cycle==='annual'?Number(c.duration_months):1;
 const total=Math.round(Number(c.net_value??c.value)*100);
 const day=Number(c.payment_due_day);
 if(!Number.isInteger(day)||day<1||day>28)throw Error('Dia de vencimento não definido');
 dateShift(c.start_date);dateShift(c.end_date);
 let first=c.start_date.slice(0,8)+String(day).padStart(2,'0');
 if(first<c.start_date)first=dateShift(first,1);
 const rows=schedule({first,count,step,lead,total});
 if(rows.at(-1).due_date>c.end_date)throw Error('Vencimentos fora da vigência');
 return {first,count,total,step,rows,description:'Contrato '+c.number};
}
