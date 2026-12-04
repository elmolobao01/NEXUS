// In-memory only; owned by the authenticated portal page. Short-lived records, never persisted to browser storage.
export function createHotelReadCache(fetcher=fetch,clock=Date.now){
 const entries=new Map(); let generation=0;
 function clear(){generation++;entries.clear();}
 function read(url){
  const current=entries.get(url);
  if(current&&(current.pending||clock()-current.at<15000))return current.promise;
  const epoch=generation;
  const entry={pending:true,at:0};
  entry.promise=Promise.resolve().then(()=>fetcher(url,{cache:'no-store'})).then(async r=>{
   const d=await r.json();if(!r.ok){if(r.status===401||r.status===403)clear();throw Error(d.message||'Consulta indisponível.');}
   if(epoch===generation){entry.pending=false;entry.at=clock();if(!new URL(url,'https://local.invalid').searchParams.get('unit')&&d.units?.length===1&&Array.isArray(d.items))entries.set(url.replace('unit=','unit='+encodeURIComponent(d.units[0].id)),entry);}
   return d;
  }).catch(e=>{if(entries.get(url)===entry)entries.delete(url);throw e;});
  entries.set(url,entry);while(entries.size>40)entries.delete(entries.keys().next().value);return entry.promise;
 }
 return {read,clear};
}
