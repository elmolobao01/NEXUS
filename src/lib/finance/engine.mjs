export function dateShift(date, months=0, days=0) {
 const d=new Date(date+'T12:00:00Z'); if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date) throw Error('Data inválida');
 const day=d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+months); const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); d.setUTCDate(Math.min(day,last)+days); return d.toISOString().slice(0,10);
}
export function schedule({first, count, step=1, lead, total}) {
 if(!Number.isInteger(count)||count<1||count>120||!Number.isInteger(total)||total<count||total>2147483647||!Number.isInteger(lead)||lead<0||lead>60) throw Error('Programação inválida');
 return Array.from({length:count},(_,i)=>{const due_date=dateShift(first,i*step);return {due_date,issue_date:dateShift(due_date,0,-lead),amount_cents:Math.floor(total/count)+(i<total%count?1:0)};});
}
export function paymentStatus(s){return ({PENDING:'open',OVERDUE:'overdue',CONFIRMED:'confirmed',RECEIVED:'paid',RECEIVED_IN_CASH:'review',REFUNDED:'refunded',REFUND_REQUESTED:'review',REFUND_IN_PROGRESS:'review',CHARGEBACK_REQUESTED:'review',CHARGEBACK_DISPUTE:'review',AWAITING_CHARGEBACK_REVERSAL:'review',DUNNING_REQUESTED:'review',DUNNING_RECEIVED:'review'})[s]||'review';}
