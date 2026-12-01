"use client";

import { useEffect, useState } from "react";
import UsersManagement from "./users-management";
import OrganizationSettings from "./organization-settings";
import { ChatDock, themes, usePreferences } from "./operational-workspace";
import "./operational.css";
import Financeiro from "./financeiro";
import OperationalProducts from "./operational-products";

const operationalModules = ["Visão geral", "Meus Produtos", "Operação", "Indicadores", "Usuários", "Relatórios", "Meu Chatbot", "Configurações"];

const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value || 0);

function CentralCliente({ central }) {
  if (!central) return <section className="client-panel">Dados contratuais indisponíveis ou em carregamento.</section>;
  return <>
    <section className="client-hero"><div><span className="hero-badge">CENTRAL DO CLIENTE</span><h2>Seu ecossistema PLENIUM</h2><p>Consulte sua contratação atual, benefícios, limites e amplie sua estrutura com novos produtos, módulos e Facilities.</p></div><div className="client-hero-mark"><img src="/branding/plenium-symbol.png" alt="" /></div></section>
    <section className="client-metrics">
      <article><span>Plano vigente</span><strong>{central.plano}</strong><small>{central.modalidade}</small></article>
      <article><span>Mensalidade atual</span><strong>{money(central.valorMensal)}</strong><small>Condição contratual vigente</small></article>
      <article><span>Benefício atual</span><strong>{central.economiaMensal == null ? "—" : money(central.economiaMensal)}</strong><small>Economia mensal estimada</small></article>
      <article><span>Renovação</span><strong>{central.renovacaoEm ? new Date(`${central.renovacaoEm}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</strong><small>Status: {central.status}</small></article>
    </section>
    <section className="client-content-grid">
      <article className="client-panel"><div className="panel-heading"><div><span className="eyebrow">CONTRATAÇÃO</span><h3>Produtos ativos</h3></div><span className="tag">VIGENTE</span></div><div className="activity-list">{central.produtos.map((produto) => <div key={produto.id}><span className="activity-index">✓</span><div><strong>{produto.nome}</strong><small>Produto contratado e disponível para sua organização</small></div><span className="activity-status">Ativo</span></div>)}</div></article>
      <article className="client-panel"><div className="panel-heading"><div><span className="eyebrow">BENEFÍCIO ECOSSISTEMA</span><h3>Amplie seu PLENIUM</h3></div></div><p>Produtos contratados em conjunto podem receber condições diferenciadas. O prazo contratual também pode gerar desconto progressivo.</p><a className="primary-button" style={{display:"inline-flex",textDecoration:"none",marginTop:12}} href="/contratar?origem=cliente">Ver produtos e condições</a></article>
    </section>
    <section className="client-content-grid" style={{marginTop:16}}>
      <article className="client-panel"><div className="panel-heading"><div><span className="eyebrow">MÓDULOS</span><h3>Operação habilitada</h3></div></div><ul className="licensed-list">{central.modulos.map((item) => <li key={item.id}><span>✓</span>{item.nome}</li>)}</ul></article>
      <article className="client-panel"><div className="panel-heading"><div><span className="eyebrow">FACILITIES</span><h3>Facilidades ativas</h3></div></div><ul className="licensed-list">{central.facilities.map((item) => <li key={item.id}><span>✓</span>{item.nome}</li>)}</ul><a className="ghost-button" style={{display:"inline-flex",textDecoration:"none",marginTop:12}} href="/contratar?origem=cliente">Adicionar Facility</a></article>
    </section>
    <section className="client-panel" style={{marginTop:16}}><div className="panel-heading"><div><span className="eyebrow">LIMITES DA ASSINATURA</span><h3>Capacidade contratada</h3></div></div><div className="client-metrics"><article><span>Usuários</span><strong>{central.limites.usuarios ?? "—"}</strong><small>Cadastro gerenciado na operação</small></article><article><span>Unidades</span><strong>{central.limites.unidades ?? "—"}</strong><small>Estruturas habilitadas</small></article><article><span>Armazenamento</span><strong>{central.limites.armazenamentoGb == null ? "—" : `${central.limites.armazenamentoGb} GB`}</strong><small>Franquia contratada</small></article></div></section>
  </>;
}

export default function PortalPage() {
  const [central, setCentral] = useState(null);
  const [profile, setProfile] = useState(null);
  const [organization, setOrganization] = useState({ nomeFantasia: "Carregando organização" });
  const [units, setUnits] = useState([]);
  const [activeModule, setActiveModule] = useState("Visão geral");
  const [identity,setIdentity]=useState(null),[licenses,setLicenses]=useState(null),[licenseError,setLicenseError]=useState(false),[chatPlan,setChatPlan]=useState(null),[chatOpen,setChatOpen]=useState(false),[family,setFamily]=useState(null),[full,setFull]=useState(false),[alert,setAlert]=useState('');
  const [preferences,update]=usePreferences(identity);
  const canManageSubscription = profile === "CLIENT_ADMIN";
  const canEdit = ["CLIENT_ADMIN","MANAGER"].includes(profile);
  const products=licenses||[];
  const sectors=products.filter(p=>p.family!=="GESTAO");
  const management=products.find(p=>p.family==="GESTAO");
  const environments=sectors.length?sectors:management?[management]:[];
  const current=environments.find(p=>p.family===family)||environments[0];
  const modules=["Visão geral","Meus Produtos",...(current?["Operação","Indicadores","Relatórios"]:[]),...(canEdit?["Usuários","Configurações"]:[]),...(canManageSubscription?["Central do Cliente","Meu Financeiro"]:[])];
  const selected=modules.includes(activeModule)?activeModule:"Visão geral";
  const licensedChat=["CHATBOT_BASIC","CHATBOT_AI"].includes(chatPlan);
  useEffect(()=>{const change=()=>setFull(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',change);return()=>document.removeEventListener('fullscreenchange',change);},[]);
  async function toggleFull(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{setAlert('Tela cheia indisponível neste navegador.');}}
  useEffect(()=>{if(!identity)return;let alive=true;async function refresh(){try{const r=await fetch('/api/portal/products',{cache:'no-store'});const d=await r.json();if(!r.ok||!Array.isArray(d.products))throw Error();if(alive){setLicenses(d.products);setLicenseError(false);}}catch{if(alive){setLicenses(null);setLicenseError(true);}}try{const r=await fetch('/api/portal/chatbot',{cache:'no-store'});const d=await r.json();if(alive)setChatPlan(r.ok?d.plan:null);}catch{if(alive)setChatPlan(null);}}refresh();const timer=setInterval(refresh,60000);return()=>{alive=false;clearInterval(timer);};},[identity]);
  useEffect(()=>{if(!licensedChat||!preferences.alerts)return;let alive=true,last=null;async function poll(){try{const r=await fetch('/api/portal/chatbot/alerts',{cache:'no-store'});if(!r.ok)return;const d=await r.json();if(!alive)return;if(last!==null&&d.latest&&d.latest>last)setAlert('Nova mensagem recebida no WhatsApp.');last=d.latest||last||'';}catch{}}poll();const timer=setInterval(poll,30000);return()=>{alive=false;clearInterval(timer);};},[licensedChat,preferences.alerts,identity]);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/session?scope=portal", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((session) => {
        if (!active || !session?.authenticated) return;
        setProfile(session.profile);
        setIdentity(`plenium:workspace:${session.organizationId}:${session.user.id}`);
        fetch("/api/portal/subscription", {cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(active) setCentral(data);}).catch(()=>{});
        if (session.organizationId) {
          fetch("/api/portal/context", { cache: "no-store" })
            .then((r) => r.ok ? r.json() : null)
            .then((ctx) => {
              if (!ctx?.organization) return;
              setOrganization({ id: ctx.organization.id, nomeFantasia: ctx.organization.name, razaoSocial: ctx.organization.legal_name || ctx.organization.name, segmento: ctx.organization.segment, logoUrl: ctx.organization.logo_url || null, contatos: { email: ctx.organization.email, telefone: ctx.organization.phone }, configuracoes: ctx.organization.settings || {} });
              if (ctx.units) setUnits(ctx.units.map((u) => ({ id: u.id, nome: u.name, principal: u.is_main })));
            })
            .catch(() => {});
        }
        // O responsável contratual entra diretamente na Central; os demais
        // perfis entram na operação autorizada, sem escolha manual.
        setActiveModule(["NEXUS_ROOT", "NEXUS_ADMIN", "CLIENT_ADMIN"].includes(session.profile) ? "Central do Cliente" : "Visão geral");
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  async function logout() { const r=await fetch("/api/auth/logout?scope=portal", { method: "POST" }); if(r.ok) window.location.href = "/login"; else alert("Não foi possível encerrar a sessão. Tente novamente."); }
  if(!profile)return <main className="client-panel">Verificando ambiente autenticado…</main>;
  return <main className="client-shell plenium-operational" style={{'--accent':themes[current?.family]||'#2563eb','--accent-strong':themes[current?.family]||'#1d4ed8','--soft':'#f1f5f9','--surface':'#ffffff'}}>
  <header className="plenium-header"><div className="client-brand"><img src={organization.logoUrl||"/branding/plenium-symbol.png"} alt="PLENIUM"/><div><strong>{organization.nomeFantasia}</strong><span>{units[0]?.nome||"Unidade Matriz"} · {profile}</span></div></div><div className="plenium-actions"><button className="ghost-button" onClick={toggleFull}>{full?'Sair da tela cheia':'Tela cheia'}</button><button className="ghost-button" onClick={logout}>Sair</button></div></header>
  <nav className="plenium-tabs" aria-label="Ambientes contratados">{environments.map(p=><button key={p.family} aria-pressed={current?.family===p.family} onClick={()=>{setFamily(p.family);setActiveModule('Operação');}}>PLENIUM {p.name} · {p.plan}</button>)}{!environments.length&&<span>{licenseError?'Licenciamento indisponível':licenses?'Nenhum ambiente operacional contratado':'Verificando licenças…'}</span>}</nav>
  <nav className="plenium-tabs plenium-subtabs" aria-label="Áreas disponíveis">{modules.map(item=><button key={item} aria-pressed={selected===item} onClick={()=>setActiveModule(item)}>{item}</button>)}{licensedChat&&<button onClick={()=>setChatOpen(true)}>Meu Chatbot</button>}</nav>
  <section className="client-workspace"><header className="client-topbar"><div><span className="eyebrow">AMBIENTE PLENIUM</span><h1>{selected}</h1><p>{current?`PLENIUM ${current.name} · ${current.plan}`:organization.nomeFantasia}</p></div></header>
  {alert&&<div role="status" className="client-panel">{alert} <button className="ghost-button" onClick={()=>setAlert('')}>Dispensar</button></div>}
  {selected==='Central do Cliente'&&canManageSubscription?<CentralCliente central={central}/>:selected==='Meu Financeiro'&&canManageSubscription?<Financeiro/>:selected==='Meus Produtos'?<OperationalProducts/>:selected==='Usuários'&&canEdit?<UsersManagement organizationId={organization.id} canInvite={canManageSubscription}/>:selected==='Configurações'&&canEdit?<OrganizationSettings organization={organization} organizationId={organization.id}/>:selected==='Visão geral'?<section className="client-panel"><h2>Bem-vindo ao PLENIUM</h2><p>Unidades cadastradas: {units.length} · Produtos operacionais: {licenses?products.length:'—'}</p></section>:current?<section className="client-panel"><h2>{current.name} — {selected}</h2><p>Plano {current.plan}. Ambiente licenciado; funcionalidades específicas ainda em desenvolvimento.</p>{management&&current.family!=='GESTAO'&&<section className="client-panel"><h3>Gestão integrado · {management.plan}</h3><p>Licença de Gestão vigente. Funcionalidades de gestão ainda em desenvolvimento.</p></section>}</section>:null}
  {licensedChat&&<><label className="plenium-alert-pref"><input type="checkbox" checked={!!preferences.alerts} onChange={e=>update({alerts:e.target.checked})}/> Alertas de novas mensagens</label><ChatDock canEdit={canEdit} preferences={preferences} update={update} open={chatOpen} setOpen={setChatOpen}/></>}
  </section></main>;
}
