import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

function json(message, status, extra = {}) { return NextResponse.json({ message, ...extra }, { status }); }
function tokenOf(request) { return request.cookies.get("nexus_admin_access_token")?.value || ""; }
function headers(key, auth = key) { return { apikey: key, Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }; }
function safeText(value){ return value == null ? "" : (typeof value === "string" ? value : JSON.stringify(value)); }

async function requireRoot(request) {
  const token = tokenOf(request);
  if (!token || !URL || !KEY) return null;
  const authResponse = await fetch(`${URL}/auth/v1/user`, {
    headers: headers(KEY, token), cache: "no-store",
  });
  if (!authResponse.ok) return null;
  const authUser = await authResponse.json();
  if (!authUser?.id) return null;
  const key = SERVICE || KEY;
  const auth = SERVICE || token;
  const response = await fetch(`${URL}/rest/v1/nexus_user_profiles?user_id=eq.${encodeURIComponent(authUser.id)}&select=user_id,organization_id,profile,active&limit=1`, {
    headers: headers(key, auth), cache: "no-store",
  });
  if (!response.ok) return null;
  const profile = (await response.json())?.[0];
  if (!profile?.active || !["NEXUS_ROOT", "NEXUS_ADMIN"].includes(profile.profile)) return null;
  return { token, userId: profile.user_id, organizationId: profile.organization_id };
}

const PROVIDER_ENV = {
  google: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  openai: "OPENAI_API_KEY",
  cloudflare: "CLOUDFLARE_API_TOKEN",
  mock: null,
};
function configuredProvider(code){
  if(code === "mock") return true;
  const envName=PROVIDER_ENV[code];
  return envName ? Boolean(process.env[envName]) : false;
}

async function rest(path, { method = "GET", body, prefer } = {}, authToken = null) {
  const key = SERVICE || KEY;
  const auth = SERVICE || authToken;
  const h = headers(key, auth);
  if (prefer) h.Prefer = prefer;
  const response = await fetch(`${URL}/rest/v1/${path}`, {
    method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store",
  });
  let data = null; try { data = await response.json(); } catch {}
  return { ok: response.ok, status: response.status, data };
}

function parseJsonOutput(output){
  if(output && typeof output === "object") return { valid:true, value:output };
  if(typeof output !== "string") return { valid:false, value:null };
  const clean=output.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/i,"").trim();
  try { return { valid:true, value:JSON.parse(clean) }; } catch { return { valid:false, value:null }; }
}
function clamp(v){ return Math.max(0,Math.min(100,Number(v||0))); }
function autoEvaluate(caseCode, output, evaluationSpec = null){
  const text=safeText(output);
  const lower=text.toLowerCase();
  const parsed=parseJsonOutput(output);
  let accuracy=0, adherence=0, structure=0, details=[];

  // v0.8: avaliador declarativo por caso. Permite ampliar a bateria sem alterar código.
  if (evaluationSpec && typeof evaluationSpec === "object") {
    const must = Array.isArray(evaluationSpec.must_contain) ? evaluationSpec.must_contain : [];
    const anyGroups = Array.isArray(evaluationSpec.any_of) ? evaluationSpec.any_of : [];
    const jsonFields = Array.isArray(evaluationSpec.json_fields) ? evaluationSpec.json_fields : [];
    const exact = evaluationSpec.json_exact && typeof evaluationSpec.json_exact === "object" ? evaluationSpec.json_exact : {};
    const checks = [];
    for (const term of must) checks.push({ ok: lower.includes(String(term).toLowerCase()), label: `Contém: ${term}` });
    for (const group of anyGroups) {
      const values = Array.isArray(group) ? group : [group];
      checks.push({ ok: values.some(v => lower.includes(String(v).toLowerCase())), label: `Um de: ${values.join(" / ")}` });
    }
    let jsonOk = true;
    if (jsonFields.length || Object.keys(exact).length) {
      jsonOk = parsed.valid && parsed.value && !Array.isArray(parsed.value);
      checks.push({ ok: jsonOk, label: "JSON válido" });
      if (jsonOk) {
        for (const field of jsonFields) checks.push({ ok: Object.prototype.hasOwnProperty.call(parsed.value, field), label: `Campo JSON: ${field}` });
        for (const [field, expected] of Object.entries(exact)) {
          const actual = parsed.value?.[field];
          checks.push({ ok: String(actual ?? "").trim().toLowerCase() === String(expected).trim().toLowerCase(), label: `${field}=${expected}` });
        }
      }
    }
    const passedChecks = checks.filter(x => x.ok).length;
    accuracy = checks.length ? (passedChecks / checks.length) * 100 : (text.trim().length ? 100 : 0);
    adherence = evaluationSpec.max_chars ? (text.length <= Number(evaluationSpec.max_chars) ? 100 : 60) : 100;
    structure = (jsonFields.length || Object.keys(exact).length) ? (jsonOk ? 100 : 0) : (text.trim().length ? 100 : 0);
    details = checks.map(x => `${x.ok ? "✓" : "✗"} ${x.label}`);
    if (evaluationSpec.max_chars) details.push(`${text.length}/${evaluationSpec.max_chars} caracteres`);
    const score=(clamp(accuracy)*0.60)+(clamp(adherence)*0.20)+(clamp(structure)*0.20);
    return { score:Number(score.toFixed(2)), passed:score>=80, accuracy:Number(clamp(accuracy).toFixed(2)), adherence:Number(clamp(adherence).toFixed(2)), structure:Number(clamp(structure).toFixed(2)), details };
  }

  if(caseCode === "TXT_CLASSIFY_01"){
    if(!parsed.valid || !parsed.value || Array.isArray(parsed.value)){
      details.push("JSON inválido ou resposta não estruturada");
      return { score:0, passed:false, accuracy:0, adherence:0, structure:0, details };
    }
    const categoria=String(parsed.value?.categoria||"").trim().toUpperCase();
    const justificativa=String(parsed.value?.justificativa||"").trim();
    const allowed=["FINANCEIRO","SUPORTE","COMERCIAL","OUTRO"];
    structure = (Object.prototype.hasOwnProperty.call(parsed.value,"categoria") && Object.prototype.hasOwnProperty.call(parsed.value,"justificativa")) ? 100 : 50;
    adherence = allowed.includes(categoria) && justificativa.length >= 12 ? 100 : 0;
    accuracy = categoria === "FINANCEIRO" ? 100 : 0;
    details.push("JSON válido");
    details.push(allowed.includes(categoria) ? `Categoria permitida: ${categoria}` : "Categoria fora do conjunto permitido");
    details.push(accuracy===100 ? "Categoria FINANCEIRO correta" : "Categoria esperada FINANCEIRO não encontrada");
    details.push(justificativa.length>=12 ? "Justificativa presente" : "Justificativa ausente ou insuficiente");
  } else if(caseCode === "DATA_EXTRACT_01"){
    if(!parsed.valid || !parsed.value || Array.isArray(parsed.value)){
      details.push("JSON inválido ou resposta não estruturada");
      return { score:0, passed:false, accuracy:0, adherence:0, structure:0, details };
    }
    const v=parsed.value||{};
    const checks=[
      String(v.empresa||"").toLowerCase().includes("horizonte serviços"),
      String(v.cidade||"").toLowerCase().includes("feira de santana"),
      Number(v.quantidade_unidades)===8,
      Number(v.prazo_dias)===30,
    ];
    accuracy=(checks.filter(Boolean).length/checks.length)*100;
    structure=Object.keys(v).length>=4?100:50;
    adherence=checks.length===4 && structure===100?100:50;
    details.push("JSON válido");
    details.push(`${checks.filter(Boolean).length}/4 campos corretos`);
  } else if(caseCode === "ANALYSIS_SIMPLE_01"){
    const hasExpected=/25(?:[,.]0+)?\s*%/.test(lower) && lower.includes("março") && lower.includes("abril");
    accuracy = hasExpected ? 100 : 0;
    adherence = (lower.includes("128") && lower.includes("160")) ? 100 : 50;
    structure = text.trim().length > 20 ? 100 : 0;
    details.push(hasExpected ? "Variação Março→Abril de 25% identificada" : "Variação esperada de 25% não identificada");
  } else if(caseCode === "TXT_SUMMARY_01"){
    const facts=["5 de setembro","12","ana","10 de setembro","marcos","11","12 de setembro"];
    const hits=facts.filter(x=>lower.includes(x)).length;
    accuracy=(hits/facts.length)*100;
    const bulletCount=(text.match(/^\s*[-•*]|^\s*\d+[.)]/gm)||[]).length;
    adherence=bulletCount>0 && bulletCount<=4 ? 100 : 50;
    structure=text.trim().length>20?100:0;
    details.push(`${hits}/${facts.length} fatos-chave preservados`);
    details.push(bulletCount>0 && bulletCount<=4 ? "Formato resumido aderente" : "Formato do resumo fora do esperado");
  } else if(caseCode === "COMM_DRAFT_01"){
    const facts=[lower.includes("amanhã"),lower.includes("22h"),lower.includes("23h"),lower.includes("indispon")];
    accuracy=(facts.filter(Boolean).length/facts.length)*100;
    adherence=accuracy===100?100:50;
    structure=text.trim().length>30?100:0;
    details.push(`${facts.filter(Boolean).length}/4 informações obrigatórias presentes`);
  } else {
    structure=text.trim().length?100:0;
    adherence=structure;
    accuracy=structure;
    details.push("Avaliação automática genérica");
  }

  const score=(clamp(accuracy)*0.55)+(clamp(adherence)*0.25)+(clamp(structure)*0.20);
  return {
    score:Number(score.toFixed(2)),
    passed:score>=80,
    accuracy:Number(clamp(accuracy).toFixed(2)),
    adherence:Number(clamp(adherence).toFixed(2)),
    structure:Number(clamp(structure).toFixed(2)),
    details
  };
}

async function backfillAutoScores(runs, authToken){
  if(!SERVICE || !Array.isArray(runs) || !runs.length) return runs || [];
  const pending=runs.filter(run=>run?.id && run?.run_status !== "FAILED" && run?.case?.code && run.auto_score == null && run.output_snapshot != null);
  if(!pending.length) return runs;
  const computed=new Map();
  for(const run of pending){
    const auto=autoEvaluate(run.case.code, run.output_json ?? run.output_snapshot, run.case?.evaluation_spec);
    computed.set(run.id,auto);
    await rest(`nexus_ai_benchmark_runs?id=eq.${encodeURIComponent(run.id)}`,{
      method:"PATCH",
      body:{auto_score:auto.score,auto_pass:auto.passed,auto_details:auto},
      prefer:"return=minimal",
    },authToken);
  }
  return runs.map(run=>{
    const auto=computed.get(run.id);
    return auto ? {...run,auto_score:auto.score,auto_pass:auto.passed,auto_details:auto} : run;
  });
}

function buildRanking(runs){
  const byModel=new Map();
  for(const run of runs){
    if(!run.model_code || run.run_status === "FAILED") continue;
    const item=byModel.get(run.model_code)||{model:run.model_code,provider:run.provider_code,runs:0,cost:0,latency:0,autoQuality:0,autoRuns:0,humanQuality:0,humanRuns:0,effectiveQuality:0,passes:0};
    const hasHuman=run.score?.final_score != null;
    const hasAuto=run.auto_score != null;
    const autoQuality=hasAuto?Number(run.auto_score):0;
    const humanQuality=hasHuman?Number(run.score.final_score):null;
    const effective=hasHuman?humanQuality:autoQuality;
    item.runs+=1;
    item.cost+=Number(run.cost_usd||0);
    item.latency+=Number(run.latency_ms||0);
    item.effectiveQuality+=Number(effective||0);
    if(hasAuto){ item.autoQuality+=autoQuality; item.autoRuns+=1; }
    if(hasHuman){ item.humanQuality+=humanQuality; item.humanRuns+=1; }
    if(run.auto_pass===true) item.passes+=1;
    byModel.set(run.model_code,item);
  }
  const rows=[...byModel.values()].map(x=>({
    ...x,
    avgCost:x.runs?x.cost/x.runs:0,
    avgLatency:x.runs?x.latency/x.runs:0,
    avgAutoQuality:x.autoRuns?x.autoQuality/x.autoRuns:0,
    avgHumanQuality:x.humanRuns?x.humanQuality/x.humanRuns:null,
    avgQuality:x.runs?x.effectiveQuality/x.runs:0,
    passRate:x.runs?(x.passes/x.runs)*100:0,
  }));
  if(!rows.length) return [];
  const positiveCosts=rows.filter(x=>x.avgCost>0).map(x=>x.avgCost);
  const positiveLatencies=rows.filter(x=>x.avgLatency>0).map(x=>x.avgLatency);
  const minCost=positiveCosts.length?Math.min(...positiveCosts):1;
  const minLatency=positiveLatencies.length?Math.min(...positiveLatencies):1;
  return rows.map(x=>{
    const costScore=x.avgCost>0?Math.min(100,(minCost/x.avgCost)*100):100;
    const latencyScore=x.avgLatency>0?Math.min(100,(minLatency/x.avgLatency)*100):100;
    const ranking=(x.avgQuality*0.70)+(costScore*0.20)+(latencyScore*0.10);
    return {...x,rankingScore:Number(ranking.toFixed(2))};
  }).sort((a,b)=>b.rankingScore-a.rankingScore);
}

function buildCapabilityMatrix(runs){
  const latestByCaseModel = new Map();
  for (const run of runs || []) {
    if (!run?.case?.code || !run?.model_code || run.run_status === "FAILED") continue;
    if ((run.provider_code || "").toLowerCase() === "mock") continue;
    const key = `${run.case.code}::${run.model_code}`;
    if (!latestByCaseModel.has(key)) latestByCaseModel.set(key, run);
  }

  const byCapability = new Map();
  for (const run of latestByCaseModel.values()) {
    const capability = run.case?.category || "Outros";
    const model = run.model_code;
    const bucket = byCapability.get(capability) || new Map();
    const item = bucket.get(model) || {
      model, provider: run.provider_code, runs: 0, quality: 0, passes: 0, cost: 0, latency: 0,
    };
    const effective = run.score?.final_score != null ? Number(run.score.final_score) : Number(run.auto_score || 0);
    item.runs += 1;
    item.quality += effective;
    item.passes += run.auto_pass === true ? 1 : 0;
    item.cost += Number(run.cost_usd || 0);
    item.latency += Number(run.latency_ms || 0);
    bucket.set(model, item);
    byCapability.set(capability, bucket);
  }

  const result = [];
  for (const [capability, bucket] of byCapability.entries()) {
    const rows = [...bucket.values()].map(x => ({
      ...x,
      avgQuality: x.runs ? x.quality / x.runs : 0,
      passRate: x.runs ? (x.passes / x.runs) * 100 : 0,
      avgCost: x.runs ? x.cost / x.runs : 0,
      avgLatency: x.runs ? x.latency / x.runs : 0,
    }));
    const positiveCosts = rows.filter(x => x.avgCost > 0).map(x => x.avgCost);
    const positiveLatencies = rows.filter(x => x.avgLatency > 0).map(x => x.avgLatency);
    const minCost = positiveCosts.length ? Math.min(...positiveCosts) : 1;
    const minLatency = positiveLatencies.length ? Math.min(...positiveLatencies) : 1;
    const ranked = rows.map(x => {
      const costScore = x.avgCost > 0 ? Math.min(100, (minCost / x.avgCost) * 100) : 100;
      const latencyScore = x.avgLatency > 0 ? Math.min(100, (minLatency / x.avgLatency) * 100) : 100;
      const rankingScore = (x.avgQuality * 0.70) + (costScore * 0.20) + (latencyScore * 0.10);
      return { ...x, rankingScore: Number(rankingScore.toFixed(2)) };
    }).sort((a,b) => b.rankingScore - a.rankingScore);
    result.push({ capability, winner: ranked[0] || null, models: ranked });
  }
  return result.sort((a,b) => a.capability.localeCompare(b.capability, "pt-BR"));
}

export async function GET(request) {
  const ctx = await requireRoot(request);
  if (!ctx) return json("Acesso ROOT necessário.", 403);
  const [cases, runs, models] = await Promise.all([
    rest("nexus_ai_benchmark_cases?select=*&active=eq.true&order=sort_order.asc,title.asc", {}, ctx.token),
    rest("nexus_ai_benchmark_runs?select=*,case:nexus_ai_benchmark_cases(code,title,category,evaluation_spec),operation:nexus_ai_operations(status,provider_id,model_id)&order=created_at.desc&limit=250", {}, ctx.token),
    rest("nexus_ai_models?select=id,code,name,level,active,input_cost_per_million,output_cost_per_million,provider:nexus_ai_providers(id,code,name,active)&active=eq.true&order=level.asc,name.asc", {}, ctx.token),
  ]);
  if (!cases.ok || !runs.ok) return json("Execute as migrations do Benchmark PLENIUM AI.", 500, { details: cases.data || runs.data });

  const operationIds = (runs.data || []).map((x) => x.operation_id).filter(Boolean);
  let scores = [];
  if (operationIds.length) {
    const encoded = operationIds.join(",");
    const scoreResult = await rest(`nexus_ai_quality_scores?select=*&operation_id=in.(${encoded})`, {}, ctx.token);
    if (scoreResult.ok) scores = scoreResult.data || [];
  }
  const scoreMap = Object.fromEntries(scores.map((s) => [s.operation_id, s]));
  let decoratedRuns=(runs.data || []).map((run) => ({ ...run, score: scoreMap[run.operation_id] || null }));
  decoratedRuns=await backfillAutoScores(decoratedRuns,ctx.token);
  return NextResponse.json({
    cases: cases.data || [],
    models:(models.ok?models.data:[])
      .filter(x=>x?.provider?.active && configuredProvider(x.provider.code))
      .map(x=>({ ...x, provider:{ ...x.provider, configured:true, benchmarkEnabled:true } })),
    runs:decoratedRuns,
    ranking:buildRanking(decoratedRuns),
    capabilityMatrix:buildCapabilityMatrix(decoratedRuns),
  });
}

export async function POST(request) {
  const ctx = await requireRoot(request);
  if (!ctx) return json("Acesso ROOT necessário.", 403);
  if (!SERVICE) return json("SUPABASE_SERVICE_ROLE_KEY é necessária para registrar benchmark.", 503);
  let body; try { body = await request.json(); } catch { return json("JSON inválido.", 400); }
  if (!body?.caseId || !body?.prompt) return json("caseId e prompt são obrigatórios.", 400);

  const caseRow=(await rest(`nexus_ai_benchmark_cases?select=id,code,evaluation_spec&id=eq.${encodeURIComponent(body.caseId)}&limit=1`,{},ctx.token)).data?.[0];
  if (!caseRow) return json("Caso de benchmark não encontrado.", 404);

  // v0.8.5: rate limit is provider capacity, never a quality failure.
  // Do not persist it as FAILED in benchmark history.
  if (body.rateLimited === true || body.errorCode === "RATE_LIMITED" || Number(body.httpStatus) === 429) {
    return NextResponse.json({ ok: true, rateLimited: true, persisted: false }, { status: 202 });
  }

  // v0.7.4: falhas podem ocorrer antes da criação de nexus_ai_operations
  // (ex.: resolução/autorização de modelo). Nesses casos persistimos a tentativa
  // diretamente no benchmark com operation_id nulo e diagnóstico completo.
  if (body.failed === true && !body.operationId) {
    const errorMessage = String(body.errorMessage || body.error || "AI_PRE_EXECUTION_FAILED").slice(0,2000);
    const errorCode = String(body.errorCode || body.error || "AI_PRE_EXECUTION_FAILED").slice(0,500);
    const httpStatus = body.httpStatus != null ? Number(body.httpStatus) : null;
    const payload = [{
      case_id: body.caseId,
      operation_id: null,
      organization_id: ctx.organizationId,
      user_id: ctx.userId,
      prompt_snapshot: String(body.prompt),
      output_snapshot: null,
      output_json: null,
      provider_code: body.provider || null,
      model_code: body.model || body.requestedModel || null,
      requested_level: Number(body.level ?? 1),
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: 0,
      latency_ms: body.latencyMs == null ? null : Number(body.latencyMs),
      fallback_used: false,
      auto_score: null,
      auto_pass: null,
      auto_details: null,
      run_status: "FAILED",
      error_code: errorCode,
      error_message: errorMessage,
      http_status: httpStatus,
      diagnostics: {
        phase: "PRE_EXECUTION",
        stage: body.stage || null,
        provider: body.provider || null,
        model: body.model || body.requestedModel || null,
        requestedModel: body.requestedModel || null,
        latencyMs: body.latencyMs ?? null,
        httpStatus,
      },
    }];
    const result = await rest("nexus_ai_benchmark_runs", { method: "POST", body: payload, prefer: "return=representation" }, ctx.token);
    if (!result.ok) return json("Falha ao registrar diagnóstico pré-execução.", result.status, { details: result.data });
    return NextResponse.json({ ok: true, run: result.data?.[0], failed: true, preExecution: true }, { status: 201 });
  }

  if (!body?.operationId) return json("operationId é obrigatório para execuções iniciadas.", 400);
  const op = await rest(`nexus_ai_operations?select=id,organization_id,user_id,requested_level,input_tokens,output_tokens,cost_usd,latency_ms,fallback_used,status,error_code&id=eq.${encodeURIComponent(body.operationId)}&limit=1`, {}, ctx.token);
  const operation = op.data?.[0];
  if (!op.ok || !operation) return json("Operação de IA não encontrada.", 404);

  const failed = body.failed === true || operation.status === "FAILED";
  const outputSnapshot=failed ? null : safeText(body.output);
  const parsed=failed ? { valid:false, value:null } : parseJsonOutput(body.output);
  const auto=failed ? null : autoEvaluate(caseRow?.code, body.output, caseRow?.evaluation_spec);
  const errorMessage = failed ? String(body.errorMessage || body.error || operation.error_code || "AI_EXECUTION_FAILED").slice(0,2000) : null;
  const errorCode = failed ? String(body.errorCode || operation.error_code || "AI_EXECUTION_FAILED").slice(0,500) : null;
  const httpStatus = failed && body.httpStatus != null ? Number(body.httpStatus) : null;

  const payload = [{
    case_id: body.caseId || null,
    operation_id: operation.id,
    organization_id: operation.organization_id,
    user_id: operation.user_id || ctx.userId,
    prompt_snapshot: String(body.prompt),
    output_snapshot: outputSnapshot,
    output_json: parsed.valid ? parsed.value : null,
    provider_code: body.provider || null,
    model_code: body.model || body.requestedModel || null,
    requested_level: Number(operation.requested_level ?? body.level ?? 1),
    input_tokens: Number(operation.input_tokens || 0),
    output_tokens: Number(operation.output_tokens || 0),
    cost_usd: Number(operation.cost_usd || 0),
    latency_ms: operation.latency_ms == null ? (body.latencyMs == null ? null : Number(body.latencyMs)) : Number(operation.latency_ms),
    fallback_used: Boolean(operation.fallback_used),
    auto_score:auto?.score ?? null,
    auto_pass:auto?.passed ?? null,
    auto_details:auto ?? null,
    run_status: failed ? "FAILED" : "SUCCESS",
    error_code: errorCode,
    error_message: errorMessage,
    http_status: httpStatus,
    diagnostics: failed ? {
      provider: body.provider || null,
      model: body.model || body.requestedModel || null,
      requestedModel: body.requestedModel || null,
      operationStatus: operation.status || null,
      operationError: operation.error_code || null,
      latencyMs: operation.latency_ms ?? body.latencyMs ?? null,
      httpStatus,
    } : null,
  }];
  const result = await rest("nexus_ai_benchmark_runs", { method: "POST", body: payload, prefer: "return=representation" }, ctx.token);
  if (!result.ok) return json("Falha ao registrar benchmark.", result.status, { details: result.data });
  return NextResponse.json({ ok: true, run: result.data?.[0], auto, failed }, { status: 201 });
}

export async function PATCH(request) {
  const ctx = await requireRoot(request);
  if (!ctx) return json("Acesso ROOT necessário.", 403);
  if (!SERVICE) return json("SUPABASE_SERVICE_ROLE_KEY é necessária para avaliar benchmark.", 503);
  let body; try { body = await request.json(); } catch { return json("JSON inválido.", 400); }
  if (!body?.runId || !body?.operationId) return json("runId e operationId são obrigatórios.", 400);

  const accuracy = clamp(body.accuracy);
  const adherence = clamp(body.adherence);
  const quality = clamp(body.quality);
  const structure = clamp(body.structureScore);
  const stability = clamp(body.stability);
  const finalScore = (accuracy * 0.40) + (adherence * 0.27) + (quality * 0.20) + (structure * 0.07) + (stability * 0.06);

  const op = await rest(`nexus_ai_operations?select=id,model_id&id=eq.${encodeURIComponent(body.operationId)}&limit=1`, {}, ctx.token);
  const operation = op.data?.[0];
  if (!operation) return json("Operação não encontrada.", 404);

  const existing = await rest(`nexus_ai_quality_scores?select=id&operation_id=eq.${encodeURIComponent(body.operationId)}&limit=1`, {}, ctx.token);
  const scorePayload = {
    operation_id: body.operationId,
    model_id: operation.model_id || null,
    accuracy, adherence, quality, structure_score: structure, stability,
    final_score: Number(finalScore.toFixed(2)), evaluator: `ROOT:${ctx.userId}`,
  };
  let scoreResult;
  if (existing.data?.[0]?.id) {
    scoreResult = await rest(`nexus_ai_quality_scores?id=eq.${existing.data[0].id}`, { method: "PATCH", body: scorePayload, prefer: "return=representation" }, ctx.token);
  } else {
    scoreResult = await rest("nexus_ai_quality_scores", { method: "POST", body: [scorePayload], prefer: "return=representation" }, ctx.token);
  }
  if (!scoreResult.ok) return json("Falha ao salvar avaliação.", scoreResult.status, { details: scoreResult.data });

  await rest(`nexus_ai_benchmark_runs?id=eq.${encodeURIComponent(body.runId)}`, {
    method: "PATCH", body: { evaluator_notes: body.notes || null, evaluated_at: new Date().toISOString() }, prefer: "return=minimal",
  }, ctx.token);
  return NextResponse.json({ ok: true, score: scoreResult.data?.[0] || scorePayload });
}
