// ===================================================================================
// PRIORIZAÇÕES — planilha ID_PLANILHA_PRIORIZACOES, aba ABA_PRIORIZACOES ("Registro") — Config.js
// Uma planilha só para todos os meses: o mês do filtro é aplicado pela DATA (col. B).
//   A = Quantidade (linha com A preenchida = 1 priorização)
//   B = Data (filtro do mês)
//   C = Abrangência (país)              → gráfico Priorização por País
//   H = Grupo Resolvedor                → Top 5 Grupo Resolvedor
//   R = Serviço                         → Top 5 Serviços e filtro Aplicação
//   S = Oferta de Serviço               → filtro Serviço afetado (o filtro Localidade usa a col. C)
// Linha 1 = cabeçalho. Só leitura.
// ===================================================================================
var PRIOR_COL_ = { quantidade: 0, data: 1, pais: 2, grupo: 7, servico: 17, oferta: 18 }; // A, B, C, H, R, S (0-based)

// País a partir da Abrangência (col. C). A coluna mistura país com local (ex.: "CD Cajamar", "Brasil - Fábrica"):
// tudo que é local do Brasil (CD, fábrica, cidade/estado brasileiro) vira "Brasil".
//   1º outro país escrito no texto (Argentina, Chile, Colômbia, México, Peru, Equador, Malásia...) → esse país
//   2º mais de um país no mesmo texto → "Mais de um país"
//   3º Brasil, CD, fábrica, hub ou cidade/estado do Brasil → "Brasil"
//   vazio → "(não informado)" · qualquer outro texto → fica como está (aparece em diagnosticarPriorizacoes para ajustar)
var PRIOR_PAISES_ = [
  ["Argentina", /\bARGENTINA\b|\bARG\b/],
  ["Chile", /\bCHILE\b/],
  ["Colômbia", /\bCOLOMBIA\b|\bCOL\b/],
  ["México", /\bMEXICO\b|\bMEX\b/],
  ["Peru", /\bPERU\b/],
  ["Equador", /\bEQUADOR\b|\bECUADOR\b/],
  ["Malásia", /\bMALASIA\b|\bMALAYSIA\b/],
  ["Uruguai", /\bURUGUAI\b|\bURUGUAY\b/],
  ["Bolívia", /\bBOLIVIA\b/],
  ["Paraguai", /\bPARAGUAI\b|\bPARAGUAY\b/],
  ["Estados Unidos", /\bESTADOS UNIDOS\b|\bEUA\b|\bUSA\b/]
];
// PEA Cachoeirinha (RS) = Brasil (pedido do usuário em 09/11/2026)
var PRIOR_BRASIL_ = /\bBRASIL\b|\bBRAZIL\b|\bBR\b|\bCDS?\b|CENTRO DE DISTRIBUICAO|\bFABRICA\b|\bHUB\b|\bPEA\b|CACHOEIRINHA|GRAVATAI|CANOAS|RIO GRANDE DO SUL|CAJAMAR|ITUPEVA|SIMOES FILHO|BENEVIDES|JABOATAO|ALEGRE|SAO PAULO|RIO DE JANEIRO|MINAS GERAIS|BAHIA|PERNAMBUCO|SANTA CATARINA|PARANA|GOIAS|ECOPARQUE|LOUVEIRA|JUNDIAI|SALVADOR|RECIFE|BELEM|MANAUS|CURITIBA/;
function _paisPriorizacao_(texto) {
  var original = String(texto == null ? "" : texto).trim();
  if (!original) return "(não informado)";
  var n = _normalizarTextoInc(original).replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ");
  var achados = PRIOR_PAISES_.filter(function (p) { return p[1].test(n); }).map(function (p) { return p[0]; });
  var temBrasil = PRIOR_BRASIL_.test(n);
  if (achados.length + (temBrasil && /\bBRASIL\b|\bBRAZIL\b/.test(n) ? 1 : 0) > 1) return "Mais de um país";
  if (achados.length === 1) return achados[0];
  if (temBrasil) return "Brasil";
  return original;
}

function obterDadosPriorizacoes() {
  try {
    var cfg = obterConfig(), periodo = obterPeriodo();
    if (!cfg.ID_PLANILHA_PRIORIZACOES) throw new Error("Planilha de Priorizações não configurada (Config.js › ID_PLANILHA_PRIORIZACOES).");
    var planilha = SpreadsheetApp.openById(cfg.ID_PLANILHA_PRIORIZACOES);
    var nomeAba = cfg.ABA_PRIORIZACOES || "Registro";
    var aba = obterAbaFlexivel(planilha, nomeAba);
    if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada na planilha de Priorizações.");

    var ultimaLinha = aba.getLastRow(), colunas = Math.max(PRIOR_COL_.oferta + 1, aba.getLastColumn());
    var vazio = { sucesso: true, total: 0, porPais: [], porServico: [], porGrupo: [], periodoTexto: "", cabecalhos: [], linhas: [], aba: aba.getName(), semData: 0 };
    if (ultimaLinha < 2) return vazio;

    var faixa = aba.getRange(1, 1, ultimaLinha, colunas);
    var valores = faixa.getValues(), exibidos = faixa.getDisplayValues();
    var cab = exibidos[0];

    var porPais = {}, porServico = {}, porGrupo = {}, total = 0, linhas = [], semData = 0, dMin = null, dMax = null, deParaPais = {};
    var contar = function (mapa, texto) {
      var k = String(texto == null ? "" : texto).trim() || "(não informado)";
      mapa[k] = (mapa[k] || 0) + 1;
    };
    for (var i = 1; i < valores.length; i++) {
      var v = valores[i];
      if (String(v[PRIOR_COL_.quantidade]).trim() === "") continue; // linha sem priorização
      var d = _dataPriorizacao_(v[PRIOR_COL_.data], exibidos[i][PRIOR_COL_.data]);
      if (!d) { semData++; continue; }
      if (d < periodo.inicio || d >= periodo.fim) continue;
      total++;
      var pais = _paisPriorizacao_(v[PRIOR_COL_.pais]);
      contar(porPais, pais);
      var orig = String(v[PRIOR_COL_.pais] == null ? "" : v[PRIOR_COL_.pais]).trim() || "(vazio)";
      deParaPais[orig + " → " + pais] = (deParaPais[orig + " → " + pais] || 0) + 1;
      contar(porServico, v[PRIOR_COL_.servico]);
      contar(porGrupo, v[PRIOR_COL_.grupo]);
      if (!dMin || d < dMin) dMin = d;
      if (!dMax || d > dMax) dMax = d;
      var e = exibidos[i];
      linhas.push([e[PRIOR_COL_.quantidade], e[PRIOR_COL_.data], e[PRIOR_COL_.pais], pais, e[PRIOR_COL_.grupo], e[PRIOR_COL_.servico], e[PRIOR_COL_.oferta]]);
    }

    var lista = function (mapa) {
      return Object.keys(mapa).map(function (k) { return { nome: k, valor: mapa[k] }; })
        .sort(function (a, b) { return b.valor - a.valor || a.nome.localeCompare(b.nome); });
    };
    var tz = Session.getScriptTimeZone(), fmt = function (d) { return Utilities.formatDate(d, tz, "dd/MM/yyyy"); };
    return {
      sucesso: true, total: total,
      porPais: lista(porPais), porServico: lista(porServico), porGrupo: lista(porGrupo),
      periodoTexto: dMin ? fmt(dMin) + " a " + fmt(dMax) : "",
      cabecalhos: [cab[PRIOR_COL_.quantidade] || "Quantidade", cab[PRIOR_COL_.data] || "Data", cab[PRIOR_COL_.pais] || "Abrangência", "País",
                   cab[PRIOR_COL_.grupo] || "Grupo Resolvedor", cab[PRIOR_COL_.servico] || "Serviço", cab[PRIOR_COL_.oferta] || "Oferta de Serviço"],
      linhas: linhas.slice(0, LIMITE_LINHAS_MODAL), totalLinhas: linhas.length,
      aba: aba.getName(), semData: semData, deParaPais: deParaPais
    };
  } catch (erro) {
    return { sucesso: false, total: 0, porPais: [], porServico: [], porGrupo: [], cabecalhos: [], linhas: [],
             mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// Data da col. B: Date da planilha ou texto "dd/mm/aaaa" (com ou sem hora); senão null
function _dataPriorizacao_(valor, exibido) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return valor;
  var m = String(exibido || valor || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  var ano = Number(m[3].length === 2 ? "20" + m[3] : m[3]);
  var d = new Date(ano, Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? null : d;
}

// Diagnóstico (só leitura): o que a página Priorizações vai mostrar no mês (ex.: "2026-10")
function diagnosticarPriorizacoes(mes) {
  if (mes) definirMesPainel_(mes);
  var r = obterDadosPriorizacoes();
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  Logger.log("Aba " + r.aba + " · total " + r.total + " · período " + r.periodoTexto + " · linhas sem data válida na col. B: " + r.semData);
  Logger.log("País: " + r.porPais.map(function (x) { return x.nome + " " + x.valor; }).join(" · "));
  Logger.log("Abrangência (col. C) → País (" + Object.keys(r.deParaPais || {}).length + " textos diferentes):\n" +
             Object.keys(r.deParaPais || {}).sort().map(function (k) { return k + " (" + r.deParaPais[k] + ")"; }).join("\n"));
  Logger.log("Top serviços: " + r.porServico.slice(0, 5).map(function (x) { return x.nome + " " + x.valor; }).join(" · "));
  Logger.log("Top grupos: " + r.porGrupo.slice(0, 5).map(function (x) { return x.nome + " " + x.valor; }).join(" · "));
}
