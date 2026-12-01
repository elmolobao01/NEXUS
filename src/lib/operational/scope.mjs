import {portfolio} from '../commercial/portfolio.js';
import {operationalLicenses} from './licenses.mjs';
export function commercialScope(products){
 const codes=new Set(products.map(p=>p.code));
 const parents={DELIVERY:'RESTAURANTE',ECOMMERCE:'VAREJO',IA:'GESTAO'};
 const eligible=products.filter(p=>{const m=/^([A-Z]+)_AGREGADO_/.exec(p.code||'');return !m||[...codes].some(c=>['CORE','ECO','INTEGRA'].some(l=>c===`${parents[m[1]]}_${l}`));});
 return operationalLicenses(eligible).map(p=>{const entry=portfolio.find(x=>x.id===p.family);const i=entry.levels.indexOf(p.plan);return {...p,features:entry.features.slice(0,i+1).flat(),limits:Object.fromEntries(Object.entries(entry.limits).map(([k,v])=>[k,Number.isFinite(v[i])?v[i]:v[i]===Infinity?'ilimitado':null]))};});
}
