// Gera o dashboard da Pelo na Roupa puxando Meta + Reserva INK AO VIVO.
// Tokens via env: META_TOKEN (Graph, conta act_1824752715319613) e INK_TOKEN (loja pelo_na_roupa).
// Lê _template-usebot.html, injeta DADOS e escreve docs/index.html. Rodado pelo GitHub Action todo dia.
const fs = require("fs");
const DIR = __dirname;
const CONTA = "act_1824752715319613";
const INICIO = "2026-11-10";
const META_TOKEN = process.env.META_TOKEN;
const INK_TOKEN = process.env.INK_TOKEN;
const OWNER_STREET = String(process.env.OWNER_STREET || "").toLowerCase();
const OWNER_NUM = String(process.env.OWNER_NUM || "");
const num = (x) => (x == null || x === "" ? 0 : Number(x) || 0);
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const HOJE = hojeSP();

async function graph(caminho, params) {
  const u = new URL(caminho.startsWith("http") ? caminho : "https://graph.facebook.com/v21.0/" + caminho);
  if (params) for (const k in params) u.searchParams.set(k, params[k]);
  if (!caminho.startsWith("http")) u.searchParams.set("access_token", META_TOKEN);
  const r = await fetch(u); const j = await r.json();
  if (j.error) throw new Error("Meta: " + j.error.message);
  return j;
}
async function graphAll(caminho, params) {
  const out = []; let j = await graph(caminho, params); out.push(...(j.data || []));
  while (j.paging && j.paging.next) { j = await graph(j.paging.next); out.push(...(j.data || [])); }
  return out;
}
const UF = { "São Paulo (state)":"SP","Rio de Janeiro (state)":"RJ","Minas Gerais":"MG","Paraná":"PR","Santa Catarina":"SC","Rio Grande do Sul":"RS","Federal District":"DF","Espírito Santo":"ES","Goiás":"GO","Bahia":"BA","Ceará":"CE","Pernambuco":"PE","Pará":"PA","Amazonas":"AM","Maranhão":"MA","Mato Grosso":"MT","Mato Grosso do Sul":"MS","Paraíba":"PB","Piauí":"PI","Rio Grande do Norte":"RN","Alagoas":"AL","Sergipe":"SE","Rondônia":"RO","Tocantins":"TO","Acre":"AC","Amapá":"AP","Roraima":"RR" };
function apelido(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("SALSICHA") && n.includes("VÍDEO")) return "Salsicha vídeos";
  if (n.includes("SALSICHA") && n.includes("VIDEO")) return "Salsicha vídeos";
  if (n.includes("SALSICHA")) return "Salsicha";
  if (n.includes("YORKSHIRE")) return "Yorkshire";
  if (n.includes("SHIH TZU")) return "Shih Tzu";
  if (n.includes("GOLDEN")) return "Golden";
  if (n.includes("TESTE")) return "Teste";
  if (n.includes("RAÇAS") || n.includes("RACAS")) return "Raças";
  if (n.includes("FIM DE ANO")) return "Fim de ano";
  return String(nome || "").replace(/^\[VENDAS\]\s*-?\s*/i, "").replace(/\[|\]/g, "").trim() || "Campanha";
}
async function lerMeta() {
  const rows = await graphAll(CONTA + "/insights", { level: "campaign", time_increment: "1", time_range: JSON.stringify({ since: INICIO, until: HOJE }), fields: "campaign_id,campaign_name,spend,impressions,inline_link_clicks,actions,action_values", limit: "500" });
  const metaByDay = {}, legenda = {}, keyOf = {}; const LETRAS = "ABCDEFGHIJKLMN"; let n = 0;
  for (const r of rows) {
    const g = num(r.spend); if (g <= 0) continue;
    let k = keyOf[r.campaign_id];
    if (!k) { k = LETRAS[n++] || ("Z" + n); keyOf[r.campaign_id] = k; legenda[k] = { id: r.campaign_id, nome: r.campaign_name }; }
    const act = {}; (r.actions || []).forEach((a) => (act[a.action_type] = num(a.value)));
    const av = {}; (r.action_values || []).forEach((a) => (av[a.action_type] = num(a.value)));
    (metaByDay[r.date_start] || (metaByDay[r.date_start] = {}))[k] = { g, imp: num(r.impressions), lc: act.link_click || num(r.inline_link_clicks), lpv: act.omni_landing_page_view || 0, atc: act.omni_add_to_cart || 0, ic: act.omni_initiated_checkout || 0, pur: act.omni_purchase || 0, v: av.omni_purchase || 0 };
  }
  const reg = await graphAll(CONTA + "/insights", { level: "account", breakdowns: "region", time_range: JSON.stringify({ since: INICIO, until: HOJE }), fields: "spend,impressions,inline_link_clicks", limit: "200" });
  const metaPraca = {};
  for (const r of reg) { const uf = UF[r.region]; if (!uf) continue; metaPraca[uf] = { inv: num(r.spend), imp: num(r.impressions), lc: num(r.inline_link_clicks) }; }
  const camps = await graphAll(CONTA + "/campaigns", { fields: "id,effective_status", limit: "200" });
  const status = {}; camps.forEach((c) => (status[c.id] = c.effective_status));
  const gastoK = {}; Object.values(metaByDay).forEach((d) => { for (const k in d) gastoK[k] = (gastoK[k] || 0) + d[k].g; });
  const campanhas = Object.keys(legenda).sort((a, b) => (gastoK[b] || 0) - (gastoK[a] || 0)).map((k) => ({ k, apelido: apelido(legenda[k].nome), status: status[legenda[k].id] || "ACTIVE" }));
  return { metaByDay, metaPraca, campanhas };
}
async function lerInk() {
  const out = []; let page = 1;
  for (;;) {
    const u = new URL("https://api.reserva.ink/v1/stores/orders");
    u.searchParams.set("begin_date", INICIO); u.searchParams.set("end_date", HOJE);
    u.searchParams.set("page", String(page)); u.searchParams.set("per_page", "100");
    const r = await fetch(u, { headers: { Authorization: "Bearer " + INK_TOKEN } });
    const j = await r.json();
    const arr = Array.isArray(j) ? j : (j.data || j.orders || j.registros || []);
    out.push(...arr);
    if (arr.length < 100 || page >= 30) break;
    page++;
  }
  return out;
}
function limpo(p) {
  if (p.payment_status !== "Pago") return false;
  if (p.is_exchange === true) return false;
  const s = p.shipping_address || {};
  if (OWNER_STREET && String(s.street || "").toLowerCase().includes(OWNER_STREET) && String(s.number) === OWNER_NUM) return false;
  return true;
}
// Otimizações reais (JV + Maria); tudo "mídia" e camp "*" (a timeline mostra sempre).
const otms = [
  { d: "2026-11-17", tipo: "m", camp: "*", quem: "RISE", txt: "Catálogos de estampas aprovados pelo cliente." },
  { d: "2026-11-18", tipo: "m", camp: "*", quem: "RISE", txt: "Colocamos no ar as 3 primeiras campanhas de vendas (Salsicha, Raças e Fim de ano), cada uma com R$ 30 por dia." },
  { d: "2026-11-22", tipo: "m", camp: "*", quem: "RISE", txt: "Subimos a verba da Salsicha de R$ 30 para R$ 90 por dia, por ser a única que vendeu." },
  { d: "2026-11-22", tipo: "m", camp: "*", quem: "RISE", txt: "Pausamos as campanhas de Raças e de Fim de ano para concentrar a verba no que vendia." },
  { d: "2026-11-23", tipo: "m", camp: "*", quem: "RISE", txt: "Atualizamos as estampas da Salsicha: 22 entraram e 19 saíram, passando de 48 para 51." },
  { d: "2026-11-23", tipo: "o", camp: "*", quem: "RISE", txt: "A camiseta subiu de R$ 119 para R$ 129 na vitrine." },
  { d: "2026-11-23", tipo: "m", camp: "*", quem: "RISE", txt: "Lançamos as campanhas de Golden, Yorkshire e Shih Tzu, cada uma com R$ 50 por dia." },
  { d: "2026-11-26", tipo: "m", camp: "*", quem: "RISE", txt: "Enxugamos cada raça só com as estampas campeãs (Salsicha 34, Golden/Yorkshire/Shih Tzu 24)." },
  { d: "2026-11-26", tipo: "m", camp: "*", quem: "RISE", txt: "Criamos uma campanha de teste com 25 estampas novas e uma só com vídeos da Salsicha, R$ 30 por dia cada." },
  { d: "2026-11-26", tipo: "m", camp: "*", quem: "RISE", txt: "Pausamos a campanha de Golden." },
  { d: "2026-11-29", tipo: "m", camp: "*", quem: "RISE", txt: "Reduzimos a verba da Salsicha de R$ 90 para R$ 70 por dia." },
  { d: "2026-11-30", tipo: "m", camp: "*", quem: "RISE", txt: "Pausamos as campanhas de teste e de vídeos da Salsicha." },
  { d: "2026-12-02", tipo: "o", camp: "*", quem: "RISE", txt: "A oferta mudou: a camiseta passou de R$ 89 para R$ 109; comprando 2 ou mais, sai por R$ 99,90 cada, com frete grátis." },
  { d: "2026-12-03", tipo: "m", camp: "*", quem: "RISE", txt: "Novas campanhas de remarketing no ar: uma de Yorkshire e uma de Golden + Salsicha." },
];

(async () => {
  const meta = await lerMeta();
  const pedidos = await lerInk();
  const inkOrders = []; let sujoN = 0, sujoV = 0;
  for (const p of pedidos) {
    const valor = Math.round((num(p.total_value) - num(p.shipping_value)) * 100) / 100;
    if (!limpo(p)) { sujoN++; sujoV += num(p.total_value) || valor; continue; }
    const estampas = (p.items || []).map((it) => { const pv = it.product_v2 || {}; return { nome: pv.name || "Estampa", q: num(it.quantity) || 1, v: num(it.total_value), img: pv.main_image_url || it.mockup_image_url || it.art_image_url || "", url: pv.store_product_url || "" }; });
    inkOrders.push({ d: String(p.created_at).slice(0, 10), uf: (p.shipping_address && p.shipping_address.state) || "?", valor, pago: num(p.total_value) || valor, frete: num(p.shipping_value), kick: num(p.kickback_value), estampas });
  }
  inkOrders.sort((a, b) => (a.d < b.d ? -1 : 1));
  const diasMeta = Object.keys(meta.metaByDay).sort();
  const INI = diasMeta[0] || INICIO;
  const DADOS = { hoje: HOJE, ini: INI, inkOrders, metaByDay: meta.metaByDay, metaPraca: meta.metaPraca, campanhas: meta.campanhas, otms, cro: [], sujo: { n: sujoN, v: Math.round(sujoV) } };

  let html = fs.readFileSync(DIR + "/_template-usebot.html", "utf8");
  html = html.replace(/const DADOS=[\s\S]*?;<\/script>/, "const DADOS=" + JSON.stringify(DADOS) + ";</script>");
  html = html.replace(/<title>[\s\S]*?<\/title>/, "<title>Pelo na Roupa · Painel</title>");
  html = html.replace("Use Botecando, seu painel", "Pelo na Roupa, seu painel");
  html = html.replace("A venda real já está sem os pedidos de teste e de amigo.", "A venda real já está sem os pedidos não pagos e as trocas.");
  html = html.replace("j&aacute; sem pedidos de teste e de amigo", "j&aacute; sem os pedidos n&atilde;o pagos e as trocas");
  html = html.replace("camp==='todas'?['A','B','C']:[camp]", "camp==='todas'?D.campanhas.map(function(c){return c.k}):[camp]");
  html = html.replace("st.camp==='todas'?['A','B','C']:[st.camp]", "st.camp==='todas'?D.campanhas.map(function(c){return c.k}):[st.camp]");
  fs.mkdirSync(DIR + "/docs", { recursive: true });
  fs.writeFileSync(DIR + "/docs/index.html", html);

  const totV = inkOrders.reduce((s, o) => s + o.valor, 0), totK = inkOrders.reduce((s, o) => s + o.kick, 0);
  let gasto = 0; Object.values(meta.metaByDay).forEach((d) => Object.values(d).forEach((c) => (gasto += c.g)));
  console.log("AO VIVO | período:", INI, "a", HOJE, "| pedidos reais:", inkOrders.length, "| venda: R$", totV.toFixed(2), "| margem: R$", totK.toFixed(2), "| excluídos:", sujoN);
  console.log("gasto Meta: R$", gasto.toFixed(2), "| ROAS real:", (totV / gasto || 0).toFixed(2), "| campanhas:", meta.campanhas.map((c) => c.k + "=" + c.apelido + "(" + c.status + ")").join(", "));
})().catch((e) => { console.error("FALHOU:", e.message); process.exit(1); });
