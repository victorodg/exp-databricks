// ============================================================
// MAPA.JS — Diagnóstico completo da planilha RegistroINC
// Execute a função mapa() no editor do Apps Script e veja os
// logs em Exibir > Registros de execução (Ctrl+Enter)
// ============================================================

var _MAPA_ID_PLANILHA  = "1PlCM6BTdHFso7ZgA48uk60M0_YwA-SIfltHP-N4RIN4";
var _MAPA_ABA          = "RegistroINC";
var _MAPA_LINHA_INICIO = 1689;   // linha onde os dados reais começam (1-based)
var _MAPA_MES_FILTRO   = 10;     // outubro
var _MAPA_ANO_FILTRO   = 2026;

// Colunas de interesse (índice 0-based)
var _MAPA_COLS = {
  A_SEVERIDADE  : 0,
  E_ORIGEM      : 4,
  H_ABERTURA    : 7,
  J_DIA         : 9,
  R_RETROATIVO  : 17,
  AQ_OFENSOR    : 42,
  AV_DEF_IMPACTO: 47,
  AZ_COMUNICADO : 51,
  BA_ENCERRAMENTO: 52
};

// ============================================================
function mapa() {
  var ss  = SpreadsheetApp.openById(_MAPA_ID_PLANILHA);
  var aba = ss.getSheetByName(_MAPA_ABA);

  if (!aba) {
    Logger.log("❌ ABA NÃO ENCONTRADA: " + _MAPA_ABA);
    Logger.log("   Abas disponíveis: " + ss.getSheets().map(function(s){ return s.getName(); }).join(" | "));
    return;
  }

  var ultimaLinha  = aba.getLastRow();
  var ultimaColuna = aba.getLastColumn();

  Logger.log("=== MAPEAMENTO COMPLETO — RegistroINC ===");
  Logger.log("Planilha ID : " + _MAPA_ID_PLANILHA);
  Logger.log("Aba         : " + _MAPA_ABA);
  Logger.log("Última linha: " + ultimaLinha);
  Logger.log("Última coluna (índice 1): " + ultimaColuna);
  Logger.log("Linha início dados: " + _MAPA_LINHA_INICIO);
  Logger.log("Total de linhas de dados: " + (ultimaLinha - _MAPA_LINHA_INICIO + 1));

  // --- 1. CABEÇALHO ---
  Logger.log("\n--- CABEÇALHOS (linha 1) ---");
  var cabecalhos = aba.getRange(1, 1, 1, ultimaColuna).getValues()[0];
  for (var c = 0; c < cabecalhos.length; c++) {
    var letra = _colLetra(c);
    Logger.log("  Col " + letra + " (índice " + c + "): [" + cabecalhos[c] + "]");
  }

  // --- 2. COLUNAS DE INTERESSE — valores reais das 5 primeiras linhas de dados ---
  Logger.log("\n--- AMOSTRA DAS COLUNAS DE INTERESSE (primeiras 5 linhas a partir de " + _MAPA_LINHA_INICIO + ") ---");
  var nLinhasAmostra = Math.min(5, ultimaLinha - _MAPA_LINHA_INICIO + 1);
  if (nLinhasAmostra <= 0) {
    Logger.log("  ⚠️  Nenhuma linha encontrada a partir de " + _MAPA_LINHA_INICIO);
  } else {
    var amostraCols = Object.values(_MAPA_COLS);
    var maxCol = Math.max.apply(null, amostraCols) + 1;
    var amostraRange = aba.getRange(_MAPA_LINHA_INICIO, 1, nLinhasAmostra, maxCol).getValues();
    for (var r = 0; r < amostraRange.length; r++) {
      var row = amostraRange[r];
      Logger.log("  Linha " + (_MAPA_LINHA_INICIO + r) + ":");
      var nomeCols = Object.keys(_MAPA_COLS);
      for (var n = 0; n < nomeCols.length; n++) {
        var nome = nomeCols[n];
        var idx  = _MAPA_COLS[nome];
        var val  = row[idx];
        var tipo = typeof val;
        if (val instanceof Date) tipo = "Date";
        Logger.log("    " + nome + " (col " + _colLetra(idx) + ", idx " + idx + "): [" + val + "] tipo=" + tipo);
      }
    }
  }

  // --- 3. CONTAGEM TOTAL E POR SEVERIDADE ---
  Logger.log("\n--- CONTAGENS POR SEVERIDADE (todas as linhas a partir de " + _MAPA_LINHA_INICIO + ") ---");
  var totalLinhas = ultimaLinha - _MAPA_LINHA_INICIO + 1;
  if (totalLinhas <= 0) {
    Logger.log("  ⚠️  Nenhum dado para analisar.");
    return;
  }
  var dados = aba.getRange(_MAPA_LINHA_INICIO, 1, totalLinhas, Math.max.apply(null, Object.values(_MAPA_COLS)) + 1).getValues();

  var contSev = {};
  var contOrigem = {};
  var contRetroativo = {};
  var contMesAno = {};
  var linhasNulas = 0;
  var linhasMesFiltro = 0;

  for (var i = 0; i < dados.length; i++) {
    var row2 = dados[i];
    var sev = row2[_MAPA_COLS.A_SEVERIDADE];
    if (!sev || sev.toString().trim() === "") { linhasNulas++; continue; }

    var sevStr = sev.toString().trim().toUpperCase();
    contSev[sevStr] = (contSev[sevStr] || 0) + 1;

    // Origem
    var orig = row2[_MAPA_COLS.E_ORIGEM];
    var origStr = orig ? orig.toString().trim() : "(vazio)";
    contOrigem[origStr] = (contOrigem[origStr] || 0) + 1;

    // Retroativo
    var retro = row2[_MAPA_COLS.R_RETROATIVO];
    var retroStr = retro ? retro.toString().trim().toUpperCase() : "(vazio)";
    contRetroativo[retroStr] = (contRetroativo[retroStr] || 0) + 1;

    // Mês/Ano pela coluna H_ABERTURA
    var abertura = row2[_MAPA_COLS.H_ABERTURA];
    var mesAnoStr = _extrairMesAno(abertura);
    contMesAno[mesAnoStr] = (contMesAno[mesAnoStr] || 0) + 1;
    if (mesAnoStr === _MAPA_MES_FILTRO + "/" + _MAPA_ANO_FILTRO) linhasMesFiltro++;
  }

  Logger.log("  Linhas com SEV vazio/nulo: " + linhasNulas);
  Logger.log("  Distribuição por Severidade:");
  Object.keys(contSev).sort().forEach(function(k){ Logger.log("    [" + k + "]: " + contSev[k]); });

  Logger.log("\n--- DISTRIBUIÇÃO POR ORIGEM (col E) ---");
  Object.keys(contOrigem).sort().forEach(function(k){ Logger.log("    [" + k + "]: " + contOrigem[k]); });

  Logger.log("\n--- DISTRIBUIÇÃO POR RETROATIVO (col R) ---");
  Object.keys(contRetroativo).sort().forEach(function(k){ Logger.log("    [" + k + "]: " + contRetroativo[k]); });

  Logger.log("\n--- DISTRIBUIÇÃO POR MÊS/ANO (col H) ---");
  Object.keys(contMesAno).sort().forEach(function(k){ Logger.log("    [" + k + "]: " + contMesAno[k]); });
  Logger.log("  ➡ Linhas que batem com filtro " + _MAPA_MES_FILTRO + "/" + _MAPA_ANO_FILTRO + ": " + linhasMesFiltro);

  // --- 4. DIAGNÓSTICO DA COLUNA J (DIA) ---
  Logger.log("\n--- DIAGNÓSTICO COL J (DIA) — formatos encontrados ---");
  var formatosDia = {};
  for (var j = 0; j < Math.min(dados.length, 200); j++) {
    var diaVal = dados[j][_MAPA_COLS.J_DIA];
    var diaStr = diaVal === null || diaVal === undefined ? "(null)" : (diaVal instanceof Date ? "Date:" + Utilities.formatDate(diaVal, Session.getScriptTimeZone(), "dd/MM/yyyy") : "string:" + diaVal.toString().trim().substring(0, 20));
    formatosDia[diaStr.substring(0, 30)] = (formatosDia[diaStr.substring(0, 30)] || 0) + 1;
  }
  Object.keys(formatosDia).sort().forEach(function(k){ Logger.log("    [" + k + "]: " + formatosDia[k]); });

  // --- 5. VERIFICAÇÃO SLA (AZ e AV) ---
  Logger.log("\n--- DIAGNÓSTICO SLA (AZ - Comunicado, AV - Def. Impacto) — 5 primeiras com valor ---");
  var slaMostradas = 0;
  for (var s = 0; s < dados.length && slaMostradas < 5; s++) {
    var az = dados[s][_MAPA_COLS.AZ_COMUNICADO];
    var av = dados[s][_MAPA_COLS.AV_DEF_IMPACTO];
    if (!az && !av) continue;
    Logger.log("  Linha " + (_MAPA_LINHA_INICIO + s) + ": AV=" + av + " | AZ=" + az);
    slaMostradas++;
  }

  Logger.log("\n=== FIM DO MAPEAMENTO ===");
}

// ============================================================
// diagnosticarMTTR() — mostra de onde o MTTR é lido e a conta de cada incidente.
// Execute no editor e veja o Registro de execução.
// ============================================================
function diagnosticarMTTR() {
  var cfg = obterConfig();
  var periodo = obterPeriodo();
  var aba = SpreadsheetApp.openById(cfg.ID_PLANILHA_REGISTRO_INC).getSheetByName(cfg.ABA_REGISTRO_INC);
  if (!aba) { Logger.log("❌ Aba não encontrada: " + cfg.ABA_REGISTRO_INC); return; }

  var ultimaColuna = aba.getLastColumn();
  var cab = aba.getRange(1, 1, 1, ultimaColuna).getDisplayValues()[0];

  Logger.log("=== 1. COLUNAS QUE O CÓDIGO USA HOJE ===");
  Logger.log("A  (severidade) : [" + cab[INC_COL_SEVERIDADE] + "]");
  Logger.log("E  (origem)     : [" + cab[INC_COL_ORIGEM] + "]");
  Logger.log("H  (INÍCIO MTTR): [" + cab[INC_COL_ABERTURA] + "]");
  Logger.log("BA (FIM MTTR)   : [" + cab[INC_COL_ENCERRAMENTO] + "]");

  Logger.log("\n=== 2. COLUNAS CANDIDATAS (cabeçalho com hora/data/início/fim/encerramento/impacto/duração...) ===");
  var chaves = ["HORA", "DATA", "INICIO", "FIM", "ENCERR", "RESTAB", "RESOLU", "NORMALIZ", "IMPACTO", "DURA", "MTTR", "TEMPO", "ABERTURA", "FECHA"];
  var candidatas = [];
  for (var c = 0; c < cab.length; c++) {
    var n = _normalizarTextoInc(cab[c]);
    if (chaves.some(function (k) { return n.indexOf(k) !== -1; })) {
      candidatas.push(c);
      Logger.log("  " + _colLetra(c) + " (índice " + c + "): [" + cab[c] + "]");
    }
  }

  var linhaInicio = parseInt(cfg.LINHA_INICIO_INC, 10) || 2;
  var numLinhas = aba.getLastRow() - linhaInicio + 1;
  if (numLinhas <= 0) { Logger.log("Sem linhas a partir da " + linhaInicio); return; }
  var faixa = aba.getRange(linhaInicio, 1, numLinhas, ultimaColuna);
  var valores = faixa.getValues(), exibidos = faixa.getDisplayValues();

  Logger.log("\n=== 3. CONTA DO MTTR POR INCIDENTE (" + periodo.rotulo + ") ===");
  Logger.log("Regra atual: MTTR = BA (Ambiente Normalizado, data+hora real) − H (Definição do INC). 'Retroativo'/vazio em BA → fora da média. Média = soma ÷ qtd com MTTR.");
  var total = 0, comMttr = 0, soma = 0, amostrasCandidatas = 0;
  for (var i = 0; i < valores.length; i++) {
    var dt = _converterDataInc(valores[i][INC_COL_ABERTURA]);
    if (!dt || dt < periodo.inicio || dt >= periodo.fim) continue;
    var sev = _normalizarSeveridadeInc(valores[i][INC_COL_SEVERIDADE]);
    if (!sev) continue;
    total++;
    var tipoBA = valores[i][INC_COL_ENCERRAMENTO] instanceof Date ? "Date(" + valores[i][INC_COL_ENCERRAMENTO].getFullYear() + ")" : typeof valores[i][INC_COL_ENCERRAMENTO];
    var mttr = _calcularMttrMinutos(dt, valores[i][INC_COL_ENCERRAMENTO]);
    if (mttr !== null) { comMttr++; soma += mttr; }
    var fmtMttr = mttr === null ? "NÃO CALCULADO" : Math.floor(mttr / 60) + "h " + Math.round(mttr % 60) + "min";
    Logger.log("L" + (linhaInicio + i) + " | " + sev +
      " | H=[" + _formatarDataHoraInc(valores[i][INC_COL_ABERTURA]) + "]" +
      " | BA real=[" + _formatarDataHoraInc(valores[i][INC_COL_ENCERRAMENTO]) + "] tipo=" + tipoBA +
      " | J=[" + exibidos[i][9] + "] L=[" + exibidos[i][11] + "]" +
      " | MTTR=" + fmtMttr);

    // Para os 5 primeiros incidentes, mostra também o valor de todas as colunas candidatas
    if (amostrasCandidatas < 5) {
      amostrasCandidatas++;
      Logger.log("     candidatas: " + candidatas.map(function (c) { return _colLetra(c) + "=[" + exibidos[i][c] + "]"; }).join(" "));
    }
  }
  Logger.log("\n=== 4. RESUMO ===");
  Logger.log("Incidentes SEV 0/1 no período: " + total);
  Logger.log("Com MTTR calculado: " + comMttr + " | sem (falta hora em H ou BA): " + (total - comMttr));
  var media = comMttr ? soma / comMttr : 0;
  Logger.log("MTTR médio: " + (comMttr ? Math.floor(media / 60) + "h " + Math.round(media % 60) + "min" : "-"));
}

// --- Utilitários internos ---
function _colLetra(indice) {
  var letra = "";
  var n = indice + 1;
  while (n > 0) {
    var resto = (n - 1) % 26;
    letra = String.fromCharCode(65 + resto) + letra;
    n = Math.floor((n - 1) / 26);
  }
  return letra;
}

function _extrairMesAno(valor) {
  if (!valor) return "(vazio)";
  if (valor instanceof Date) return (valor.getMonth() + 1) + "/" + valor.getFullYear();
  var s = valor.toString().trim();
  // formato dd/MM/yyyy
  var m1 = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m1) return parseInt(m1[2]) + "/" + m1[3];
  // formato yyyy-MM-dd
  var m2 = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m2) return parseInt(m2[2]) + "/" + m2[1];
  return s.substring(0, 15);
}
