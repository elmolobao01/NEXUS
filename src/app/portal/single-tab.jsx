"use client";
import {useEffect,useState,createContext,useContext} from "react";
const SessionContext=createContext(null);
export const usePortalSession=()=>useContext(SessionContext);
export default function SingleTab({children,session}) {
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
   async function beat(){if(disposed||busy)return;busy=true;try{const r=await fetch("/api/auth/portal-heartbeat",{method:"POST",cache:"no-store"});if(disposed)return;if(r.ok)setState("active");else if(r.status===401||r.status===409){setState("expired");stop();}else setState(s=>s==="active"?s:"unavailable");}catch{if(!disposed)setState(s=>s==="active"?s:"unavailable");}finally{busy=false;}}
   const resume=()=>{if(document.visibilityState==="visible")beat();};
   document.addEventListener("visibilitychange",resume);window.addEventListener("online",resume);
   await beat(); if(!disposed && release) timer=setInterval(beat,60000); await hold; document.removeEventListener("visibilitychange",resume);window.removeEventListener("online",resume);
  }).catch(()=>{if(!disposed)setState("unavailable");});
  return()=>{disposed=true;controller.abort();stop();};
 },[]);
 if(state==="active")return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
 const messages={loading:"Verificando sessão…",blocked:"O Portal já está aberto em outra aba ou janela deste navegador.",expired:"Sua sessão foi encerrada ou expirou.",unsupported:"Seu navegador não suporta o controle de sessão. Utilize um navegador atualizado.",unavailable:"Controle de sessão temporariamente indisponível."};
 return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"#edf2f7",padding:24,fontFamily:"Arial,sans-serif"}}><section style={{background:"white",border:"1px solid #dbe4ef",borderRadius:20,padding:32,maxWidth:480,width:"100%",color:"#132c48"}}><h2>PLENIUM — Controle de acesso</h2><p>{messages[state]}</p>{state==="expired"?<a style={{display:"inline-block",padding:"12px 20px",background:"#1459d9",color:"white",borderRadius:10,textDecoration:"none"}} href="/login">Entrar novamente</a>:state!=="loading"?<button onClick={()=>location.reload()}>Tentar novamente</button>:null}</section></main>;
}
