"use client";
import {useEffect,useState} from "react";
export default function SingleTab({children}) {
 const [state,setState]=useState("loading");
 useEffect(()=>{
  let disposed=false, release, timer;
  const stop=()=>{clearInterval(timer);release?.();};
  if(!navigator.locks){setState("unsupported");return;}
  const controller=new AbortController();
  navigator.locks.request("plenium-portal-active",{ifAvailable:true},async lock=>{
   if(disposed)return;
   if(!lock){setState("blocked");return;}
   const hold=new Promise(resolve=>{release=resolve;});
   let busy=false;
   async function beat(){if(disposed||busy)return;busy=true;try{const r=await fetch("/api/auth/portal-heartbeat",{method:"POST",cache:"no-store"});if(disposed)return;if(r.ok)setState("active");else if(r.status===401||r.status===409){setState("expired");stop();}else setState("unavailable");}catch{if(!disposed)setState("unavailable");}finally{busy=false;}}
   await beat(); if(!disposed && release) timer=setInterval(beat,25000); await hold;
  }).catch(()=>{if(!disposed)setState("unavailable");});
  return()=>{disposed=true;controller.abort();stop();};
 },[]);
 if(state==="active")return children;
 const messages={loading:"Verificando sessão…",blocked:"O Portal já está aberto em outra aba ou janela deste navegador.",expired:"Sua sessão foi encerrada ou expirou.",unsupported:"Seu navegador não suporta o controle de sessão. Utilize um navegador atualizado.",unavailable:"Controle de sessão temporariamente indisponível."};
 return <main style={{padding:40}}><h2>PLENIUM — Controle de acesso</h2><p>{messages[state]}</p>{state==="expired"?<a href="/login">Entrar novamente</a>:state!=="loading"?<button onClick={()=>location.reload()}>Tentar novamente</button>:null}</main>;
}
