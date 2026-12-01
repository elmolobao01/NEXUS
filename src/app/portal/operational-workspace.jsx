"use client";
import {useEffect,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import ChatbotSettings from './chatbot-settings';
export const themes={GESTAO:'#475569',EDUCACAO:'#2563eb',SAUDE:'#047857',HOTELARIA:'#c2410c',RESTAURANTE:'#171717',VAREJO:'#4338ca',JURIDICO:'#334155',IMOBILIARIO:'#0369a1',SALAO:'#9d174d',PET:'#0f766e',PROFISSAO:'#475569',DELIVERY:'#b45309',ECOMMERCE:'#4338ca',IA:'#6d28d9'};
export function usePreferences(key){
 const [stored,setStored]=useState({key:null,value:{}});
 useEffect(()=>{if(!key)return;let value={};try{value=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}setStored({key,value});},[key]);
 const value=stored.key===key?stored.value:{};
 function update(patch){if(!key||stored.key!==key)return;setStored(old=>{const next={...old.value,...patch};try{localStorage.setItem(key,JSON.stringify(next));}catch{}return {key,value:next};});}
 return [value,update];
}
export function ChatDock({canEdit,preferences,update,open,setOpen}){
 const [target,setTarget]=useState(null),[notice,setNotice]=useState('');const popup=useRef(null),panel=useRef(null);
 useEffect(()=>()=>{popup.current?.close();},[]);
 useEffect(()=>{if(!target)return;const timer=setInterval(()=>{if(popup.current?.closed){popup.current=null;setTarget(null);}},500);return()=>clearInterval(timer);},[target]);
 useEffect(()=>{if(!open||target||!panel.current||!window.ResizeObserver)return;const el=panel.current;const observer=new ResizeObserver(()=>{const w=el.offsetWidth,h=el.offsetHeight;if(w&&h&&(Math.abs(w-(preferences.width||480))>3||Math.abs(h-(preferences.height||600))>3))update({width:w,height:h});});observer.observe(el);return()=>observer.disconnect();},[open,target,preferences.width,preferences.height]);
 function detach(){const w=window.open('about:blank','_blank','popup,width=720,height=760');if(!w){setNotice('Permita janelas pop-up no navegador.');return;}popup.current=w;w.document.title='PLENIUM — Meu Chatbot';for(const node of document.querySelectorAll('style,link[rel="stylesheet"]'))w.document.head.appendChild(node.cloneNode(true));const root=w.document.createElement('div');root.className='plenium-dock-popup';w.document.body.appendChild(root);setTarget(root);setNotice('');}
 function attach(){popup.current?.close();popup.current=null;setTarget(null);}
 const content=<><div className="plenium-dock-bar"><strong>Meu Chatbot</strong><button type="button" onClick={target?attach:detach}>{target?'Acoplar':'Desacoplar'}</button><button type="button" onClick={()=>{attach();setOpen(false);}}>Fechar</button></div><div className="plenium-dock-body"><ChatbotSettings canEdit={canEdit}/></div></>;
 return <><button className="primary-button plenium-chat-launch" onClick={()=>{setOpen(true);popup.current?.focus();}}>Meu Chatbot</button>{notice&&<p role="status">{notice}</p>}{open&&(target?createPortal(content,target):<section ref={panel} className="plenium-dock" style={{width:Math.max(320,Number(preferences.width)||480),height:Math.max(260,Number(preferences.height)||600)}}>{content}</section>)}</>;
}
