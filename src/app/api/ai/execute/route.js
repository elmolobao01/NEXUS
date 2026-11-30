import { OPERATION } from "@/lib/auth/master-context";
import { NextResponse } from "next/server";
import { normalizeAiRequest } from "@/core/ia/config";
import { executeProvider } from "@/core/ia/router";
import { estimateTokenCost } from "@/core/ia/cost";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLIC_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

function bearer(r){ const h=r.headers.get("authorization")||""; return h.startsWith("Bearer ")?h.slice(7):null; }
function supabaseHeaders({ apiKey, authToken, prefer } = {}){
  const headers = { apikey: apiKey, "Content-Type": "application/json" };
  if(authToken) headers.Authorization = `Bearer ${authToken}`;
  if(prefer) headers.Prefer = prefer;
  return headers;
}
async function sb(path,{apiKey=SERVICE,authToken=SERVICE,method="GET",body,prefer}={}){
  if(!URL || !apiKey) throw new Error("SUPABASE_CONFIG_MISSING");
  const r=await fetch(`${URL}/rest/v1/${path}`,{
    method,
    headers:supabaseHeaders({apiKey,authToken,prefer}),
    body:body?JSON.stringify(body):undefined,
    cache:"no-store"
  });
  let data=null; try{data=await r.json();}catch{}
  if(!r.ok) throw new Error(`SUPABASE_${r.status}:${JSON.stringify(data)}`);
  return data;
}
async function context(request){
  const token=bearer(request) || request.cookies.get("nexus_admin_access_token")?.value || null;
  if(!token || !URL || !PUBLIC_KEY) return null;

  // Alinha o AI Router ao mesmo fluxo de autenticação já validado no Console ROOT:
  // 1) valida o JWT no Supabase Auth; 2) busca explicitamente o perfil do mesmo user_id.
  const authResponse = await fetch(`${URL}/auth/v1/user`, {
    headers: supabaseHeaders({ apiKey: PUBLIC_KEY, authToken: token }),
    cache: "no-store",
  });
  if(!authResponse.ok) return null;
  let authUser=null; try{ authUser=await authResponse.json(); }catch{}
  if(!authUser?.id) return null;

  const profileApiKey = SERVICE || PUBLIC_KEY;
  const profileAuth = SERVICE || token;
  const rows=await sb(
    `nexus_user_profiles?select=user_id,organization_id,profile,active&user_id=eq.${encodeURIComponent(authUser.id)}&active=eq.true&limit=1`,
    {apiKey:profileApiKey,authToken:profileAuth}
  );
  const p=rows?.[0];
  return p?.user_id && p?.organization_id
    ? {token,userId:p.user_id,organizationId:p.organization_id,profile:p.profile}
    : null;
}
async function economicAttribution(ctx, metadata = {}){
  // Benchmark e operações ROOT pertencem ao custo interno da própria PLENIUM.
  if(metadata?.benchmark === true || ctx?.profile === "NEXUS_ROOT" || ctx?.organizationId === OPERATION) {
    return { economicScope: "INTERNAL", clientId: null };
  }
  try {
    const rows = await sb(`nexus_clients?select=id&organization_id=eq.${encodeURIComponent(ctx.organizationId)}&limit=1`);
    if(rows?.[0]?.id) return { economicScope: "CLIENT", clientId: rows[0].id };
  } catch {}
  return { economicScope: "UNASSIGNED", clientId: null };
}
async function chooseRoute(level,operationType){
  const op=encodeURIComponent(operationType);
  const select="id,operation_type,level,priority,min_quality_score,model:nexus_ai_models!nexus_ai_routes_model_id_fkey(id,code,name,level,active,input_cost_per_million,output_cost_per_million,reference_input_cost_per_million,reference_output_cost_per_million,billing_mode,provider:nexus_ai_providers(id,code,name,active)),fallback:nexus_ai_models!nexus_ai_routes_fallback_model_id_fkey(id,code,name,level,active,input_cost_per_million,output_cost_per_million,reference_input_cost_per_million,reference_output_cost_per_million,billing_mode,provider:nexus_ai_providers(id,code,name,active))";
  const rows=await sb(`nexus_ai_routes?select=${select}&active=eq.true&level=eq.${level}&operation_type=in.(${op},*)&order=priority.asc&limit=20`);
  const available=(rows||[]).filter(r=>
    r?.model?.active && r?.model?.provider?.active && Number(r?.model?.level) === Number(level)
  );
  const matching = available.filter(r=>r.operation_type===operationType);
  const candidates = matching.length ? matching : available.filter(r=>r.operation_type==='*');
  if (!candidates.length) return null;
  // Respeita prioridade configurada e mantém uma segunda rota ativa como contingência.
  const intelligent = await selectIntelligentRoute(candidates,operationType);
  const primary = intelligent?.primary || candidates[0];
  const alternate = intelligent?.alternate || candidates.find(r=>r.model?.id!==primary.model?.id)?.model || null;
  return { ...primary, economicFallback: alternate, intelligentSelection: Boolean(intelligent), selectedCapability:intelligent?.capability || capabilityFor(operationType), routerDiagnostics: intelligent?.diagnostics || {reason:"Evidências insuficientes ou indisponíveis; prioridade configurada mantida.",candidates:candidates.map(r=>({model:r.model.code,provider:r.model.provider.code,priority:r.priority,minimumQuality:Math.max(70,Number(r.min_quality_score||0)),eligible:false}))} };
}
// v0.11: recomendações baseadas apenas em execuções válidas, sem promover
// modelos inativos nem confundir falhas de capacidade com notas de qualidade.
const CAPABILITY_BY_OPERATION = {assistant:"Texto",docs:"Documentos",analytics:"Análise",knowledge:"Confiabilidade"};
function capabilityFor(operationType){
  const aliases={classify_text:"Texto",summarize_text:"Texto",draft_communication:"Comunicação",extract_structured:"Extração",analyze_metrics:"Análise"};
  return aliases[operationType] || CAPABILITY_BY_OPERATION[operationType] || null;
}
async function selectIntelligentRoute(candidates, operationType){
  const capability=capabilityFor(operationType);
  if(!capability || candidates.length<2) return null;
  try{
    const runs=await sb("nexus_ai_benchmark_runs?select=auto_score,run_status,operation:nexus_ai_operations(model_id),case:nexus_ai_benchmark_cases(category)&run_status=eq.SUCCESS&auto_score=not.is.null&order=created_at.desc&limit=250");
    const stats=new Map();
    for(const run of runs||[]){
      if(String(run.case?.category||"").toLowerCase()!==capability.toLowerCase()) continue;
      const id=run.operation?.model_id;
      if(!id || !Number.isFinite(Number(run.auto_score))) continue;
      const record=stats.get(id)||{n:0,total:0};
      record.n++;record.total+=Math.max(0,Math.min(100,Number(run.auto_score)));
      stats.set(id,record);
    }
    const eligible=candidates.map(route=>{
      const st=stats.get(route.model.id);
      if(!st || st.n<2) return null;
      const quality=st.total/st.n;
      const minimum=Number(route.min_quality_score||0);
      if(quality<Math.max(70,minimum)) return null;
      const m=route.model;
      // Referência paga mesmo para modelos atualmente subsidiados por Free Tier.
      const input=Number(m.reference_input_cost_per_million ?? m.input_cost_per_million ?? 0);
      const output=Number(m.reference_output_cost_per_million ?? m.output_cost_per_million ?? 0);
      const price=Math.max(0,input)+Math.max(0,output);
      return {route,quality,price};
    }).filter(Boolean);
    if(eligible.length<2) return null; // Sem evidência comparável: prioridade manual.
    const maxPrice=Math.max(...eligible.map(x=>x.price),0.000001);
    eligible.forEach(x=>{x.score=x.quality*.8+20*(1-x.price/maxPrice);});
    eligible.sort((a,b)=>b.score-a.score || a.route.priority-b.route.priority);
    return {primary:eligible[0].route,alternate:eligible[1].route.model,capability,diagnostics:{reason:"Seleção por qualidade (80%) e custo de referência (20%).",candidates:eligible.map(x=>({model:x.route.model.code,provider:x.route.model.provider.code,quality:Number(x.quality.toFixed(2)),score:Number(x.score.toFixed(2)),referencePricePerMillionCombined:x.price,samples:stats.get(x.route.model.id)?.n,minimumQuality:Math.max(70,Number(x.route.min_quality_score||0)),eligible:true}))}};
  }catch{
    return null; // Falha de leitura do benchmark nunca derruba o Router.
  }
}
async function chooseBenchmarkModel(modelCode, level){
  if(!modelCode) return null;
  const wanted=String(modelCode).trim();
  const select="id,code,name,level,active,input_cost_per_million,output_cost_per_million,reference_input_cost_per_million,reference_output_cost_per_million,billing_mode,provider:nexus_ai_providers(id,code,name,active)";
  // Evita ambiguidades de encoding em códigos que contêm "/" (ex.: qwen/qwen3.8-27b).
  // Carregamos os modelos ativos do mesmo nível e resolvemos o código exatamente em memória.
  const rows=await sb(`nexus_ai_models?select=${select}&active=eq.true&level=eq.${Number(level)}&limit=100`);
  const model=(rows||[]).find((item)=>String(item?.code||"").trim()===wanted) || null;
  if(!model?.provider?.active || Number(model.level)!==Number(level)) return null;
  return model;
}
async function enforceLimit(orgId, operationType){
  const limits=await sb(`nexus_ai_client_limits?select=*&organization_id=eq.${orgId}&active=eq.true&operation_type=in.(${encodeURIComponent(operationType)},*)`);
  if(!limits?.length) return;
  const start=new Date(); start.setUTCDate(1); start.setUTCHours(0,0,0,0);
  const ops=await sb(`nexus_ai_operations?select=id,cost_usd,input_tokens,output_tokens&organization_id=eq.${orgId}&created_at=gte.${encodeURIComponent(start.toISOString())}&status=in.(SUCCESS,RUNNING)`);
  const usage={operations:ops?.length||0,cost:(ops||[]).reduce((s,x)=>s+Number(x.cost_usd||0),0),input:(ops||[]).reduce((s,x)=>s+Number(x.input_tokens||0),0),output:(ops||[]).reduce((s,x)=>s+Number(x.output_tokens||0),0)};
  for(const l of limits){
    const exceeded=(l.monthly_operations!=null&&usage.operations>=Number(l.monthly_operations))||(l.monthly_cost_usd!=null&&usage.cost>=Number(l.monthly_cost_usd))||(l.monthly_input_tokens!=null&&usage.input>=Number(l.monthly_input_tokens))||(l.monthly_output_tokens!=null&&usage.output>=Number(l.monthly_output_tokens));
    if(exceeded&&l.hard_limit) throw new Error("AI_CLIENT_LIMIT_EXCEEDED");
  }
}
function modelCost(model,result){
  if(Number.isFinite(Number(result?.providerCostUsd))) return Number(result.providerCostUsd);
  return estimateTokenCost({
    inputTokens:result.inputTokens,
    outputTokens:result.outputTokens,
    inputCostPerMillion:model.input_cost_per_million,
    outputCostPerMillion:model.output_cost_per_million
  });
}
function referenceModelCost(model,result){
  return estimateTokenCost({
    inputTokens:result.inputTokens,
    outputTokens:result.outputTokens,
    inputCostPerMillion:model.reference_input_cost_per_million ?? model.input_cost_per_million,
    outputCostPerMillion:model.reference_output_cost_per_million ?? model.output_cost_per_million
  });
}
function normalizeStructuredOutput(output){
  if(typeof output !== "string") return { output, parsed: true };
  const trimmed=output.trim();
  const unfenced=trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try{
    return { output: JSON.parse(unfenced), parsed: true };
  }catch{
    return { output, parsed: false };
  }
}

export async function POST(request){
  const started=Date.now(); let op=null; let diagnosticSelected=null; let diagnosticBenchmarkModel=null; let diagnosticStage="request";
  try{
    diagnosticStage="auth";
    const ctx=await context(request); if(!ctx) throw new Error("UNAUTHORIZED");
    diagnosticStage="parse_request";
    const rawBody=await request.json();
    const req=normalizeAiRequest(rawBody);
    diagnosticStage="client_limit";
    await enforceLimit(ctx.organizationId,req.operationType);

    // Somente ROOT pode acionar falha sintética. Nunca enviar a simulação ao provider.
    const controlledFallbackTest = req.metadata?.rootFallbackTest === true;
    if (controlledFallbackTest && ctx.profile !== "NEXUS_ROOT") throw new Error("ROOT_FALLBACK_TEST_FORBIDDEN");
    if (controlledFallbackTest && req.metadata?.benchmark === true) throw new Error("ROOT_FALLBACK_TEST_INVALID_MODE");
    const requestedBenchmarkModel = req.metadata?.benchmark === true ? req.metadata?.targetModelCode : null;
    diagnosticBenchmarkModel = requestedBenchmarkModel || null;
    const canPinBenchmarkModel = ["NEXUS_ROOT","NEXUS_ADMIN"].includes(ctx.profile);
    let selected = null;
    let fallback = null;
    let intelligentSelection = false;
    let selectedCapability = null;
    let routerDiagnostics = null;

    if(requestedBenchmarkModel){
      diagnosticStage="benchmark_authorization";
      if(!canPinBenchmarkModel) throw new Error("AI_BENCHMARK_MODEL_FORBIDDEN");
      diagnosticStage="benchmark_model_resolution";
      selected = await chooseBenchmarkModel(requestedBenchmarkModel, req.level);
      if(!selected) throw new Error("AI_BENCHMARK_MODEL_NOT_AVAILABLE");
    }else{
      diagnosticStage="route_resolution";
      const route=await chooseRoute(req.level,req.operationType);
      if(!route?.model?.provider) throw new Error("AI_ROUTE_NOT_FOUND");
      selected=route.model;
      intelligentSelection=Boolean(route.intelligentSelection);
      selectedCapability=route.selectedCapability;
      routerDiagnostics=route.routerDiagnostics;
      fallback=route.fallback?.active && route.fallback?.provider?.active ? route.fallback : route.economicFallback;
    }

    if (controlledFallbackTest && (!fallback?.active || !fallback?.provider?.active || fallback.id === selected.id || Number(fallback.level) !== Number(req.level))) {
      throw new Error("ROOT_FALLBACK_TEST_NO_ALTERNATE_ROUTE");
    }
    diagnosticSelected = selected;

    diagnosticStage="operation_create";
    const attribution = await economicAttribution(ctx, req.metadata);
    [op]=await sb("nexus_ai_operations",{method:"POST",body:[{
      organization_id:ctx.organizationId,
      client_id:attribution.clientId,
      economic_scope:attribution.economicScope,
      user_id:ctx.userId,
      operation_type:req.operationType,
      requested_level:req.level,
      status:"RUNNING",
      provider_id:selected.provider.id,
      model_id:selected.id,
      metadata:req.metadata
    }],prefer:"return=representation"});

    let result, fallbackUsed=false, routerDecision=intelligentSelection ? "BENCHMARK_COST_QUALITY" : "CONFIGURED_PRIORITY", fallbackReason=null;
    diagnosticStage="provider_execute";
    try{
      if (controlledFallbackTest) throw new Error("SIMULATED_HTTP_429_ROOT_TEST");
      result=await executeProvider(selected.provider.code,{input:req.input,operationType:req.operationType,metadata:req.metadata,modelCode:selected.code});
    }catch(primaryError){
      if(requestedBenchmarkModel || !fallback?.active || !fallback?.provider?.active || fallback.id===selected.id || Number(fallback.level)!==Number(req.level)) throw primaryError;
      fallbackReason = String(primaryError.message||primaryError).slice(0,500);
      routerDecision = /429|RATE_LIMIT|TPM|RPM|RPD|TPD/i.test(fallbackReason) ? "CAPACITY_FALLBACK" : "ERROR_FALLBACK";
      await sb("nexus_ai_fallbacks",{method:"POST",body:[{operation_id:op.id,from_model_id:selected.id,to_model_id:fallback.id,reason:fallbackReason}]});
      selected=fallback; fallbackUsed=true; diagnosticSelected = selected;
      result=await executeProvider(selected.provider.code,{input:req.input,operationType:req.operationType,metadata:req.metadata,modelCode:selected.code});
    }

    const wantsJson = req.metadata?.responseFormat === "json";
    const normalized = wantsJson ? normalizeStructuredOutput(result.output) : { output: result.output, parsed: null };
    const cost=modelCost(selected,result);
    const referenceCost=referenceModelCost(selected,result);
    const billingMode=selected.billing_mode || (cost === 0 ? "FREE_TIER" : "PAID");
    const latencyMs=Date.now()-started;
    await sb(`nexus_ai_operations?id=eq.${op.id}`,{method:"PATCH",body:{
      status:"SUCCESS",provider_id:selected.provider.id,model_id:selected.id,
      input_tokens:result.inputTokens||0,output_tokens:result.outputTokens||0,
      cost_usd:cost,latency_ms:latencyMs,fallback_used:fallbackUsed,completed_at:new Date().toISOString()
    }});
    await sb("nexus_ai_usage",{method:"POST",body:[{operation_id:op.id,organization_id:ctx.organizationId,provider_id:selected.provider.id,model_id:selected.id,input_tokens:result.inputTokens||0,output_tokens:result.outputTokens||0}]});
    await sb("nexus_ai_costs",{method:"POST",body:[{operation_id:op.id,organization_id:ctx.organizationId,provider_cost_usd:cost,reference_cost_usd:referenceCost,billing_mode:billingMode}]});

    return NextResponse.json({
      operationId:op.id,
      output:normalized.output,
      outputParsed:normalized.parsed,
      model:selected.code,
      provider:selected.provider.code,
      fallbackUsed,
      routerDecision: requestedBenchmarkModel ? "BENCHMARK_PINNED" : routerDecision,
      selectedCapability,
      routerDiagnostics: requestedBenchmarkModel ? {reason:"Modelo fixado para comparação de benchmark; seleção inteligente não aplicada.",candidates:[]} : routerDiagnostics,
      fallbackReason,
      controlledFallbackTest,
      latencyMs,
      usage:{inputTokens:result.inputTokens||0,outputTokens:result.outputTokens||0,costUsd:cost,referenceCostUsd:referenceCost,billingMode}
    },{headers:{"Cache-Control":"no-store"}});
  }catch(e){
    if(op?.id){try{await sb(`nexus_ai_operations?id=eq.${op.id}`,{method:"PATCH",body:{status:"FAILED",error_code:String(e.message).slice(0,500),latency_ms:Date.now()-started,completed_at:new Date().toISOString()}});}catch{}}
    const message=String(e.message||"AI_EXECUTION_FAILED");
    const code=message.includes("BAD_REQUEST")||message.includes("INVALID")?400
      :message.includes("UNAUTHORIZED")?401
      :message.includes("FORBIDDEN")||message.includes("ACCESS_DENIED")?403
      :message.includes("NOT_AVAILABLE")||message.includes("MODEL_NOT_FOUND")?404
      :message.includes("LIMIT_EXCEEDED")||message.includes("RATE_LIMIT")?429
      :500;
    const rateLimited = code === 429 || /RATE_LIMIT|TOO LARGE|TPM|RPM|RPD|TPD/i.test(message);
    return NextResponse.json({
      error:message,
      errorCode: rateLimited ? "RATE_LIMITED" : "AI_EXECUTION_FAILED",
      operationId:op?.id || null,
      provider:diagnosticSelected?.provider?.code || null,
      model:diagnosticSelected?.code || diagnosticBenchmarkModel || null,
      requestedModel:diagnosticBenchmarkModel,
      benchmark:Boolean(diagnosticBenchmarkModel),
      stage:diagnosticStage,
      latencyMs:Date.now()-started,
      failed:!rateLimited,
      rateLimited,
      retryable: rateLimited && !/too large|requested .*tokens|expected output token/i.test(message),
    },{status:code,headers:{"Cache-Control":"no-store"}});
  }
}
