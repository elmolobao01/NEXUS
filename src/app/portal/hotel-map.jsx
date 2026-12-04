"use client";
import {useEffect,useState} from 'react';
const CACHE_TTL=30000;
import {availability} from './hotel-availability.mjs';
const states={available:['Disponível','#6B7280'],reserved:['Reservado','#EAB308'],occupied:['Ocupado','#16A34A'],checkout:['Check-out realizado','#2563EB'],cleaning:['Aguardando limpeza','#EA580C'],maintenance:['Manutenção','#DC2626'],unverified:['Situação não apurada','#64748b']};
export default function HotelMap({dashboard=false,onOpen,mode='Mapa de Hospedagem',unit='',onUnitChange,cache}){
 const [units,U]=useState([]),[data,D]=useState(null),[selected,R]=useState(''),[error,E]=useState(''),[busy,B]=useState(false),[version,V]=useState(0),[form,F]=useState({guest:'',arrival:'',departure:'',nightly:''});
 useEffect(()=>{
  let live=true;
  const key=unit||'';
  const entry=cache?.get(key);
  const hit=entry&&Date.now()-entry.at<=CACHE_TTL?entry:null;
  let pending=false;
  D(hit?.data||null); E('');
  if(hit?.data){U(hit.data.units||[]);}
  async function load(){
   if(pending)return;pending=true;
   try{
    const r=await fetch(`/api/portal/hotelaria?kind=operations&unit=${encodeURIComponent(unit)}`,{cache:'no-store'});
    const d=await r.json();
    if(!r.ok){cache?.clear();throw Error(d.message||'Consulta indisponível.');}
    if(!live)return;
    U(d.units||[]);D(d);
    if(d.unit){cache?.set(d.unit,{data:d,at:Date.now()});}
    if(!unit&&d.unit)onUnitChange(d.unit);
   }catch(e){if(live){D(null);E(e.message);}}finally{pending=false;}
  }
  if(!hit)load();
  const refresh=()=>{const recent=cache?.get(key);if(!document.hidden&&(!recent||Date.now()-recent.at>CACHE_TTL))load();};
  document.addEventListener('visibilitychange',refresh);
  return()=>{live=false;document.removeEventListener('visibilitychange',refresh);};
 },[unit,version,cache]);
 const [filter,setFilter]=useState('all');
 const [period,P]=useState({arrival:'',departure:''});
 const periodMode=mode==='Mapa de disponibilidade';
 const rooms=data?.rooms||[], room=rooms.find(r=>r.id===selected), reservations=data?.reservations||[];
 const result=availability(rooms,reservations,period);
 async function act(action,extra={}){if(busy)return;if(action==='reserve'&&(!extra.arrival||!extra.departure||extra.departure<=extra.arrival||extra.nightly===''||!Number.isFinite(Number(extra.nightly))||Number(extra.nightly)<0)){E('Informe um período válido e uma diária válida.');return;}B(true);E('');cache?.clear();try{const r=await fetch(`/api/portal/hotelaria?kind=operations&unit=${encodeURIComponent(unit)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,room:selected,...extra})});const d=await r.json();if(!r.ok)throw Error(d.message);V(v=>v+1);}catch(e){E(e.message)}finally{B(false)}}
 const button=(label,action,extra)=> <button type="button" disabled={busy} onClick={()=>act(action,extra)}>{label}</button>;
 return <section className="client-panel">{dashboard&&<h2>Dashboard do negócio</h2>}<label>Unidade <select disabled={busy} value={unit} onChange={e=>{onUnitChange(e.target.value);R('');setFilter('all')}}><option value="">Selecione a unidade</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Carregando…</p>}{dashboard?<><div className="client-metrics">{Object.entries(states).map(([k,[label,color]])=><article key={k}><span>{label}</span><strong style={{color}}>{rooms.filter(r=>r.display_state===k).length}</strong></article>)}</div><button className="primary-button" onClick={onOpen}>Abrir Mapa de Hospedagem</button></>:<><div className="hotel-map-filters" aria-label="Filtrar apartamentos"><button type="button" aria-pressed={filter==='all'} onClick={()=>{setFilter('all');R('')}}>Todos <strong>{rooms.length}</strong></button>{Object.entries(states).filter(([k])=>k!=='unverified'||rooms.some(r=>r.display_state===k)).map(([k,[label,color]])=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>{setFilter(filter===k?'all':k);R('')}}><i style={{background:color}}/><span>{label}</span><strong>{rooms.filter(r=>r.display_state===k).length}</strong></button>)}</div><div className="hotel-map-heading"><h3>Apartamentos</h3><span>{rooms.filter(r=>filter==='all'||r.display_state===filter).length} de {rooms.length}</span></div><div className="hotel-room-grid">{rooms.filter(r=>filter==='all'||r.display_state===filter).map(r=><button type="button" key={r.id} aria-pressed={selected===r.id} onClick={()=>R(r.id)} style={{background:states[r.display_state][1],color:r.display_state==='reserved'?'#422006':'white'}}><strong>▣ {r.name}</strong><span>{r.category}</span><small>{states[r.display_state][0]}</small></button>)}</div>{data&&!rooms.some(r=>filter==='all'||r.display_state===filter)&&<p>Nenhum apartamento nesta situação.</p>}{periodMode&&<section className="client-panel"><h3>Consultar disponibilidade por período</h3><div className="inline-unit-form"><label>Entrada <input type="date" value={period.arrival} onChange={e=>P(p=>({...p,arrival:e.target.value}))}/></label><label>Saída <input type="date" min={period.arrival||undefined} value={period.departure} onChange={e=>P(p=>({...p,departure:e.target.value}))}/></label></div>{!result.valid?<p>Informe entrada e saída posteriores à entrada.</p>:<><p>Consulta indicativa dos registros carregados. A confirmação depende da validação no servidor.</p><div className="activity-list">{result.items.map(item=><div key={item.room.id}><div><strong>{item.room.name} · {item.label}</strong><small>{item.room.category}</small></div><button type="button" disabled={busy} onClick={()=>{R(item.room.id);F(f=>({...f,...period}));}}>Consultar apartamento</button></div>)}</div></>}</section>}{room&&<section className="client-panel"><h3>{room.name} · {states[room.display_state][0]}</h3>{data.writable&&<div>{room.state==='unverified'&&button('Confirmar quarto livre e limpo','initialize')}{room.state==='checkout'&&button('Encaminhar para limpeza','cleaning')}{['cleaning','maintenance'].includes(room.state)&&button('Confirmar liberação','release')}{room.state==='available'&&button('Bloquear para manutenção','maintenance')}</div>}{reservations.filter(b=>b.room_id===room.id).map(b=><article key={b.id}><p>{data.guests.find(g=>g.id===b.guest_id)?.name} · {b.arrival} a {b.departure} · {b.status} · R$ {Number(b.nightly).toFixed(2)}/noite</p>{data.writable&&<>{b.status==='reserved'&&<>{button('Check-in','checkin',{reservation:b.id})}{button('Cancelar reserva','cancel',{reservation:b.id})}</>}{b.status==='occupied'&&button('Check-out','checkout',{reservation:b.id})}</>}</article>)}{data.writable&&['available','occupied','checkout','cleaning'].includes(room.state)&&<form onSubmit={e=>{e.preventDefault();act('reserve',form)}}><h3>Nova reserva</h3><label>Hóspede <select required value={form.guest} onChange={e=>F({...form,guest:e.target.value})}><option value="">Selecione</option>{data.guests.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>{[['arrival','Entrada','date'],['departure','Saída','date'],['nightly','Valor da diária','number']].map(([k,label,type])=><label key={k}>{label}<input required type={type} min={type==='number'?0:undefined} step={type==='number'?'0.01':undefined} value={form[k]} onChange={e=>F({...form,[k]:e.target.value})}/></label>)}<p>Total previsto: R$ {Math.max(0,((Date.parse(form.departure)-Date.parse(form.arrival))/86400000)*Number(form.nightly)||0).toFixed(2)}</p><button disabled={busy}>Salvar reserva</button></form>}</section>}</>}</section>;
}
