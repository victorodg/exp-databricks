// ===== Baseline NCC - Vol. e SLA (CDES-3926 · 04/12/2026) =====
// Todo mês FECHADO do Daily NCC a partir de BASELINE_PRIMEIRO_MES_ ganha uma linha nas abas Volumetria e SLA da planilha
// "Baseline NCC - Vol. e SLA" (até mai/2026 ela era preenchida à mão). Os números vêm do pacote oficial do mês
// (Matriz › OURO_PACOTES: o mesmo que o painel mostra, já com o Book aplicado); nenhuma planilha de origem é relida.
// A linha nova copia a última linha da aba (formatos e as fórmulas de Incidentes, Solicitações, IE, Total Torre e
// Total Mês) e troca só os valores. Mês que já tem linha não é mexido; regravarBaselineNcc() regrava os meses da rotina.
//
// De → para (pacote do mês):
//   Volumetria  Inc P1–P5 e Resl P1–P5 SN = total de cada prioridade da aba "Incidentes SLA Resolução" (linha Total Mês)
//               Sol P1–P4 TD = 0 · Sol SN = Requisições · 80x20 (N1)/(N2) = 80x20 com expurgos · Atv. Mud. = Changes
//               80x20 SN = 80x20 (N1), como nas linhas à mão · SEV3 = SEV 3 · GA = Gestão de Alertas (Qtd. Alertas do
//               Daily, decisão de 04/12/2026) · GA IE = "Impacto Evitado" do Book Executivo NCC (aba NCC_GA, col. D; sem o
//               mês no Book: "Não Mapeado"; IE é fórmula =GA IE) · ICs = Incidentes Críticos
//   SLA         Inc/Req P1–P3 TD = "Descontinuado" · Req P4 = % no prazo das Requisições · Changes = (total − falhas) ÷ total
//               (= SLA da aba NCC_Changes do Book) · ICs e SEV 3 = % no SLA dos Incidentes Críticos · Resp e Resl P1–P5 =
//               % de cada prioridade (o do Book quando o mês está lá; sem a resposta no mês: "Não Mapeado") ·
//               80x20 INCS = N1 ÷ (N1 + N2). Prioridade sem caso = "-%".
//
// Gatilho diário (instalarGatilhoBaseline, ~7h): a linha entra no dia em que o mês vira FECHADO na CFG_FONTES, antes do
// Book do 5º dia útil. conferirBaselineNcc() compara jan–mai/2026 (feitos à mão) com o que a rotina gravaria, sem gravar.
var ID_BASELINE_NCC_ = "11srikkNlgOIskwc0X1zrgS0tuBqDDaDYE9oHci-oThs";
var BASELINE_PRIMEIRO_MES_ = "2026-06";
var BASELINE_HORA_GATILHO_ = 7;
var BASELINE_NAO_MAPEADO_ = "Não Mapeado";
var BASELINE_DESCONTINUADO_ = "Descontinuado";
var BASELINE_SEM_CASO_ = "-%";

function atualizarBaselineNcc() { return _atualizarBaseline_(false); }
function regravarBaselineNcc() { return _atualizarBaseline_(true); }

function instalarGatilhoBaseline() {
  ScriptApp.getProjectTriggers().forEach(function (g) {
    if (g.getHandlerFunction() === "atualizarBaselineNcc") ScriptApp.deleteTrigger(g);
  });
  ScriptApp.newTrigger("atualizarBaselineNcc").timeBased().atHour(BASELINE_HORA_GATILHO_).everyDays(1).create();
  Logger.log("[Baseline] gatilho diário criado (por volta das " + BASELINE_HORA_GATILHO_ + "h). Rodando agora...");
  return atualizarBaselineNcc();
}

function _atualizarBaseline_(forcar) {
  var ss = SpreadsheetApp.openById(ID_BASELINE_NCC_);
  var vol = ss.getSheetByName("Volumetria"), sla = ss.getSheetByName("SLA");
  if (!vol || !sla) throw new Error("A Baseline NCC não tem as abas Volumetria e SLA.");
  var meses = _mesesFechadosBaseline_(BASELINE_PRIMEIRO_MES_, null), pacotes = _pacotesBaseline_(meses);
  var gravados = [], jaEstavam = [], semPacote = [];
  meses.forEach(function (mes) {
    if (!pacotes[mes]) { semPacote.push(rotuloMes_(mes)); return; }
    var linhas = _linhasBaseline_(pacotes[mes]);
    var a = _gravarLinhaBaseline_(vol, mes, linhas.volumetria, forcar);
    var b = _gravarLinhaBaseline_(sla, mes, linhas.sla, forcar);
    (a || b ? gravados : jaEstavam).push(rotuloMes_(mes));
  });
  var r = { gravados: gravados, jaEstavam: jaEstavam, semPacote: semPacote };
  Logger.log("[Baseline] " + JSON.stringify(r));
  return r;
}

// Meses do Daily NCC com situação FECHADO na CFG_FONTES, de "desde" a "ate" (inclusive)
function _mesesFechadosBaseline_(desde, ate) {
  return mesesDisponiveis().filter(function (m) {
    return m >= desde && (!ate || m <= ate) && situacaoMes_(m) === "FECHADO";
  });
}

function _pacotesBaseline_(meses) {
  var ss = abrirMatriz_();
  if (!ss) throw new Error("Matriz do Daily NCC não configurada (propriedade ID_MATRIZ_DAILY).");
  var todos = _lerPacotesMatriz_(ss), saida = {};
  meses.forEach(function (mes) {
    var p = todos[mes] && todos[mes].b64 ? _descomprimirPacote_(todos[mes].b64) : null;
    if (p && p.dados) saida[mes] = p;
  });
  return saida;
}

// { volumetria: [29 valores, A..AC], sla: [23 valores, A..W] }. null = célula com fórmula na linha copiada (mantém).
function _linhasBaseline_(pacote) {
  var d = pacote.dados || {}, p = String(pacote.mes).split("-");
  // Dia 15 ao meio-dia: a coluna A mostra só mês-ano, e dia 1 à meia-noite caía no mês anterior no fuso da planilha
  // (1ª gravação, 04/12/2026: jun saiu como "mai.-26")
  var data = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, 15, 12);
  var num = function (v) { var n = Number(String(v === undefined || v === null ? "" : v).replace(",", ".")); return isFinite(n) ? n : 0; };
  var pct = function (dentro, total) { total = num(total); return total > 0 ? Math.round(num(dentro) / total * 10000) / 10000 : BASELINE_SEM_CASO_; };

  var slaRes = d.obterDadosSlaResolucaoResposta || {}, porP = {}, porPResp = {};
  (slaRes.resolucao || []).forEach(function (x) { porP[x.prioridade] = x; });
  (slaRes.resposta || []).forEach(function (x) { porPResp[x.prioridade] = x; });
  var prioridades = ["P1", "P2", "P3", "P4", "P5"];
  // % de uma prioridade: o "percentual" (0–100) que o painel mostra — com o Book aplicado é o número oficial e as contagens
  // podem ser só marcadores (total 1) — e sem ele dentro ÷ total. Sem ocorrência no mês = "-%".
  var pctP = function (x) {
    if (!x || x.semOcorrencias === true) return BASELINE_SEM_CASO_;
    if (x.percentual !== undefined && x.percentual !== null && String(x.percentual) !== "" && isFinite(Number(x.percentual)))
      return Math.round(Number(x.percentual) * 100) / 10000;
    return pct(x.dentro, x.total);
  };
  var incP = prioridades.map(function (k) { return num((porP[k] || {}).total); });
  var reslP = prioridades.map(function (k) { return pctP(porP[k]); });
  var respP = prioridades.map(function (k) {
    return slaRes.respostaDisponivel && porPResp[k] ? pctP(porPResp[k]) : BASELINE_NAO_MAPEADO_;
  });

  var req = d.obterDadosRequisicoes || {}, chg = d.obterDadosChange || {}, o8020 = d.obterDados8020 || {};
  var ic = d.obterDadosGraficoDiario || {}, sev3 = d.obterDadosSEV3 || {}, alertas = d.obterDadosAlertas || {};
  var n1 = num(o8020.n1), n2 = num(o8020.n2), totalChg = num(chg.total);
  var soma = function (a) { return a.reduce(function (s, v) { return s + v; }, 0); };
  var impactoEvitado = _impactoEvitadoBook_(pacote.mes);

  var volumetria = [data].concat(incP, [soma(incP)], [0, 0, 0, 0], [num(req.total), num(req.total)],
    [n1, n2, totalChg], incP, [n1],
    [num((sev3.kpis || {}).total), impactoEvitado, num(alertas.total), impactoEvitado, num((ic.totais || {}).total)],
    [null, null]);
  var sla = [data, BASELINE_DESCONTINUADO_, BASELINE_DESCONTINUADO_, BASELINE_DESCONTINUADO_, BASELINE_DESCONTINUADO_,
    BASELINE_DESCONTINUADO_, BASELINE_DESCONTINUADO_, BASELINE_DESCONTINUADO_,
    pct(req.dentro, req.total), pct(totalChg - num(chg.f), totalChg),
    pct((ic.sla || {}).dentroSla, (ic.sla || {}).totalSla), pct((ic.slaSev3 || {}).dentroSla, (ic.slaSev3 || {}).totalSla)]
    .concat(respP, reslP, [pct(n1, n1 + n2)]);
  return { volumetria: volumetria, sla: sla };
}

// "Impacto Evitado" da Gestão de Alertas no Book Executivo NCC (aba NCC_GA, col. D) ou "Não Mapeado"
function _impactoEvitadoBook_(mes) {
  try {
    var l = _lerBookNcc_().linha("NCC_GA", mes), v = l ? _numBook_(l[3]) : null;
    return v === null ? BASELINE_NAO_MAPEADO_ : v;
  } catch (e) { return BASELINE_NAO_MAPEADO_; }
}

// Linha da coluna A com a data do mês (1-based) ou -1
function _linhaDoMesBaseline_(aba, mes) {
  var ult = aba.getLastRow();
  if (ult < 2) return -1;
  var tz = aba.getParent().getSpreadsheetTimeZone(), col = aba.getRange(2, 1, ult - 1, 1).getValues();
  for (var i = col.length - 1; i >= 0; i--) {
    var v = col[i][0];
    if (v instanceof Date && !isNaN(v.getTime()) && Utilities.formatDate(v, tz, "yyyy-MM") === mes) return i + 2;
  }
  return -1;
}

// Grava a linha do mês. Sem linha: copia a última (formato + fórmulas) para a de baixo e troca os valores. Com linha:
// só regrava se forcar. Célula que tem fórmula na linha de origem fica com a fórmula (o valor calculado aqui é ignorado).
// true = gravou.
function _gravarLinhaBaseline_(aba, mes, valores, forcar) {
  var alvo = _linhaDoMesBaseline_(aba, mes);
  if (alvo !== -1 && !forcar) return false;
  var nCol = valores.length;
  if (alvo === -1) {
    var ult = aba.getLastRow();
    alvo = ult + 1;
    if (aba.getMaxRows() < alvo) aba.insertRowsAfter(aba.getMaxRows(), 1);
    aba.getRange(ult, 1, 1, nCol).copyTo(aba.getRange(alvo, 1, 1, nCol)); // formatos e fórmulas (ajustadas para a linha nova)
  }
  var faixa = aba.getRange(alvo, 1, 1, nCol), formulas = faixa.getFormulas()[0];
  var saida = valores.map(function (v, j) { return formulas[j] ? formulas[j] : (v === null ? "" : v); });
  faixa.setValues([saida]);
  return true;
}

// Conferência (não grava nada): o que a rotina gravaria para jan–mai/2026 x o que foi preenchido à mão na Baseline.
// Lista só as colunas com diferença. Uso: rodar no editor e ler o registro de execução.
function conferirBaselineNcc() {
  var ss = SpreadsheetApp.openById(ID_BASELINE_NCC_), tz = ss.getSpreadsheetTimeZone();
  var meses = _mesesFechadosBaseline_("2026-01", "2026-05"), pacotes = _pacotesBaseline_(meses), relatorio = [];
  ["Volumetria", "SLA"].forEach(function (nomeAba) {
    var aba = ss.getSheetByName(nomeAba), cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0];
    meses.forEach(function (mes) {
      if (!pacotes[mes]) { relatorio.push(nomeAba + " " + mes + ": sem pacote"); return; }
      var linha = _linhaDoMesBaseline_(aba, mes);
      if (linha === -1) { relatorio.push(nomeAba + " " + mes + ": sem linha na Baseline"); return; }
      var calc = _linhasBaseline_(pacotes[mes])[nomeAba === "SLA" ? "sla" : "volumetria"];
      var atual = aba.getRange(linha, 1, 1, calc.length).getValues()[0];
      var difs = [];
      for (var j = 1; j < calc.length; j++) {
        if (calc[j] === null) continue;
        var a = atual[j], c = calc[j];
        var igual = (typeof a === "number" && typeof c === "number") ? Math.abs(a - c) < (nomeAba === "SLA" ? 0.00015 : 0.5) : String(a).trim() === String(c).trim();
        if (!igual) difs.push(cab[j].trim() + " " + (typeof a === "number" && nomeAba === "SLA" ? (a * 100).toFixed(2) + "%" : a) + " → " +
                              (typeof c === "number" && nomeAba === "SLA" ? (c * 100).toFixed(2) + "%" : c));
      }
      relatorio.push(nomeAba + " " + mes + ": " + (difs.length ? difs.join(" · ") : "igual"));
    });
  });
  Logger.log("[Baseline] conferência jan–mai/2026 (Baseline à mão → rotina)\n" + relatorio.join("\n"));
  return relatorio;
}
