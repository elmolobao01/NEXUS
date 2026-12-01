"use client";
import { useEffect, useState } from 'react';
export default function OperationalProducts() {
 const [products,setProducts]=useState(null), [error,setError]=useState(false), [selected,setSelected]=useState('');
 useEffect(()=>{let active=true; fetch('/api/portal/products',{cache:'no-store'}).then(async r=>{if(!r.ok) throw Error();const d=await r.json();if(!Array.isArray(d.products)) throw Error();if(active)setProducts(d.products);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[]);
 const product=products?.find(p=>p.family===selected);
 if(error)return <section className="client-panel">Não foi possível verificar as licenças. Nenhum produto operacional foi liberado.</section>;
 if(!products)return <section className="client-panel">Verificando contratação vigente…</section>;
 if(!products.length)return <section className="client-panel">Nenhum produto operacional elegível contratado.</section>;
 return <section className="client-panel"><div className="panel-heading"><div><span className="eyebrow">LICENCIAMENTO</span><h3>Produtos contratados</h3></div></div><div className="plenium-product-list">{products.map(p=><div key={p.family}><div><strong>PLENIUM {p.name}</strong><small>Plano {p.plan}</small></div><button type="button" className="ghost-button" onClick={()=>setSelected(p.family)}>Consultar</button></div>)}</div>{product&&<div style={{marginTop:20,padding:16,border:'1px solid #cbd5e1',borderRadius:8}}><h3>PLENIUM {product.name} — {product.plan}</h3><p>Licença vigente. Ambiente operacional em desenvolvimento. Nenhuma funcionalidade empresarial adicional foi liberada nesta etapa.</p></div>}</section>;
}
