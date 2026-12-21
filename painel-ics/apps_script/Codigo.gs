// =====================================================================================
// Painel de Incidentes Críticos (ICs) — app da web para o Google Sites
// A lista de ICs, a severidade, as datas, a origem, o título e a abrangência vêm da Daily de cada mês › IC + SEV 3
// (a mesma fonte do Daily NCC). Impacto, Ofensor e Solução vêm da RegistroINC (Incidentes_Atual_V2), pelo número do INC.
// Classifica cada IC (Classificar.gs) e monta a página (Index.html).
// O resultado fica no cache por CONFIG_ICS.CACHE_MIN minutos; depois disso a próxima visita lê a planilha de novo.
// =====================================================================================
var CONFIG_ICS = {
  // Mês novo: acrescente a linha com o ID da planilha Daily do mês (a mesma do FONTES_POR_MES do Daily NCC).
  DAILY_POR_MES: {
    "2026-11": "1i-opX8-qhJsRJDkW2J5fuy4DbHNDvzIBHtwdQ9Ruf9Y",   // 11_26.Novembro - Daily Operacional
    "2026-12": "14CicSbsa__P-2gWUvAdYZYUWYgkz8JN1ASN76e_0xlo"    // Dezembro - Daily Operacional
  },
  // Histórico (pedido de 21/12/2026): antes da primeira Daily acima, a lista vem do Registro de Incidentes legado
  // (Incidentes_Legado_Ate_Outubro2026 › RegistroINC), que já traz impacto, ofensor e solução na própria linha.
  LEGADO: { ID: "1PlCM6BTdHFso7ZgA48uk60M0_YwA-SIfltHP-N4RIN4", ABA: "RegistroINC", DE: "2026-01", ATE: "2026-10" },
  ABA_DAILY: "IC + SEV 3",
  ID_BASE: "1RG03SzEB58sBnuW-ZX_nxcUyAUoQc14oidNXHJ0B-Vs",   // Incidentes_Atual_V2 (textos: Impacto, Ofensor, Solução)
  ABA: "RegistroINC",
  CACHE_MIN: 60,
  FUSO: "America/Sao_Paulo",
  TITULO: "Painel de Incidentes Críticos (ICs)"
};

function doGet(e) {
  var forcar = !!(e && e.parameter && e.parameter.atualizar === "1");
  var pacote = obterPacoteIcs_(forcar);
  var t = HtmlService.createTemplateFromFile("Index");
  t.dados = pacote.dados;
  t.meta = pacote.meta;
  // ?formato=html: devolve o HTML como texto, para o Daily NCC mostrar dentro da página (srcdoc). O iframe
  // direto no /exec é bloqueado no Firefox (o login do Google não abre dentro de outro site).
  if (e && e.parameter && e.parameter.formato === "html") {
    return ContentService.createTextOutput(t.evaluate().getContent()).setMimeType(ContentService.MimeType.TEXT);
  }
  return t.evaluate()
    .setTitle(CONFIG_ICS.TITULO)
    .addMetaTag("viewport", "width=device-width, initial-scale=1")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);   // permite incorporar no Google Sites
}

// Rode pelo editor para recalcular na hora (ex.: depois de corrigir um registro na planilha).
function atualizarPainel() {
  var p = obterPacoteIcs_(true);
  Logger.log("Painel atualizado: " + JSON.parse(p.meta).total + " ICs");
}

// ------------------------------------------------------------------------------- leitura
function lerBaseIcs_() {
  var aba = SpreadsheetApp.openById(CONFIG_ICS.ID_BASE).getSheetByName(CONFIG_ICS.ABA);
  if (!aba) throw new Error("Aba '" + CONFIG_ICS.ABA + "' não encontrada na planilha base.");
  var valores = aba.getDataRange().getDisplayValues();
  var cab = valores[0].map(function (c) { return String(c).trim(); });
  var idx = {}, faltam = [];
  COLUNAS_ICS.forEach(function (c) { var i = cab.indexOf(c); if (i < 0) faltam.push(c); idx[c] = i; });
  if (faltam.length) throw new Error("Colunas ausentes na base: " + faltam.join(", "));
  return valores.slice(1).map(function (v) {
    var r = {};
    COLUNAS_ICS.forEach(function (c) { r[c] = String(v[idx[c]] || "").trim(); });
    return r;
  }).filter(function (r) { return r["Chamado"] || r["Severidade"]; });
}

// Daily › IC + SEV 3 → mesmas chaves da RegistroINC
var COLUNAS_DAILY_ICS = {
  "Chamado": "Incidente Critico", "Severidade": "Severidade", "Título do Incidente": "Título", "Abrangência": "Abrangência",
  "Origem": "Origem", "Definição do INC": "Definição do INC", "Hora de Encerramento": "Fim do Impacto"
};
function lerDailyIcs_() {
  var porInc = {}, ordem = [];
  Object.keys(CONFIG_ICS.DAILY_POR_MES).sort().forEach(function (mes) {
    var aba = SpreadsheetApp.openById(CONFIG_ICS.DAILY_POR_MES[mes]).getSheetByName(CONFIG_ICS.ABA_DAILY);
    if (!aba) throw new Error("Aba '" + CONFIG_ICS.ABA_DAILY + "' não encontrada na Daily de " + mes + ".");
    var valores = aba.getDataRange().getDisplayValues();
    var cab = valores[0].map(function (c) { return String(c).trim(); }), idx = {}, faltam = [];
    Object.keys(COLUNAS_DAILY_ICS).forEach(function (k) {
      var i = cab.indexOf(COLUNAS_DAILY_ICS[k]); if (i < 0) faltam.push(COLUNAS_DAILY_ICS[k]); idx[k] = i;
    });
    if (faltam.length) throw new Error("Colunas ausentes na Daily de " + mes + " › " + CONFIG_ICS.ABA_DAILY + ": " + faltam.join(", "));
    valores.slice(1).forEach(function (v) {
      var r = {};
      Object.keys(idx).forEach(function (k) { r[k] = String(v[idx[k]] || "").trim(); });
      var inc = r["Chamado"].toUpperCase();
      if (!inc) return;
      if (!porInc[inc]) ordem.push(inc);
      porInc[inc] = r;   // o mesmo INC em dois meses: vale o arquivo mais novo
    });
  });
  return ordem.map(function (k) { return porInc[k]; });
}

// Registro de Incidentes legado → mesmas chaves da Daily + Impacto, Ofensor e Solução. Só SEV 0, 1 e 3 abertos de DE a ATE.
// A coluna A (Severidade) não tem cabeçalho nesse arquivo; as demais são procuradas pelo nome.
function lerLegadoIcs_(jaNaDaily) {
  var L = CONFIG_ICS.LEGADO, aba = SpreadsheetApp.openById(L.ID).getSheetByName(L.ABA);
  if (!aba) throw new Error("Aba '" + L.ABA + "' não encontrada no registro legado.");
  var valores = aba.getDataRange().getDisplayValues();
  var cab = valores[0].map(function (c) { return String(c).trim(); }), idx = { "Severidade": 0 }, faltam = [];
  ["Chamado", "Título do Incidente", "Abrangência", "Origem", "Impacto", "Definição do INC", "Hora de Encerramento", "Ofensor", "Solução Aplicada"].forEach(function (c) {
    var i = cab.indexOf(c); if (i < 0) faltam.push(c); idx[c] = i;
  });
  if (faltam.length) throw new Error("Colunas ausentes no registro legado: " + faltam.join(", "));
  var saida = [], vistos = {};
  valores.slice(1).forEach(function (v) {
    var r = {};
    Object.keys(idx).forEach(function (k) { r[k] = String(v[idx[k]] || "").trim(); });
    var sev = r["Severidade"].toUpperCase().replace(/\s+/g, " ");
    if (sev !== "SEV 0" && sev !== "SEV 1" && sev !== "SEV 3") return;
    r["Severidade"] = sev;
    var d = r["Definição do INC"].match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (!d) return;
    var ym = d[3] + "-" + ("0" + d[2]).slice(-2);
    if (ym < L.DE || ym > L.ATE) return;
    var m = r["Chamado"].toUpperCase().match(/I?NC\s*(\d+)/);   // "INC1 / INC2" fica com o primeiro; "NC1" é INC1 digitado errado
    r["Chamado"] = m ? "INC" + m[1] : r["Chamado"].toUpperCase();
    if (!r["Chamado"] || vistos[r["Chamado"]] || jaNaDaily[r["Chamado"]]) return;
    vistos[r["Chamado"]] = true;
    r._registro = true;
    saida.push(r);
  });
  return saida;
}

function mesclarIcs_(daily, registro) {
  var porInc = {};
  registro.forEach(function (r) { porInc[String(r["Chamado"]).trim().toUpperCase()] = r; });
  return daily.map(function (d) {
    var r = porInc[d["Chamado"].toUpperCase()], x = {};
    Object.keys(d).forEach(function (k) { x[k] = d[k]; });
    ["Impacto", "Ofensor", "Solução Aplicada"].forEach(function (c) { x[c] = r ? r[c] : ""; });
    x._registro = !!r;
    return x;
  });
}

function periodoIcs_(dados) {
  var datas = dados.map(function (d) { return d.abertura; }).filter(String).sort();
  if (!datas.length) return "Sem ICs na base";
  var a = datas[0], b = datas[datas.length - 1];
  var ai = +a.slice(0, 4), am = +a.slice(5, 7), bi = +b.slice(0, 4), bm = +b.slice(5, 7);
  var nome = MESES_ICS[am - 1] + (ai !== bi ? "/" + ai : "") +
    ((ai !== bi || am !== bm) ? " a " + MESES_ICS[bm - 1] + "/" + bi : "/" + bi);
  return nome + " (aberturas de " + a.slice(8, 10) + "/" + a.slice(5, 7) + " a " + b.slice(8, 10) + "/" + b.slice(5, 7) + "/" + b.slice(0, 4) + ")";
}

function montarPacoteIcs_() {
  var daily = lerDailyIcs_(), jaNaDaily = {};
  daily.forEach(function (d) { jaNaDaily[String(d["Chamado"]).toUpperCase()] = true; });
  var dados = enriquecerIcs_(mesclarIcs_(daily, lerBaseIcs_()).concat(lerLegadoIcs_(jaNaDaily)));
  var meta = {
    periodo: periodoIcs_(dados),
    fonte: "Registro de Incidentes legado (jan–out/2026) · Daily › IC + SEV 3 + RegistroINC V2 (nov em diante)",
    gerado_em: Utilities.formatDate(new Date(), CONFIG_ICS.FUSO, "dd/MM/yyyy HH:mm"),
    nota: "atualiza sozinho a cada " + CONFIG_ICS.CACHE_MIN + " min",
    total: dados.length
  };
  return { dados: JSON.stringify(dados).replace(/<\//g, "<\\/"), meta: JSON.stringify(meta) };
}

// ------------------------------------------------------------------------------- cache (em pedaços: limite de 100 KB por chave)
var PEDACO_ICS = 90000;
function obterPacoteIcs_(forcar) {
  var cache = CacheService.getScriptCache();
  if (!forcar) {
    var cab = cache.get("ics_cab");
    if (cab) {
      var c = JSON.parse(cab), chaves = [];
      for (var i = 0; i < c.n; i++) chaves.push("ics_d_" + c.v + "_" + i);
      var partes = cache.getAll(chaves);
      if (Object.keys(partes).length === c.n) {
        return { dados: chaves.map(function (k) { return partes[k]; }).join(""), meta: c.meta };
      }
    }
  }
  var p = montarPacoteIcs_(), v = String(Date.now()), novos = {}, n = 0;
  for (var j = 0; j < p.dados.length; j += PEDACO_ICS) novos["ics_d_" + v + "_" + (n++)] = p.dados.slice(j, j + PEDACO_ICS);
  var seg = CONFIG_ICS.CACHE_MIN * 60;
  try {
    cache.putAll(novos, seg);
    cache.put("ics_cab", JSON.stringify({ v: v, n: n, meta: p.meta }), seg);
  } catch (err) {
    console.warn("Cache do painel não gravado: " + err);
  }
  return p;
}
