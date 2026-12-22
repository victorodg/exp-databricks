// ===================================================================================
// URLs/IDs das planilhas e período de referência: ver Config.js
// (podem ser sobrescritos em Configurações do projeto > Propriedades do script)
// ===================================================================================

function doGet(e) {
  var tpl = HtmlService.createTemplateFromFile("Index");
  // Filtro de mês: abre no mês atual; as opções são os meses de FONTES_POR_MES + "Todos os dados".
  // Link com ?mes=2026-10 ou ?mes=2026-10,2026-11 (seleção múltipla) abre direto nesse período.
  var mesInicial = e && e.parameter && e.parameter.mes ? mesValido_(String(e.parameter.mes)) : mesPadrao_();
  tpl.mesInicialJson = JSON.stringify(mesInicial);
  tpl.opcoesMesJson = JSON.stringify(opcoesFiltroMes_());
  // Última "foto" calculada pelo gatilho (Cache.js) — o painel abre com ela e atualiza ao vivo em seguida
  tpl.painelCacheJson = obterPainelCacheParaHtml_(mesInicial);
  // Link .../exec?modo=tv abre direto no Modo TV (monitor do NOC)
  tpl.modoTv = !!(e && e.parameter && e.parameter.modo === "tv");
  return tpl.evaluate()
    .setTitle("Daily NCC")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function include(nomeArquivo) {
  return HtmlService.createHtmlOutputFromFile(nomeArquivo).getContent();
}

// Planilha Daily do mês do filtro (Config.js → FONTES_POR_MES › URL_PLANILHA_DAILY)
function obterPlanilhaAlvo() {
  return abrirFonte_("URL_PLANILHA_DAILY");
}

function obterAbaFlexivel(planilha, nomeProcurado) {
  var aba = planilha.getSheetByName(nomeProcurado);
  if (aba) return aba;

  // 1º: nome igual ignorando maiúsculas/espaços (ex.: "BASE 80X20" acha "BASE 80x20").
  // 2º: só se não houver nome igual, a primeira aba que CONTÉM o nome. Antes as duas regras eram testadas
  // juntas, aba por aba: "BASE 80X20" podia pegar "BASE 80x20 SEM MASSIVAS" se ela viesse antes na planilha.
  var abas = planilha.getSheets();
  var nomeNormalizado = nomeProcurado.replace(/\s+/g, "").toUpperCase();
  var normalizar = function (a) { return a.getName().replace(/\s+/g, "").toUpperCase(); };
  for (var i = 0; i < abas.length; i++) {
    if (normalizar(abas[i]) === nomeNormalizado) return abas[i];
  }
  for (var j = 0; j < abas.length; j++) {
    if (normalizar(abas[j]).indexOf(nomeNormalizado) !== -1) return abas[j];
  }
  return null;
}

function formatarDataSimples(dataObj) {
  if (!dataObj) return "-";
  if (dataObj instanceof Date) {
    var dia = dataObj.getDate().toString().padStart(2, "0");
    var mes = (dataObj.getMonth() + 1).toString().padStart(2, "0");
    var ano = dataObj.getFullYear();
    var h = dataObj.getHours().toString().padStart(2, "0");
    var m = dataObj.getMinutes().toString().padStart(2, "0");
    return dia + "/" + mes + "/" + ano + " " + h + ":" + m;
  }
  return dataObj.toString();
}

// ===================================================================================
// INCIDENTES CRÍTICOS — Fonte de dados: RegistroINC
// Planilha/aba/linha inicial: Config.js (ID_PLANILHA_REGISTRO_INC, ABA_REGISTRO_INC, LINHA_INICIO_INC)
// Período     : somente o mês de referência (Config.js → obterPeriodo), pela Col H
// ===================================================================================

// Índices de coluna (0-based, A=0)
var INC_COL_SEVERIDADE    = 0;   // A  — Severidade
var INC_COL_ORIGEM        = 4;   // E  — Sim/Não → Tecnologia/Negócio
var INC_COL_ABERTURA      = 7;   // H  — "Definição do INC" (filtro do período + MTTR início)
var INC_COL_DIA           = 9;   // J  — Dia (gráfico por dia)
var INC_COL_RETROATIVO    = 17;  // R  — Incidente Retroativo (Sim/Não)
var INC_COL_OFENSOR       = 42;  // AQ — Ofensor Change / SM
var INC_COL_DEF_IMPACTO   = 47;  // AV — Horário da Definição do Impacto (SLA início)
var INC_COL_COMUNICADO    = 51;  // AZ — Horário do Envio do 1º Comunicado (SLA fim)
var INC_COL_ENCERRAMENTO  = 52;  // BA — "Horário do Ambiente Normalizado" (MTTR fim; data+hora, exibe só a data)
var INC_TOTAL_COLUNAS     = 53;  // lemos até coluna BA inclusive
// Só na fonte IC + SEV 3 (posições extras, além das 53 da RegistroINC)
var INC_COL_EXPURGADO     = 53;  // IC + SEV 3 › K — Expurgado? (Sim = dentro da meta, igual ao retroativo)
var INC_COL_NUMERO        = 54;  // IC + SEV 3 › A — número do INC (na RegistroINC fica vazio → usa "L" + linha)
var INC_COL_VIOLADO       = 55;  // IC + SEV 3 › L — Violado? (Sim/Não), marcado pela Melhoria Contínua NCC
// Desde dez/2026 a coluna "Violado?" decide o SLA quando preenchida (pedido de 17/12/2026): "Não" = dentro da meta,
// "Sim" = violado (retroativo/expurgado continuam dentro). Vazia → regra do horário (Envio 1º Comunicado − Definição ≤ 30 min).
// Meses anteriores seguem só a regra do horário (os Books fechados não mudam).
var INC_VIOLADO_MANUAL_DESDE_ = new Date(2026, 11, 1);

// "SIM" | "NAO" | "" — valor da coluna Violado? que vale para o incidente (só a partir de INC_VIOLADO_MANUAL_DESDE_)
function _violadoManualInc_(linha, dtAbertura) {
  if (!dtAbertura || dtAbertura < INC_VIOLADO_MANUAL_DESDE_) return "";
  var n = _normalizarTextoInc(linha[INC_COL_VIOLADO]);
  if (n === "SIM" || n === "SI" || n === "S") return "SIM";
  if (n === "NAO" || n === "NO" || n === "N") return "NAO";
  return "";
}

// ===================================================================================
// FONTE IC + SEV 3 (Daily do mês) — cada linha vira um "molde" com as MESMAS posições da RegistroINC,
// assim o cálculo (período, SLA, MTTR, origem, ofensor) é exatamente o mesmo das duas fontes.
//   IC + SEV 3                          → posição usada pelo cálculo
//   A Incidente Critico                 → INC_COL_NUMERO
//   E Severidade                        → A  (SEV 0 / SEV 1 / SEV 3)
//   G Definição do INC                  → H (período + início do MTTR), J (dia) e AV (início do SLA)
//   H Envio 1º Comunicado               → AZ (fim do SLA)
//   I Fim do Impacto                    → BA (fim do MTTR)
//   J Retroativo?                       → R
//   K Expurgado?                        → INC_COL_EXPURGADO
//   O Origem ("Sim" / "Não - ..." / "Indefinido") → E
//   R Ocasionado por Mudança (Sim/Não)  → AQ (ofensor Change)
// Horários: o extrator grava o horário ESCRITO na mensagem do Chat no fuso da planilha. Aqui a data é
// relida no fuso da planilha (não no do script), para o painel mostrar exatamente o horário da mensagem.
// ===================================================================================
function _lerIcSev3ComoRegistroInc_(cfg) {
  var planilha = obterPlanilhaAlvo();
  var nomeAba = cfg.ABA_IC_SEV3 || "IC + SEV 3";
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("Aba '" + nomeAba + "' não encontrada na planilha Daily do mês.");
  var ultima = aba.getLastRow();
  // Origem e "Ocasionado por Mudança" achadas pelo cabeçalho (histórico 2026: em jan/2026 entraram QA, RNC e Ponto de
  // Atenção antes delas e o ofensor foi para a col. U). Sem o cabeçalho, ficam as posições de sempre (O e R).
  var ultCol = Math.max(18, Math.min(aba.getLastColumn(), 30));
  var cab = aba.getRange(1, 1, 1, ultCol).getDisplayValues()[0].map(_normalizarTextoInc);
  var achar = function (re, padrao) { for (var c = 0; c < cab.length; c++) if (re.test(cab[c])) return c; return padrao; };
  var cApl = achar(/^TITULO/, -1), cLoc = achar(/^ABRANGENCIA/, -1), cServ = achar(/^SERVICO/, -1); // filtros da página Incidentes
  var cOrigem = achar(/^ORIGEM/, 14), cOfensor = achar(/^OCASIONADO POR MUDAN/, 17), cViolado = achar(/^VIOLADO/, -1);
  var brutos = ultima >= 2 ? aba.getRange(2, 1, ultima - 1, Math.max(18, cOrigem + 1, cOfensor + 1, cViolado + 1)).getValues() : []; // A..R (ou até o ofensor)
  var fuso = planilha.getSpreadsheetTimeZone();
  var hora = function (v) { return _horarioDaPlanilhaInc_(v, fuso); };
  var dados = [];
  brutos.forEach(function (l) {
    if (!String(l[0] || "").trim() && !String(l[4] || "").trim()) return; // linha vazia
    var m = new Array(INC_COL_VIOLADO + 1);
    for (var k = 0; k < m.length; k++) m[k] = "";
    m[INC_COL_NUMERO]      = String(l[0] || "").trim();
    m[INC_COL_SEVERIDADE]  = l[4];
    m[INC_COL_ABERTURA]    = hora(l[6]);
    m[INC_COL_DIA]         = m[INC_COL_ABERTURA];
    m[INC_COL_DEF_IMPACTO] = m[INC_COL_ABERTURA];
    m[INC_COL_COMUNICADO]  = hora(l[7]);
    m[INC_COL_ENCERRAMENTO] = hora(l[8]);
    m[INC_COL_RETROATIVO]  = l[9];
    m[INC_COL_EXPURGADO]   = l[10];
    m[INC_COL_ORIGEM]      = l[cOrigem];
    m[INC_COL_OFENSOR]     = l[cOfensor];
    m[INC_COL_VIOLADO]     = cViolado >= 0 ? l[cViolado] : "";
    m.filtros = _filtrosInc_(l, cApl, cLoc, cServ);
    dados.push(m);
  });
  return { dados: dados, linhaInicio: 2, fonte: "Daily › " + nomeAba };
}

// Aplicação (col. Título), Localidade (Abrangência) e Serviço afetado de uma linha da IC + SEV 3; coluna ausente = "".
function _filtrosInc_(l, cApl, cLoc, cServ) {
  var v = function (c) { return c >= 0 ? String(l[c] || "").replace(/\s+/g, " ").trim() : ""; };
  return { aplicacao: v(cApl), localidade: v(cLoc), servico: v(cServ) };
}

// Date lida da planilha → mesma data/hora "de parede" no fuso do script (o que aparece na célula).
// Texto e vazio passam como estão (o cálculo já entende "dd/MM/yyyy HH:mm").
function _horarioDaPlanilhaInc_(valor, fusoPlanilha) {
  if (!(valor instanceof Date) || isNaN(valor.getTime())) return valor;
  var p = Utilities.formatDate(valor, fusoPlanilha, "yyyy|M|d|H|m|s").split("|").map(function (x) { return parseInt(x, 10); });
  return new Date(p[0], p[1] - 1, p[2], p[3], p[4], p[5]);
}

function _usaFonteIcSev3_(cfg) {
  return String(cfg.FONTE_INCIDENTES || "IC_SEV3").toUpperCase().replace(/[^A-Z0-9]/g, "") !== "REGISTROINC";
}

// Origem (texto da col. O / col. E) → "Tecnologia" | "Negócio" | "Indefinido" (mesma regra dos SEV 0/1)
function _categoriaOrigemInc_(valor) {
  var n = _normalizarTextoInc(valor);
  if (n === "SIM" || n === "SI" || n === "S" || n === "TECNOLOGIA") return "Tecnologia";
  // "Negócio" escrito por extenso: Daily até set/2026 (a partir de out a col. O passou a ser "Sim" / "Não - motivo")
  if (n.indexOf("NAO") === 0 || n.indexOf("NO") === 0 || n === "N" || n.indexOf("NEGOCIO") === 0) return "Negócio";
  return "Indefinido";
}

function _simInc_(valor) {
  var n = _normalizarTextoInc(valor);
  return n === "SIM" || n === "SI" || n === "S";
}

function _normalizarTextoInc(valor) {
  if (!valor) return "";
  var s = valor.toString().trim().toUpperCase().normalize("NFD");
  // Remove combining diacritical marks U+0300 – U+036F
  var result = "";
  for (var ci = 0; ci < s.length; ci++) {
    var code = s.charCodeAt(ci);
    if (code >= 0x0300 && code <= 0x036F) continue;
    result += s[ci];
  }
  return result;
}

function _converterDataInc(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;
  // Texto no padrão brasileiro "dd/MM/yyyy [HH:mm[:ss]]" — new Date() leria como MM/dd
  var m = valor.toString().trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    var dt = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10),
                      parseInt(m[4] || "0", 10), parseInt(m[5] || "0", 10), parseInt(m[6] || "0", 10));
    return isNaN(dt.getTime()) ? null : dt;
  }
  var d = new Date(valor);
  return isNaN(d.getTime()) ? null : d;
}

// Extrai só a hora de um valor "dd/MM/yyyy HH:mm[:ss]", "HH:mm[:ss]" ou Date → minutos desde 00:00.
// Sem hora reconhecível → null.
function _extrairMinutosDoDia(valor) {
  if (valor === null || typeof valor === "undefined" || valor === "") return null;
  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    return valor.getHours() * 60 + valor.getMinutes() + valor.getSeconds() / 60;
  }
  var m = valor.toString().match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  var h = parseInt(m[1], 10), min = parseInt(m[2], 10), s = m[3] ? parseInt(m[3], 10) : 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min + s / 60;
}

function _formatarMinutosDoDia(minutos) {
  if (minutos === null) return "-";
  var h = Math.floor(minutos / 60), m = Math.floor(minutos % 60);
  return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
}

// MTTR em minutos entre o início (Date) e o valor BRUTO da célula de fim.
// - Fim com data real (a coluna BA guarda data+hora, mesmo exibindo só a data): diferença direta (aceita > 24h).
// - Fim só com hora (Date de 1899) ou texto "HH:mm": usa a data do início; se ficar antes do início, +1 dia.
// - "Retroativo", vazio ou fim antes do início → null (fica fora da média).
// - Ano ou mês digitado errado no fim (antes do início ou mais de 31 dias depois): ver _corrigirFimDigitado_.
// A aba IC + SEV 3 é regravada toda manhã a partir do Chat, então o erro precisa ser tratado aqui.
function _corrigirFimDigitado_(inicio, fim) {
  var DIA = 86400000, dif = fim.getTime() - inicio.getTime();
  if (dif >= 0 && dif <= 31 * DIA) return fim;
  // Mesmo dia, poucas horas antes do início: não é ano/mês errado.
  if (dif < 0 && -dif < DIA) return fim;
  var ano = inicio.getFullYear(), tentativas = [[ano, fim.getMonth()], [ano + 1, fim.getMonth()], [ano, inicio.getMonth()]];
  for (var i = 0; i < tentativas.length; i++) {
    var c = new Date(tentativas[i][0], tentativas[i][1], fim.getDate(), fim.getHours(), fim.getMinutes(), fim.getSeconds());
    var d = c.getTime() - inicio.getTime();
    if (d >= 0 && d <= 7 * DIA) return c;
  }
  return null;
}

function _calcularMttrMinutos(inicio, valorFim) {
  if (!inicio) return null;
  var fim = null;
  if (valorFim instanceof Date && !isNaN(valorFim.getTime())) {
    if (valorFim.getFullYear() > 1900) {
      fim = valorFim;
    } else {
      fim = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), valorFim.getHours(), valorFim.getMinutes(), valorFim.getSeconds());
    }
  } else if (valorFim) {
    var dt = _converterDataInc(valorFim);
    if (dt && /\d{1,2}:\d{2}/.test(valorFim.toString())) {
      fim = dt;
    } else {
      var min = _extrairMinutosDoDia(valorFim);
      if (min !== null) fim = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate(), 0, Math.round(min));
    }
  }
  if (fim) fim = _corrigirFimDigitado_(inicio, fim);
  if (!fim) return null;
  var minutos = (fim.getTime() - inicio.getTime()) / 60000;
  if (minutos < 0 && !(valorFim instanceof Date && valorFim.getFullYear() > 1900)) minutos += 1440; // só hora: virou o dia
  return minutos >= 0 ? minutos : null;
}

function _formatarDataHoraInc(valor) {
  if (!(valor instanceof Date) || isNaN(valor.getTime()) || valor.getFullYear() <= 1900) return valor ? valor.toString() : "-";
  return Utilities.formatDate(valor, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
}

// "SEV 0", "Sev0", "SEV-1", "sev_1" → "SEV 0" / "SEV 1"; qualquer outro valor → ""
function _normalizarSeveridadeInc(valor) {
  var s = (valor || "").toString().toUpperCase().replace(/[\s\-_]/g, "");
  if (s === "SEV0") return "SEV 0";
  if (s === "SEV1") return "SEV 1";
  return "";
}

function _calcMediaArr(arr) {
  if (!arr.length) return 0;
  return arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
}

// Col AQ: conta como ofensor Change qualquer texto preenchido que não seja negativa ("Não", "-", "N/A"...)
function _ehOfensorInc(texto) {
  var n = _normalizarTextoInc(texto);
  if (!n) return false;
  return ["-", "N", "NAO", "NO", "N/A", "NA"].indexOf(n) === -1;
}

// "SEV 3", "Sev3", "SEV-3" → true
function _ehSev3Inc(valor) {
  return (valor || "").toString().toUpperCase().replace(/[\s\-_]/g, "") === "SEV3";
}

// SLA de um SEV 3 da RegistroINC — MESMA regra do SEV 0/1:
// retroativo (Col R) = dentro da meta; senão AZ − AV ≤ 30 min = dentro, > 30 min = violado.
// Sem retroativo e sem os dois horários: não entra no SLA (igual ao SEV 0/1).
function _registrarSlaSev3Inc(linha, dtAbertura, numeroLinha, acumulado) {
  var isRetroativo = _simInc_(linha[INC_COL_RETROATIVO]);
  var isExpurgado = !isRetroativo && _simInc_(linha[INC_COL_EXPURGADO]); // só na fonte IC + SEV 3
  var dtDefImpacto = _converterDataInc(linha[INC_COL_DEF_IMPACTO]);
  var dtComunicado = _converterDataInc(linha[INC_COL_COMUNICADO]);
  var slaMinutos = dtDefImpacto && dtComunicado ? (dtComunicado.getTime() - dtDefImpacto.getTime()) / 60000 : null;
  var violadoManual = _violadoManualInc_(linha, dtAbertura);
  if (!isRetroativo && !isExpurgado && !violadoManual && slaMinutos === null) return;

  var dentro = isRetroativo || isExpurgado || (violadoManual ? violadoManual === "NAO" : slaMinutos <= 30);
  acumulado.totalSla++;
  if (dentro) acumulado.dentroSla++;

  var origNorm = _normalizarTextoInc(linha[INC_COL_ORIGEM]);
  var origem = (origNorm === "SIM" || origNorm === "SI" || origNorm === "S" || origNorm === "TECNOLOGIA") ? "Tecnologia"
             : (origNorm.indexOf("NAO") === 0 || origNorm.indexOf("NO") === 0 || origNorm === "N" || origNorm.indexOf("NEGOCIO") === 0) ? "Negócio" : "Indefinido";
  var f = linha.filtros || {};
  acumulado.lista.push({
    aplicacao:   f.aplicacao || "",
    localidade:  f.localidade || "",
    servico:     f.servico || "",
    incidente:   linha[INC_COL_NUMERO] || ("L" + numeroLinha),
    severidade:  "SEV 3",
    data:        formatarDataSimples(dtAbertura),
    origem:      origem,
    retroativoJ: isRetroativo ? "SIM" : "NÃO",
    ofensor:     "-",
    sla:         isRetroativo ? "Dentro da Meta (Retroativo)" : isExpurgado ? "Dentro da Meta (Expurgado)" : (dentro ? (violadoManual ? "Dentro da Meta (Violado? Não)" : "Dentro da Meta") : "Violado"),
    slaMinutos:  slaMinutos !== null ? slaMinutos.toFixed(1) : "-",
    horaAbertura: _formatarDataHoraInc(dtAbertura),
    horaEncerramento: "-",
    mttrMinutos: null
  });
}

function obterDadosGraficoDiario() {
  var idExecucao = "INC-" + Utilities.getUuid().substring(0, 8).toUpperCase();
  var periodo = null;
  try {
    // ── Abrir fonte ───────────────────────────────────────────────────────────
    var cfg = obterConfig();
    periodo = obterPeriodo();
    var linhaInicio, dados, nomeFonte;
    if (_usaFonteIcSev3_(cfg)) {
      // Fonte atual: Daily do mês › IC + SEV 3 (Config.js → FONTE_INCIDENTES)
      var ic = _lerIcSev3ComoRegistroInc_(cfg);
      linhaInicio = ic.linhaInicio; dados = ic.dados; nomeFonte = ic.fonte;
    } else {
      // Reserva: Registro de Incidentes › RegistroINC
      linhaInicio = parseInt(cfg.LINHA_INICIO_INC, 10) || 2;
      var planilha = SpreadsheetApp.openById(cfg.ID_PLANILHA_REGISTRO_INC);
      var aba = planilha.getSheetByName(cfg.ABA_REGISTRO_INC);
      if (!aba) throw new Error("Aba '" + cfg.ABA_REGISTRO_INC + "' não encontrada na planilha " + cfg.ID_PLANILHA_REGISTRO_INC);
      var ultimaLinha = aba.getLastRow();
      if (ultimaLinha < linhaInicio) {
        throw new Error("Planilha possui apenas " + ultimaLinha + " linhas; início esperado na " + linhaInicio);
      }
      dados = aba.getRange(linhaInicio, 1, ultimaLinha - linhaInicio + 1, INC_TOTAL_COLUNAS).getValues();
      nomeFonte = cfg.ABA_REGISTRO_INC;
    }

    // ── Contadores e acumuladores ─────────────────────────────────────────────
    var totalLidos     = dados.length;
    var processados    = 0;
    var contSev0       = 0, contSev1 = 0;
    var contRetroativos = 0, contViolados = 0;
    var contTecnologia = 0, contNegocio = 0, contIndefinido = 0;

    var slaInfo = {
      totalSla: 0, dentroSla: 0,
      sev0: { dentro: 0, fora: 0 },
      sev1: { dentro: 0, fora: 0 }
    };
    var kpiExtras = { retroativoJ: 0, ofensorChange: 0 };
    var slaSev3 = { totalSla: 0, dentroSla: 0, lista: [] }; // SLA dos SEV 3 (mesma regra AV → AZ)

    var agrupadoPorDia  = {};   // { "dd/MM": { "SEV 0": n, "SEV 1": n } }
    var contagemOrigem  = {};   // { "Tecnologia": n, "Negócio": n, ... }
    // Tempo até o 1º comunicado (AZ − AV) — MESMA conta do SLA: as faixas acima de
    // 30 min somam exatamente os violados; retroativo fica numa faixa própria (dentro da meta).
    var FAIXAS_SLA_ = ["Até 30 min", "Retroativo", "31-60 min", "61-120 min", "121-240 min", "> 240 min"];
    var duracaoBuckets  = {};
    FAIXAS_SLA_.forEach(function (f) { duracaoBuckets[f] = 0; });

    var mttrGeralArr      = [], mttrTecnologiaArr = [];
    var mttrNegocioArr    = [], mttrSev0Arr = [];

    var listaBruta = [];
    // Diagnóstico: por que as linhas foram descartadas
    var descarte = { semData: 0, foraPeriodo: 0, outraSeveridade: 0 };

    // ── Loop principal ────────────────────────────────────────────────────────
    for (var i = 0; i < dados.length; i++) {
      var linha = dados[i];

      // 1. Filtro de período (Col H — Abertura): somente o mês de referência
      var dtAbertura = _converterDataInc(linha[INC_COL_ABERTURA]);
      if (!dtAbertura) { descarte.semData++; continue; }
      if (dtAbertura < periodo.inicio || dtAbertura >= periodo.fim) { descarte.foraPeriodo++; continue; }

      // 2. Severidade (Col A)
      var sevLimpa = _normalizarSeveridadeInc(linha[INC_COL_SEVERIDADE]);
      if (!sevLimpa) {
        descarte.outraSeveridade++;
        // SEV 3 fica fora dos críticos, mas o SLA dele usa a mesma regra (card SLA da página SEV 3)
        if (_ehSev3Inc(linha[INC_COL_SEVERIDADE])) _registrarSlaSev3Inc(linha, dtAbertura, linhaInicio + i, slaSev3);
        continue;
      }

      processados++;
      if (sevLimpa === "SEV 0") contSev0++;
      else contSev1++;

      // 3. Origem (Col E) — Sim/Si → Tecnologia | Não/No → Negócio
      var origNorm = _normalizarTextoInc(linha[INC_COL_ORIGEM]);
      var origem;
      // Tecnologia: Sim / Sí / Si / Tecnologia
      if (origNorm === "SIM" || origNorm === "SI" || origNorm === "S" || origNorm === "TECNOLOGIA") {
        origem = "Tecnologia";  contTecnologia++;
      // Negócio: Não - * / No - * / N / NAO / "Negócio" (por extenso nas Daily até set/2026)
      } else if (origNorm.indexOf("NAO") === 0 || origNorm.indexOf("NO") === 0 || origNorm === "N" || origNorm.indexOf("NEGOCIO") === 0) {
        origem = "Negócio";     contNegocio++;
      } else {
        origem = "Indefinido";  contIndefinido++;
      }
      contagemOrigem[origem] = (contagemOrigem[origem] || 0) + 1;

      // 4. Dia para o gráfico (Col J)
      var diaVal = linha[INC_COL_DIA];
      var rotuloDia;
      if (diaVal instanceof Date && !isNaN(diaVal.getTime())) {
        rotuloDia = Utilities.formatDate(diaVal, Session.getScriptTimeZone(), "dd/MM");
      } else if (diaVal && diaVal.toString().trim()) {
        var strDia = diaVal.toString().trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(strDia)) rotuloDia = strDia.substring(8, 10) + "/" + strDia.substring(5, 7);
        else if (/^\d{2}\/\d{2}/.test(strDia)) rotuloDia = strDia.substring(0, 5);
        else rotuloDia = strDia;
      } else {
        rotuloDia = Utilities.formatDate(dtAbertura, Session.getScriptTimeZone(), "dd/MM");
      }
      if (!agrupadoPorDia[rotuloDia]) agrupadoPorDia[rotuloDia] = { "SEV 0": 0, "SEV 1": 0, slaDentro: 0, slaTotal: 0 };
      agrupadoPorDia[rotuloDia][sevLimpa]++;

      // 5. Retroativo (Col R) · Expurgado (só IC + SEV 3, col. K: conta como dentro da meta, igual ao retroativo)
      var isRetroativo = _simInc_(linha[INC_COL_RETROATIVO]);
      var isExpurgado = !isRetroativo && _simInc_(linha[INC_COL_EXPURGADO]);
      if (isRetroativo) { contRetroativos++; kpiExtras.retroativoJ++; }

      // 6. SLA — AV → AZ
      var dtDefImpacto  = _converterDataInc(linha[INC_COL_DEF_IMPACTO]);
      var dtComunicado  = _converterDataInc(linha[INC_COL_COMUNICADO]);
      var slaMinutos    = null;
      var statusSla     = "-";
      var slaDentro     = false;

      // Regra: retroativo (Col R) → sempre Dentro da Meta, mesmo sem horários em AV/AZ ("Retroativo").
      //        não retroativo → AZ − AV ≤ 30 min = Dentro da Meta; > 30 min = Violado.
      if (dtDefImpacto && dtComunicado) slaMinutos = (dtComunicado.getTime() - dtDefImpacto.getTime()) / 60000;
      // Desde dez/2026: coluna "Violado?" preenchida decide (ver INC_VIOLADO_MANUAL_DESDE_)
      var violadoManual = _violadoManualInc_(linha, dtAbertura);

      if (isRetroativo || isExpurgado || violadoManual || slaMinutos !== null) {
        slaInfo.totalSla++;

        if (isRetroativo) {
          slaDentro = true;
          statusSla = "Dentro da Meta (Retroativo)";
        } else if (isExpurgado) {
          slaDentro = true;
          statusSla = "Dentro da Meta (Expurgado)";
        } else if (violadoManual === "NAO") {
          slaDentro = true;
          statusSla = "Dentro da Meta (Violado? Não)";
        } else if (violadoManual === "SIM") {
          slaDentro = false;
          statusSla = "Violado";
          contViolados++;
        } else if (slaMinutos <= 30) {
          slaDentro = true;
          statusSla = "Dentro da Meta";
        } else {
          slaDentro = false;
          statusSla = "Violado";
          contViolados++;
        }

        if (slaDentro) {
          slaInfo.dentroSla++;
          if (sevLimpa === "SEV 0") slaInfo.sev0.dentro++;
          else slaInfo.sev1.dentro++;
        } else {
          if (sevLimpa === "SEV 0") slaInfo.sev0.fora++;
          else slaInfo.sev1.fora++;
        }
        agrupadoPorDia[rotuloDia].slaTotal++;
        if (slaDentro) agrupadoPorDia[rotuloDia].slaDentro++;

        // Faixa do gráfico "Tempo até o 1º comunicado" (mesma regra acima)
        if (isRetroativo || isExpurgado || violadoManual === "NAO") duracaoBuckets["Retroativo"]++; // expurgado ou "Violado? Não" à mão também ficam fora das faixas de violação
        else if (slaMinutos === null)   duracaoBuckets["> 240 min"]++; // "Violado? Sim" sem os horários
        else if (slaMinutos <= 30)      duracaoBuckets[violadoManual === "SIM" ? "31-60 min" : "Até 30 min"]++;
        else if (slaMinutos <= 60)      duracaoBuckets["31-60 min"]++;
        else if (slaMinutos <= 120)     duracaoBuckets["61-120 min"]++;
        else if (slaMinutos <= 240)     duracaoBuckets["121-240 min"]++;
        else                            duracaoBuckets["> 240 min"]++;
      }

      // 7. MTTR — H "Definição do INC" → BA "Horário do Ambiente Normalizado", pelo valor real da célula
      //    (BA guarda data+hora, embora a formatação mostre só a data). "Retroativo" em BA → fora da média.
      var valorNormalizado = linha[INC_COL_ENCERRAMENTO];
      var mttrMinutos = _calcularMttrMinutos(dtAbertura, valorNormalizado);
      if (mttrMinutos !== null) {
        var mttrHoras = mttrMinutos / 60;
        mttrGeralArr.push(mttrHoras);
        if (origem === "Tecnologia") mttrTecnologiaArr.push(mttrHoras);
        else if (origem === "Negócio") mttrNegocioArr.push(mttrHoras);
        if (sevLimpa === "SEV 0") mttrSev0Arr.push(mttrHoras);
      }

      // 8. Ofensor (Col AQ) — conta registros preenchidos que não sejam negativa
      var ofensorTexto = linha[INC_COL_OFENSOR] ? linha[INC_COL_OFENSOR].toString().trim() : "";
      var isOfensorChange = _ehOfensorInc(ofensorTexto);
      if (isOfensorChange) kpiExtras.ofensorChange++;

      // 9. Lista bruta (modal)
      var f = linha.filtros || {};
      listaBruta.push({
        aplicacao:    f.aplicacao || "",
        localidade:   f.localidade || "",
        servico:      f.servico || "",
        incidente:    linha[INC_COL_NUMERO] || ("L" + (linhaInicio + i)),
        severidade:   sevLimpa,
        data:         formatarDataSimples(dtAbertura),
        origem:       origem,
        retroativoJ:  isRetroativo ? "SIM" : "NÃO",
        ofensor:      ofensorTexto || "-",
        ofensorChange: isOfensorChange,
        sla:          statusSla,
        slaMinutos:   slaMinutos !== null ? slaMinutos.toFixed(1) : "-",
        horaAbertura:     _formatarDataHoraInc(dtAbertura),
        horaEncerramento: _formatarDataHoraInc(valorNormalizado),
        mttrMinutos:  mttrMinutos
      });
    } // fim loop

    // ── Dias sem incidente também aparecem no gráfico (zerados), do 1º dia do
    //    período até hoje (ou o fim do período, se já passou) ─────────────────
    var tzDias = Session.getScriptTimeZone();
    var hojeFim = new Date();
    var ultimoDia = periodo.fim.getTime() - 1 < hojeFim.getTime() ? new Date(periodo.fim.getTime() - 1) : hojeFim;
    for (var dia = new Date(periodo.inicio.getTime()); dia <= ultimoDia; dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1)) {
      var rotuloVazio = Utilities.formatDate(dia, tzDias, "dd/MM");
      if (!agrupadoPorDia[rotuloVazio]) agrupadoPorDia[rotuloVazio] = { "SEV 0": 0, "SEV 1": 0, slaDentro: 0, slaTotal: 0 };
    }

    // ── Montar gráfico diário (ordenado dd/MM) ────────────────────────────────
    var diasOrdenados = Object.keys(agrupadoPorDia).sort(function (a, b) {
      var pa = a.split("/"), pb = b.split("/");
      var ma = parseInt(pa[1], 10), mb = parseInt(pb[1], 10);
      if (ma !== mb) return ma - mb;
      return parseInt(pa[0], 10) - parseInt(pb[0], 10);
    });
    var dadosDiarios = [["Data", "SEV 0", "SEV 1"]];
    var slaDiario = [["Data", "SLA %"]];
    for (var k = 0; k < diasOrdenados.length; k++) {
      var d = diasOrdenados[k];
      dadosDiarios.push([d, agrupadoPorDia[d]["SEV 0"] || 0, agrupadoPorDia[d]["SEV 1"] || 0]);
      if (agrupadoPorDia[d].slaTotal > 0) slaDiario.push([d, (agrupadoPorDia[d].slaDentro / agrupadoPorDia[d].slaTotal) * 100]);
    }

    // ── Montar gráfico de origem ──────────────────────────────────────────────
    var dadosOrigem = [["Origem", "Quantidade"]];
    var origensOrdenadas = Object.keys(contagemOrigem).sort(function (a, b) { return contagemOrigem[b] - contagemOrigem[a]; });
    for (var o = 0; o < origensOrdenadas.length; o++) {
      dadosOrigem.push([origensOrdenadas[o], contagemOrigem[origensOrdenadas[o]]]);
    }

    // ── Montar gráfico de duração (buckets) ───────────────────────────────────
    var dadosDuracao = [["Faixa de Tempo", "Quantidade"]];
    for (var b = 0; b < FAIXAS_SLA_.length; b++) {
      dadosDuracao.push([FAIXAS_SLA_[b], duracaoBuckets[FAIXAS_SLA_[b]] || 0]);
    }

    // ── MTTR (média em horas, 2 casas decimais) ───────────────────────────────
    var mttr = {
      geral:       _calcMediaArr(mttrGeralArr).toFixed(2),
      tecnologia:  _calcMediaArr(mttrTecnologiaArr).toFixed(2),
      negocio:     _calcMediaArr(mttrNegocioArr).toFixed(2),
      sev0:        _calcMediaArr(mttrSev0Arr).toFixed(2)
    };

    // ── Logs obrigatórios ─────────────────────────────────────────────────────
    console.log(JSON.stringify({
      execucao:        idExecucao,
      modulo:          "INCIDENTES_CRITICOS",
      fonte:           nomeFonte,
      periodo:         periodo.rotulo,
      totalLidos:      totalLidos,
      processados:     processados,
      sev0:            contSev0,
      sev1:            contSev1,
      retroativos:     contRetroativos,
      violados:        contViolados,
      tecnologia:      contTecnologia,
      negocio:         contNegocio,
      indefinido:      contIndefinido,
      totalSla:        slaInfo.totalSla,
      dentroSla:       slaInfo.dentroSla,
      mttrGeralHoras:  mttr.geral,
      mttrTecnologia:  mttr.tecnologia,
      mttrNegocio:     mttr.negocio,
      mttrSev0:        mttr.sev0,
      descarte:        descarte
    }));

    return {
      diario:    dadosDiarios,
      origem:    dadosOrigem,
      sla:       slaInfo,
      slaSev3:   slaSev3,
      duracao:   dadosDuracao,
      extras:    kpiExtras,
      mttr:      mttr,
      slaDiario: slaDiario,
      listaBruta: listaBruta,
      periodo:   periodo.rotulo,
      fonte:     nomeFonte,
      diagnostico: { linhaInicio: linhaInicio, totalLidos: totalLidos, processados: processados, descarte: descarte },
      idExecucao: idExecucao
    };

  } catch (erro) {
    console.error("[" + idExecucao + "] Erro em obterDadosGraficoDiario: " + (erro.stack || erro));
    return {
      diario:    [["Data", "SEV 0", "SEV 1"]],
      origem:    [["Origem", "Quantidade"]],
      sla:       { totalSla: 0, dentroSla: 0, sev0: { dentro: 0, fora: 0 }, sev1: { dentro: 0, fora: 0 } },
      slaSev3:   { totalSla: 0, dentroSla: 0, lista: [] },
      duracao:   [["Faixa de Tempo", "Quantidade"]],
      extras:    { retroativoJ: 0, ofensorChange: 0 },
      mttr:      { geral: "0.00", tecnologia: "0.00", negocio: "0.00", sev0: "0.00" },
      slaDiario: [["Data", "SLA %"]],
      listaBruta: [],
      periodo:    periodo ? periodo.rotulo : "",
      erro:       erro.message || String(erro),
      idExecucao: idExecucao
    };
  }
}

function obterDadosSEV3() {
  // Daily do mês › IC + SEV 3: A Incidente · E Severidade · G Definição do INC · J Retroativo? · O Origem
  // Entra o SEV 3 com Definição do INC (G) dentro do mês (mesma regra dos SEV 0/1). Horário lido no fuso da planilha.
  var cfg = obterConfig(), periodo = obterPeriodo();
  var planilha = obterPlanilhaAlvo();
  var nomeAba = cfg.ABA_IC_SEV3 || "IC + SEV 3";
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("Aba '" + nomeAba + "' não encontrada.");
  var fuso = planilha.getSpreadsheetTimeZone();

  var ultima = aba.getLastRow();
  var dados = ultima >= 2 ? aba.getRange(2, 1, ultima - 1, 15).getValues() : []; // A..O, sem o cabeçalho
  var cab = aba.getRange(1, 1, 1, 15).getDisplayValues()[0].map(_normalizarTextoInc);
  var coluna = function (re) { for (var c = 0; c < cab.length; c++) if (re.test(cab[c])) return c; return -1; };
  var cApl = coluna(/^TITULO/), cLoc = coluna(/^ABRANGENCIA/), cServ = coluna(/^SERVICO/);
  var agrupadoPorDia = {};
  var contagemOrigem = {};
  var kpis = { total: 0, retroativos: 0, volumeMes: 0 };
  var listaBrutaSev3 = [];
  var foraDoMes = 0;
  var contagemCategoria = {}; // Tecnologia / Negócio / Indefinido — para a pizza consolidada de Resultados Gerais
  var origensTexto = {};      // textos distintos da coluna O (card "origens"), antes do agrupamento em Sim/Não

  for (var i = 0; i < dados.length; i++) {
    var numIncidente = dados[i][0];
    var severidade = dados[i][4];
    var dataBruta = _horarioDaPlanilhaInc_(dados[i][6], fuso);
    var retroativoJ = dados[i][9];
    var origemBruta = dados[i][14];

    if (!severidade) continue;
    var dtDef = _converterDataInc(dataBruta);
    if (_ehSev3Inc(severidade) && dtDef && (dtDef < periodo.inicio || dtDef >= periodo.fim)) { foraDoMes++; continue; }
    var sevLimpa = severidade.toString().trim().toUpperCase();

    if (sevLimpa === "SEV 3") {
      kpis.total++;
      kpis.volumeMes++;
      var numIncLimpo = numIncidente ? numIncidente.toString().trim() : "-";
      var rJLimpo = retroativoJ ? retroativoJ.toString().trim().toUpperCase() : "";
      var origLimpa = origemBruta ? origemBruta.toString().trim() : "Indefinido";
      if (!origLimpa) origLimpa = "Indefinido";
      if (rJLimpo === "SIM") kpis.retroativos++;

      if (dataBruta) {
        var rotuloDia = "-";
        if (dataBruta instanceof Date) {
          rotuloDia = Utilities.formatDate(dataBruta, Session.getScriptTimeZone(), "dd/MM");
        } else {
          var strData = dataBruta.toString().trim();
          if (/^\d{4}-\d{2}-\d{2}/.test(strData)) rotuloDia = strData.substring(8, 10) + "/" + strData.substring(5, 7);
          else if (/^\d{2}\/\d{2}/.test(strData)) rotuloDia = strData.substring(0, 5);
        }
        agrupadoPorDia[rotuloDia] = (agrupadoPorDia[rotuloDia] || 0) + 1;
      }

      // Pizza "Origem dos Incidentes SEV 3": só Sim / Não. "Sí" e "S" contam como Sim; todo "Não - motivo..."
      // conta como Não; vazio ou outro texto = Indefinido. O texto completo continua na tabela (listaBruta).
      var categoria = _categoriaOrigemInc_(origemBruta);
      var rotuloOrigem = categoria === "Tecnologia" ? "Sim" : (categoria === "Negócio" ? "Não" : "Indefinido");
      contagemOrigem[rotuloOrigem] = (contagemOrigem[rotuloOrigem] || 0) + 1;
      origensTexto[origLimpa] = 1;
      contagemCategoria[categoria] = (contagemCategoria[categoria] || 0) + 1;
      var f = _filtrosInc_(dados[i], cApl, cLoc, cServ);
      listaBrutaSev3.push({ aplicacao: f.aplicacao, localidade: f.localidade, servico: f.servico, incidente: numIncLimpo, severidade: sevLimpa, data: formatarDataSimples(dataBruta), origem: origLimpa, retroativoJ: rJLimpo, ofensor: "-" });
    }
  }

  kpis.origensDistintas = Object.keys(origensTexto).length;
  console.log(JSON.stringify({ modulo: "SEV3", fonte: "Daily › " + nomeAba, periodo: periodo.rotulo, sev3: kpis.total, retroativos: kpis.retroativos, foraDoMes: foraDoMes }));

  var dadosDiarios = [["Data", "Quantidade"]];
  // Ordena "dd/MM" por mês e depois por dia (ordem de texto misturava os meses)
  var diasOrdenados = Object.keys(agrupadoPorDia).sort(function (a, b) {
    var pa = a.split("/"), pb = b.split("/");
    var ma = parseInt(pa[1], 10) || 0, mb = parseInt(pb[1], 10) || 0;
    if (ma !== mb) return ma - mb;
    return (parseInt(pa[0], 10) || 0) - (parseInt(pb[0], 10) || 0);
  });
  for (var k = 0; k < diasOrdenados.length; k++) {
    dadosDiarios.push([diasOrdenados[k], agrupadoPorDia[diasOrdenados[k]]]);
  }

  var dadosOrigem = [["Origem", "Quantidade"]];
  var origensOrdenadas = Object.keys(contagemOrigem).sort(function (a, b) { return contagemOrigem[b] - contagemOrigem[a]; });
  for (var o = 0; o < origensOrdenadas.length; o++) {
    dadosOrigem.push([origensOrdenadas[o], contagemOrigem[origensOrdenadas[o]]]);
  }

  var origemCategoria = [["Origem", "Quantidade"]].concat(Object.keys(contagemCategoria)
    .sort(function (a, b) { return contagemCategoria[b] - contagemCategoria[a]; })
    .map(function (c) { return [c, contagemCategoria[c]]; }));

  return { kpis: kpis, diario: dadosDiarios, origem: dadosOrigem, origemCategoria: origemCategoria, listaBruta: listaBrutaSev3 };
}

function formatarDataGraficoAlertas(valor) {
  if (valor instanceof Date) return Utilities.formatDate(valor, Session.getScriptTimeZone(), "dd/MM/yyyy");
  if (valor === null || typeof valor === "undefined" || valor === "") return "-";
  return valor.toString();
}

function converterNumeroGraficoAlertas(valor) {
  if (typeof valor === "number") return valor;
  if (valor === null || typeof valor === "undefined" || valor === "") return 0;
  var texto = valor.toString().trim().replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  var numero = Number(texto);
  return isNaN(numero) ? 0 : numero;
}

function converterDataGraficoAlertas(valor) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  if (valor === null || typeof valor === "undefined" || valor === "") return null;
  var texto = valor.toString().trim();
  var partes;
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) {
    partes = texto.substring(0, 10).split("-");
    return new Date(parseInt(partes[0], 10), parseInt(partes[1], 10) - 1, parseInt(partes[2], 10));
  }
  if (/^\d{2}\/\d{2}\/\d{4}/.test(texto)) {
    partes = texto.substring(0, 10).split("/");
    return new Date(parseInt(partes[2], 10), parseInt(partes[1], 10) - 1, parseInt(partes[0], 10));
  }
  return null;
}

// Assertividade (aba Gestão de Alertas):
//   Total de Alertas = soma de TODA a col. C (Quantidade de Alertas) a partir da linha 2
//   Total de Gestão  = soma de TODA a col. D (Quantidade de Gestão) a partir da linha 2
//   Assertividade    = Total de Gestão ÷ Total de Alertas × 100 (bate com a planilha: 99,36% em out/26)
// Só entram as linhas de dia (data na col. A). A linha de TOTAL da planilha não tem data,
// então fica de fora e não é somada duas vezes, esteja ela na linha 32 ou em outra.
function calcularAssertividadeAlertas_(aba) {
  var ultimaLinha = aba.getLastRow();
  var somaAlertas = 0, somaGestao = 0, linhasSomadas = 0;
  if (ultimaLinha >= 2) {
    var dados = aba.getRange(2, 1, ultimaLinha - 1, 4).getValues();
    for (var i = 0; i < dados.length; i++) {
      var colunaA = dados[i][0];
      var ehDia = converterDataGraficoAlertas(colunaA) !== null || /^\d{1,2}\/\d{1,2}$/.test(String(colunaA).trim());
      if (!ehDia) continue; // linha de total, título ou vazia
      somaAlertas += converterNumeroGraficoAlertas(dados[i][2]);
      somaGestao += converterNumeroGraficoAlertas(dados[i][3]);
      linhasSomadas++;
    }
  }
  return {
    alertas: somaAlertas,
    gestao: somaGestao,
    linhas: linhasSomadas,
    percentual: somaAlertas > 0 ? (somaGestao / somaAlertas) * 100 : null // sem alertas = sem percentual
  };
}

// Gestões de Alertas por Período (Dia x Noite): planilha Registro de Gestão de Alertas
// (Config.js → ID_PLANILHA_GESTAO_ALERTAS), aba Resumo de Indicadores:
//   volume Dia em C7, Noite em C8, total em C9 · % Dia em D7, % Noite em D8.
// Aceita o % como fração (0,484), número (48,4) ou texto ("48,4%"). Falha aqui não derruba a página.
function _percentualCelulaAlertas(valor) {
  if (typeof valor === "number") return valor <= 1 ? valor * 100 : valor;
  var t = String(valor == null ? "" : valor).replace("%", "").replace(/\s/g, "").replace(",", ".");
  var n = parseFloat(t);
  return isNaN(n) ? null : n;
}
// ===================================================================================
// REGISTRO DE GESTÃO DE ALERTAS POR MÊS
// A planilha é UMA SÓ e acumula todos os meses. As células da aba Resumo de Indicadores somam tudo
// (fórmulas SUMIF na aba Alertas Consolidado, sem filtro de data), então o painel NÃO lê mais essas
// células: refaz as MESMAS contas, só com as linhas do mês escolhido no filtro.
//   Mês da linha   = col. H (Horário Real de Início do Alerta) — CONFIG_PADRAO.COLUNA_DATA_BASE_ALERTAS.
//                    Linha sem data válida fica fora de todos os meses (contada em "semData").
//   Dia x Noite    = aba Alertas Consolidado: SOMA da col. F (Quantidade de Problems) onde a col. M (Turno de
//                    Início) contém "Dia" / "Noite" — mesma fórmula de C7:C8, agora no mês.
//   War Room       = aba Alertas Consolidado: SOMA da col. F por col. Y (Abertura de WR?) x col. W (Intervenção):
//                    C20 = Y Sim e W Sim · C25 = Y Sim e W Não · C26 = Y Não e W Sim · C27 = Y Não e W Não.
//   Promovidos a IC= aba Alertas Gerais: CONTAGEM DE LINHAS por severidade (col. J) — decisão anterior: o Resumo
//                    (C13:C15) soma os problems, o painel conta os alertas.
//   Intervenção    = aba Alertas Gerais: contagem de Sim/Não da col. W.
// Conferência: diagnosticarGestaoAlertas() mostra a conta com TODAS as linhas (tem que bater com o Resumo) e por mês.
// ===================================================================================
var COL_QTD_PROBLEMS_ALERTAS_ = 5;  // F (0-based) — peso das contas do Resumo (SUMIF da col. F)
var COL_ACAO_TECNICA_ALERTAS_ = 22; // W (0-based)
var COL_WAR_ROOM_ALERTAS_ = 24;     // Y (0-based)
var _cacheBaseAlertas_ = {};        // por mês + aba, só dentro da mesma execução

function _indiceDaLetra_(letra) {
  var s = String(letra || "").trim().toUpperCase(), n = 0;
  if (!/^[A-Z]+$/.test(s)) return -1;
  for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n - 1;
}

// Coluna de data da Alertas Gerais (0-based) ou -1
function _colunaDataBaseAlertas_(valores, cfg) {
  var forcada = _indiceDaLetra_(cfg.COLUNA_DATA_BASE_ALERTAS);
  if (forcada !== -1) return forcada;
  var cab = valores[0] || [], linhas = valores.slice(1);
  var taxa = function (c) {
    var cheias = 0, datas = 0;
    linhas.forEach(function (l) { if (String(l[c]).trim() === "") return; cheias++; if (converterDataGraficoAlertas(l[c])) datas++; });
    return cheias ? datas / cheias : 0;
  };
  var melhor = -1, melhorTaxa = 0;
  for (var c = 0; c < cab.length; c++) {
    var t = taxa(c);
    if (t < 0.5) continue;
    if (_normalizarTextoInc(cab[c]).indexOf("DATA") !== -1) return c; // 1º: cabeçalho com "DATA"
    if (t > melhorTaxa) { melhor = c; melhorTaxa = t; }
  }
  return melhor;
}

// Igual ao SUMIF "*Dia*" / "*Noite*" do Resumo: CONTÉM Dia ou Noite (ex.: "B - Noite", "A - Dia")
function _turnoAlertas_(valor) {
  var n = _normalizarTextoInc(valor);
  if (n.indexOf("NOITE") !== -1) return "NOITE";
  if (n.indexOf("DIA") !== -1) return "DIA";
  return "";
}

// Coluna Dia/Noite (0-based) ou -1
function _colunaTurnoBaseAlertas_(cab, linhas, cfg) {
  var forcada = _indiceDaLetra_(cfg.COLUNA_TURNO_BASE_ALERTAS);
  if (forcada !== -1) return forcada;
  var melhor = -1, melhorQtd = 0;
  for (var c = 0; c < cab.length; c++) {
    var cheias = 0, turnos = 0;
    linhas.forEach(function (l) { if (String(l[c]).trim() === "") return; cheias++; if (_turnoAlertas_(l[c])) turnos++; });
    if (!cheias || turnos / cheias < 0.5) continue;
    var h = _normalizarTextoInc(cab[c]);
    if (h.indexOf("PERIODO") !== -1 || h.indexOf("TURNO") !== -1) return c;
    if (turnos > melhorQtd) { melhor = c; melhorQtd = turnos; }
  }
  return melhor;
}

// Coluna de severidade (SEV 0/1/3) (0-based) ou -1 — mesma regra que já existia nos Promovidos a IC
function _colunaSevBaseAlertas_(cab, linhas) {
  var h = cab.map(function (x) { return _normalizarTextoInc(x); });
  var col = h.findIndex(function (x) { return x.indexOf("SEVERIDADE") !== -1 || x.indexOf("PROMOVIDO") !== -1; });
  if (col === -1) col = h.findIndex(function (x) { return /\bSEV/.test(x); });
  if (col !== -1) return col;
  var cont = [];
  linhas.forEach(function (l) { for (var c = 0; c < cab.length; c++) if (_sevPromovido_(l[c])) cont[c] = (cont[c] || 0) + 1; });
  for (var k = 0; k < cont.length; k++) if (cont[k] && (col === -1 || cont[k] > cont[col])) col = k;
  return col;
}

// Abas lidas para uma aba pedida. A planilha "Base de Dados - Gestão de Alertas" não tem a aba Alertas Consolidado:
// no lugar dela, junta Alertas Gerais + Alertas Autenticacao, que é o que a Consolidado do Registro de Gestão de
// Alertas contém (conferido linha a linha em out e nov/26). Com a aba presente, nada muda. (Victor, 13/11/2026)
function _abasBaseAlertas_(planilha, nomeAba, cfg) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (aba) return [aba];
  if (nomeAba !== cfg.ABA_CONSOLIDADO_ALERTAS) return [];
  var gerais = obterAbaFlexivel(planilha, cfg.ABA_BASE_ALERTAS);
  if (!gerais) return [];
  var aut = obterAbaFlexivel(planilha, "Alertas Autenticacao") || obterAbaFlexivel(planilha, "Alertas de Autenticacao");
  return aut ? [gerais, aut] : [gerais];
}

// Lê uma aba do Registro de Gestão de Alertas (Alertas Gerais ou Alertas Consolidado) uma vez por mês
// e devolve só as linhas do mês do painel
function _baseAlertasDoMes_(nomeAba) {
  var cfg = obterConfig(), periodo = obterPeriodo(), chave = cfg.MES_CHAVE;
  nomeAba = nomeAba || cfg.ABA_BASE_ALERTAS;
  var chaveCache = chave + "|" + nomeAba;
  if (_cacheBaseAlertas_[chaveCache]) return _cacheBaseAlertas_[chaveCache];
  var abas = _abasBaseAlertas_(abrirFonte_("ID_PLANILHA_BASE_ALERTAS"), nomeAba, cfg);
  if (!abas.length) throw new Error("A aba '" + nomeAba + "' não foi encontrada na planilha de Gestão de Alertas.");
  var valores = [], exibidos = [];
  abas.forEach(function (aba) {
    var ul = aba.getLastRow(), uc = aba.getLastColumn();
    if (ul < 1 || uc < 1) return;
    var faixa = aba.getRange(1, 1, ul, uc), v = faixa.getValues(), e = faixa.getDisplayValues();
    if (!valores.length) { valores = v; exibidos = e; return; }
    // Abas seguintes: colunas casadas pelo cabeçalho da 1ª aba
    var pos = valores[0].map(function (c) { return v[0].indexOf(c); });
    for (var k = 1; k < v.length; k++) {
      valores.push(pos.map(function (p) { return p === -1 ? "" : v[k][p]; }));
      exibidos.push(pos.map(function (p) { return p === -1 ? "" : e[k][p]; }));
    }
  });
  var nomesAbas = abas.map(function (a) { return a.getName(); }).join(" + ");
  if (!valores.length) throw new Error("A aba '" + nomesAbas + "' está vazia.");
  var colData = _colunaDataBaseAlertas_(valores, cfg);
  if (colData === -1) throw new Error("Não achei a coluna de DATA na aba '" + nomesAbas + "' — sem ela não dá para separar os meses. " +
    "Preencha COLUNA_DATA_BASE_ALERTAS em Config.js (ex.: \"B\") ou rode diagnosticarGestaoAlertas().");
  var res = { aba: nomesAbas, planilha: abas[0].getParent().getName(), cabecalho: valores[0], cabecalhoExibido: exibidos[0],
              linhas: [], exibidas: [], colunaData: _letraColuna8020_(colData), indiceData: colData, semData: 0, foraDoMes: 0 };
  for (var l = 1; l < valores.length; l++) {
    if (!exibidos[l].some(function (v) { return String(v).trim() !== ""; })) continue;
    var d = converterDataGraficoAlertas(valores[l][colData]);
    if (!d) { res.semData++; continue; }
    if (d < periodo.inicio || d >= periodo.fim) { res.foraDoMes++; continue; }
    res.linhas.push(valores[l]); res.exibidas.push(exibidos[l]);
  }
  console.log(JSON.stringify({ modulo: "BaseAlertas", mes: chave, aba: res.aba, colunaData: res.colunaData, linhasDoMes: res.linhas.length, foraDoMes: res.foraDoMes, semData: res.semData }));
  _cacheBaseAlertas_[chaveCache] = res;
  return res;
}

// Indicadores a partir de um conjunto de linhas.
// somarProblems = true → cada linha pesa o valor da col. F (como os SUMIF do Resumo); false → cada linha vale 1.
function _contarIndicadoresAlertas_(cab, linhas, cfg, somarProblems) {
  var r = { sev0: 0, sev1: 0, sev3: 0, colunaSev: "", sim: 0, nao: 0, dia: 0, noite: 0, colunaTurno: "",
            wrSimAcaoSim: 0, wrSimAcaoNao: 0, wrNaoAcaoSim: 0, wrNaoAcaoNao: 0, peso: somarProblems ? "soma da col. F" : "linhas" };
  var colSev = _colunaSevBaseAlertas_(cab, linhas), colTurno = _colunaTurnoBaseAlertas_(cab, linhas, cfg);
  r.colunaSev = colSev === -1 ? "" : _letraColuna8020_(colSev);
  r.colunaTurno = colTurno === -1 ? "" : _letraColuna8020_(colTurno);
  linhas.forEach(function (l) {
    var p = somarProblems ? converterNumeroGraficoAlertas(l[COL_QTD_PROBLEMS_ALERTAS_]) : 1;
    if (colSev !== -1) { var s = _sevPromovido_(l[colSev]); if (s === "0") r.sev0 += p; else if (s === "1") r.sev1 += p; else if (s === "3") r.sev3 += p; }
    if (colTurno !== -1) { var t = _turnoAlertas_(l[colTurno]); if (t === "DIA") r.dia += p; else if (t === "NOITE") r.noite += p; }
    var acao = _simNaoAlertas(l[COL_ACAO_TECNICA_ALERTAS_]), war = _simNaoAlertas(l[COL_WAR_ROOM_ALERTAS_]);
    if (acao === "SIM") r.sim += p; else if (acao === "NAO") r.nao += p;
    if (war === "SIM" && acao === "SIM") r.wrSimAcaoSim += p;
    else if (war === "SIM" && acao === "NAO") r.wrSimAcaoNao += p;
    else if (war === "NAO" && acao === "SIM") r.wrNaoAcaoSim += p;
    else if (war === "NAO" && acao === "NAO") r.wrNaoAcaoNao += p;
  });
  return r;
}

// Alertas Gerais (linhas) → Promovidos a IC e Intervenção
function _indicadoresAlertasDoMes_() {
  var base = _baseAlertasDoMes_(obterConfig().ABA_BASE_ALERTAS);
  if (!base.indicadores) base.indicadores = _contarIndicadoresAlertas_(base.cabecalho, base.linhas, obterConfig(), false);
  return base;
}
// Alertas Consolidado (soma da col. F, como o Resumo) → Dia x Noite e War Room
function _indicadoresConsolidadoDoMes_() {
  var base = _baseAlertasDoMes_(obterConfig().ABA_CONSOLIDADO_ALERTAS);
  if (!base.indicadores) base.indicadores = _contarIndicadoresAlertas_(base.cabecalho, base.linhas, obterConfig(), true);
  return base;
}

// Gestões por Período (Dia x Noite) do mês — mesma conta de C7:C9 do Resumo, só com as linhas do mês
function obterAlertasPorPeriodo_() {
  try {
    var base = _indicadoresConsolidadoDoMes_(), ind = base.indicadores;
    if (!ind.colunaTurno) throw new Error("Não achei a coluna Dia/Noite na aba '" + base.aba + "'. Preencha COLUNA_TURNO_BASE_ALERTAS em Config.js ou rode diagnosticarGestaoAlertas().");
    var total = ind.dia + ind.noite;
    if (!total) throw new Error("Nenhuma linha com Dia/Noite em " + rotuloMes_(obterConfig().MES_CHAVE) + " na aba '" + base.aba + "'.");
    // Por dia (gráfico único "Alertas por Dia", 25/11/2026): a mesma soma da col. F, separada pela data da linha.
    // Rótulo "dd/MM/yyyy", igual ao da evolução (aba Gestão de Alertas da Daily), para o navegador juntar as duas.
    var colTurno = _colunaTurnoBaseAlertas_(base.cabecalho, base.linhas, obterConfig()), somaDia = {}, datas = [];
    base.linhas.forEach(function (l) {
      var d = converterDataGraficoAlertas(l[base.indiceData]), t = _turnoAlertas_(l[colTurno]);
      if (!d || !t) return;
      var rotulo = formatarDataGraficoAlertas(d);
      if (!somaDia[rotulo]) { somaDia[rotulo] = { quando: d.getTime(), dia: 0, noite: 0 }; datas.push(rotulo); }
      somaDia[rotulo][t === "DIA" ? "dia" : "noite"] += converterNumeroGraficoAlertas(l[COL_QTD_PROBLEMS_ALERTAS_]);
    });
    var porDia = datas.sort(function (x, y) { return somaDia[x].quando - somaDia[y].quando; })
                      .map(function (r) { return [r, somaDia[r].dia, somaDia[r].noite]; });
    return { sucesso: true, volumeDia: ind.dia, volumeNoite: ind.noite, total: total, dia: ind.dia / total * 100, noite: ind.noite / total * 100,
             porDia: porDia, aba: base.aba + " (soma da col. F por col. " + ind.colunaTurno + ", mês pela col. " + base.colunaData + ")" };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Promovidos a IC: CONTAGEM DE LINHAS da base de alertas (Registro de Gestão de Alertas › aba Alertas Gerais —
// Config.js ABA_BASE_ALERTAS) por severidade. Antes lia C13:C15 do Resumo de Indicadores, que somava os problems.
// A coluna de severidade é achada pelo cabeçalho (contém "SEV", "SEVERIDADE" ou "PROMOVIDO"); sem cabeçalho,
// é a coluna com mais células "SEV 0/1/3". Cada linha com SEV 0, SEV 1 ou SEV 3 conta 1.
// O % de cada severidade é calculado pelo gráfico (volume ÷ soma). Falha aqui não derruba a página.
function _sevPromovido_(valor) {
  var m = _normalizarTextoInc(valor).replace(/[\s\-_]/g, "").match(/^SEV([013])$/);
  return m ? m[1] : null;
}
function obterPromovidosIC_() {
  try {
    var base = _indicadoresAlertasDoMes_(), ind = base.indicadores;
    if (!ind.colunaSev) throw new Error("Não achei a coluna de severidade (SEV 0/1/3) na aba '" + base.aba + "'.");
    var total = ind.sev0 + ind.sev1 + ind.sev3;
    return { sucesso: true, sev0: ind.sev0, sev1: ind.sev1, sev3: ind.sev3, total: total, linhas: total,
             aba: base.aba, coluna: ind.colunaSev, colunaData: base.colunaData };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Conferência pelo editor: Promovidos a IC (contagem de linhas por severidade)
function testarPromovidosIC(mes) {
  if (mes) definirMesPainel_(mes);
  var r = obterPromovidosIC_();
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  Logger.log("Aba " + r.aba + " · coluna da severidade: " + r.coluna + " → SEV 0: " + r.sev0 + " · SEV 1: " + r.sev1 +
             " · SEV 3: " + r.sev3 + " · SEV 0 + 1: " + (r.sev0 + r.sev1) + " · total: " + r.total);
}

// Cenários de War Room x Ação Técnica: mesma planilha/aba do Dia x Noite (Resumo de Indicadores)
//   Impactos evitados: C20 = com War Room e Ação Técnica
//   Gestões de alertas: C25 = com War Room sem Ação Técnica · C26 = com Ação Técnica sem War Room · C27 = sem Ação Técnica ou War Room
function obterCenariosWarRoom_() {
  try {
    // Mesma conta de C20 e C25:C27 do Resumo (soma da col. F na Alertas Consolidado por Y x W), só com as linhas do mês.
    var base = _indicadoresConsolidadoDoMes_(), ind = base.indicadores;
    var cenarios = [
      { nome: "Alertas com War Room sem Ação Técnica", valor: ind.wrSimAcaoNao, celula: "Y Sim · W Não" },
      { nome: "Alertas com Ação Técnica sem War Room", valor: ind.wrNaoAcaoSim, celula: "W Sim · Y Não" },
      { nome: "Alertas sem Ação Técnica ou War Room",  valor: ind.wrNaoAcaoNao, celula: "W Não · Y Não" }
    ];
    var impactos = [{ nome: "Alertas com War Room e Ação Técnica", valor: ind.wrSimAcaoSim, celula: "W Sim · Y Sim" }];
    return { sucesso: true, cenarios: cenarios, impactos: impactos, total: cenarios.reduce(function (s, c) { return s + c.valor; }, 0), aba: base.aba };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Houve Intervenção Técnica?: planilha Registro de Gestão de Alertas (Config.js → ID_PLANILHA_BASE_ALERTAS),
// aba Alertas Gerais, col. W. Conta SÓ as células "Sim" e "Não" (sem diferenciar maiúscula/acento);
// vazio e qualquer outro texto ficam de fora. Falha aqui não derruba a página.
function _simNaoAlertas(valor) {
  var n = _normalizarTextoInc(valor);
  if (n === "SIM") return "SIM";
  if (n === "NAO") return "NAO";
  return "";
}
function obterIndicadoresBaseAlertas_() {
  try {
    // Col. W só nas linhas do mês (filtro pela coluna de data da Alertas Gerais)
    var base = _indicadoresAlertasDoMes_(), ind = base.indicadores;
    var intervencao = { sim: ind.sim, nao: ind.nao, coluna: "W", titulo: String(base.cabecalhoExibido[COL_ACAO_TECNICA_ALERTAS_] || "") };
    return { sucesso: true, intervencao: intervencao, aba: base.aba, planilha: base.planilha };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Diagnóstico (SÓ LEITURA) do Registro de Gestão de Alertas, para montar o filtro por mês.
// Rode no editor e cole o log. Mostra:
//   1) Alertas Gerais: cabeçalho com a letra de cada coluna, 2 linhas de exemplo e, para cada coluna com datas,
//      quantas linhas caem em cada mês (yyyy-MM) — é por ela que o filtro vai separar outubro de novembro.
//   2) Resumo de Indicadores: valor e FÓRMULA de cada célula preenchida em A1:H40 (C7:D9, C20, C25:C27...).
function diagnosticarGestaoAlertas() {
  var id = FONTES_POR_MES["2026-10"].ID_PLANILHA_GESTAO_ALERTAS, cfg = CONFIG_PADRAO;
  var planilha = SpreadsheetApp.openById(id), fuso = planilha.getSpreadsheetTimeZone();
  Logger.log("Planilha: " + planilha.getName() + " · abas: " + planilha.getSheets().map(function (a) { return a.getName(); }).join(" | "));

  var base = obterAbaFlexivel(planilha, cfg.ABA_BASE_ALERTAS);
  if (!base) Logger.log("Aba '" + cfg.ABA_BASE_ALERTAS + "' não encontrada.");
  else {
    var ul = base.getLastRow(), uc = base.getLastColumn();
    var dados = base.getRange(1, 1, ul, uc).getValues(), exib = base.getRange(1, 1, Math.min(ul, 3), uc).getDisplayValues();
    Logger.log("=== " + base.getName() + ": " + (ul - 1) + " linhas, " + uc + " colunas ===");
    Logger.log("Cabeçalho: " + dados[0].map(function (h, c) { return _letraColuna8020_(c) + "=" + h; }).join(" · "));
    for (var e = 1; e < exib.length; e++) Logger.log("Linha " + (e + 1) + ": " + exib[e].map(function (v, c) { return _letraColuna8020_(c) + "=" + v; }).join(" · "));
    for (var c = 0; c < uc; c++) {
      var porMes = {}, comData = 0;
      for (var l = 1; l < dados.length; l++) {
        var v = dados[l][c], d = v instanceof Date ? v : converterDataGraficoAlertas(v);
        if (!d || isNaN(d.getTime())) continue;
        comData++;
        var k = Utilities.formatDate(d, fuso, "yyyy-MM");
        porMes[k] = (porMes[k] || 0) + 1;
      }
      if (comData >= (dados.length - 1) * 0.3) {
        Logger.log("Coluna de data? " + _letraColuna8020_(c) + " (" + dados[0][c] + "): " + comData + " de " + (dados.length - 1) + " linhas · por mês: " +
          Object.keys(porMes).sort().map(function (m) { return m + "=" + porMes[m]; }).join(", "));
      }
    }
  }

  // Conta do painel: todos os meses juntos (deve bater com o Resumo de Indicadores) e mês a mês
  var mostrar = function (rotulo, ind, extra) {
    Logger.log(rotulo + (extra || "") + " → Dia " + ind.dia + " · Noite " + ind.noite + " (col. " + (ind.colunaTurno || "NÃO ACHADA") + ")" +
      " · SEV 0/1/3 " + ind.sev0 + "/" + ind.sev1 + "/" + ind.sev3 + " (col. " + (ind.colunaSev || "NÃO ACHADA") + ")" +
      " · Intervenção W Sim " + ind.sim + " / Não " + ind.nao +
      " · War Room: W+Y Sim (C20) " + ind.wrSimAcaoSim + " · só Y (C25) " + ind.wrSimAcaoNao + " · só W (C26) " + ind.wrNaoAcaoSim + " · nenhum (C27) " + ind.wrNaoAcaoNao);
  };
  // Consolidado com TODAS as linhas tem que bater com o Resumo: C7/C8 (Dia/Noite) e C20, C25, C26, C27 (War Room)
  var consol = obterAbaFlexivel(planilha, cfg.ABA_CONSOLIDADO_ALERTAS);
  if (consol) {
    var tudoC = consol.getRange(1, 1, consol.getLastRow(), consol.getLastColumn()).getValues();
    Logger.log("=== " + consol.getName() + ": cabeçalho F=" + tudoC[0][5] + " · H=" + tudoC[0][7] + " · M=" + tudoC[0][12] + " · W=" + tudoC[0][22] + " · Y=" + tudoC[0][24]);
    mostrar("=== Consolidado (soma col. F) · TODAS as linhas [comparar com C7, C8, C20, C25:C27]", _contarIndicadoresAlertas_(tudoC[0], tudoC.slice(1), obterConfig(), true));
  } else Logger.log("Aba '" + cfg.ABA_CONSOLIDADO_ALERTAS + "' não encontrada.");
  mesesDisponiveis().forEach(function (m) {
    definirMesPainel_(m);
    try {
      var bc = _indicadoresConsolidadoDoMes_();
      mostrar("=== Painel · " + rotuloMes_(m) + " · Dia x Noite e War Room (" + bc.aba + ", soma col. F)", bc.indicadores,
        " (mês pela col. " + bc.colunaData + ": " + bc.linhas.length + " linhas no mês, " + bc.foraDoMes + " de outros meses, " + bc.semData + " sem data)");
      var bg = _indicadoresAlertasDoMes_();
      mostrar("=== Painel · " + rotuloMes_(m) + " · Promovidos e Intervenção (" + bg.aba + ", linhas)", bg.indicadores,
        " (mês pela col. " + bg.colunaData + ": " + bg.linhas.length + " linhas no mês, " + bg.foraDoMes + " de outros meses, " + bg.semData + " sem data)");
    } catch (err) { Logger.log("=== " + rotuloMes_(m) + ": " + err.message); }
  });

  var resumo = obterAbaFlexivel(planilha, cfg.ABA_RESUMO_ALERTAS);
  if (!resumo) { Logger.log("Aba '" + cfg.ABA_RESUMO_ALERTAS + "' não encontrada."); return; }
  var faixa = resumo.getRange("A1:H40"), val = faixa.getDisplayValues(), form = faixa.getFormulas();
  Logger.log("=== " + resumo.getName() + " (A1:H40, só células preenchidas) ===");
  for (var r = 0; r < 40; r++) {
    var partes = [];
    for (var k2 = 0; k2 < 8; k2++) {
      if (val[r][k2] === "" && form[r][k2] === "") continue;
      partes.push(_letraColuna8020_(k2) + (r + 1) + "=" + val[r][k2] + (form[r][k2] ? "  [" + form[r][k2] + "]" : ""));
    }
    if (partes.length) Logger.log(partes.join(" · "));
  }
}

// Conferência pelo editor: mostra no log a contagem de Sim e Não da col. W
function testarIndicadoresBaseAlertas() {
  var r = obterIndicadoresBaseAlertas_();
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  Logger.log("Planilha: " + r.planilha + " · aba: " + r.aba);
  Logger.log("W1 = \"" + r.intervencao.titulo + "\" → Sim: " + r.intervencao.sim + " · Não: " + r.intervencao.nao + " · Total: " + (r.intervencao.sim + r.intervencao.nao));
}

// ===================================================================================
// ANÁLISE DE TEMPO — planilha Análise de tempos (Config.js → ID_PLANILHA_ANALISE_TEMPO),
// aba ABA_ANALISE_TEMPO (o nome tem o mês: trocar todo mês). Todos os tempos são a
// MEDIANA do tempo entre a resposta de acionamento e o marco zero.
//
// As tabelas dinâmicas da aba crescem e mudam de ordem de um mês para o outro, então NÃO há célula
// fixa: cada valor é procurado pelo NOME escrito na própria aba (_mapearAnaliseTempo_):
//   Geral      → "Total geral" da tabela mais à esquerda (por analista)
//   SEV 0/1/3  → tabela com cabeçalho "Severidade" cujo título ao lado começa com "MEDIAN" (linha do SEV)
//   Contagem   → tabela com cabeçalho "Severidade" cujo título ao lado começa com "COUNT"
//   Turnos     → tabela com cabeçalho "Turno" (linha com o nome do turno)
//   Negócio    → tabela de origem MEDIAN (a que tem SEV 0, 1 e 3) › coluna "Não"
//   Tecnologia → a mesma tabela › coluna "Sim"
// Valor não encontrado aparece como "--" (e a célula como "não encontrado"). testarAnaliseTempo() mostra
// no log onde cada valor foi achado.
// O texto exibido é o da planilha (getDisplayValue); os minutos servem só para a altura das colunas.
// ===================================================================================
var ANALISE_TEMPO_ITENS_ = {
  geral:      ["Geral"],
  sev:        ["SEV 0", "SEV 1", "SEV 3"],
  contagem:   ["SEV 0", "SEV 1", "SEV 3"],
  turnos:     ["Turno A - Noite", "Turno A - Dia", "Turno B - Dia", "Turno B - Noite"],
  negocio:    ["SEV 0", "SEV 1", "SEV 3"],
  tecnologia: ["SEV 0", "SEV 1", "SEV 3"]
};

function _chaveTempo_(v) { return _normalizarTextoInc(v).replace(/\s+/g, ""); }
function _a1Tempo_(lin, col) { // índices 0-based → "A1"
  var letras = "", n = col + 1;
  while (n > 0) { var r = (n - 1) % 26; letras = String.fromCharCode(65 + r) + letras; n = Math.floor((n - 1) / 26); }
  return letras + (lin + 1);
}

// Procura as tabelas da aba pelos rótulos e devolve, para cada grupo, { nomeDoItem: [linha, coluna] } (0-based)
function _mapearAnaliseTempo_(exibidos) {
  var nl = exibidos.length, nc = nl ? exibidos[0].length : 0;
  var txt = function (l, c) { return l >= 0 && l < nl && c >= 0 && c < nc ? _chaveTempo_(exibidos[l][c]) : ""; };
  var mapa = { geral: {}, sev: {}, contagem: {}, turnos: {}, negocio: {}, tecnologia: {} };

  // Linhas de uma tabela: abaixo do cabeçalho, na mesma coluna, até "Total geral" (inclusive) ou 20 linhas
  var linhasAbaixo = function (l0, c) {
    var itens = {};
    for (var l = l0 + 1; l < Math.min(nl, l0 + 21); l++) {
      var k = txt(l, c);
      if (k === "SEVERIDADE" || k === "TURNO") break;
      if (k) itens[k] = l;
      if (k === "TOTALGERAL") break;
    }
    return itens;
  };

  var melhorOrigem = null; // tabela de origem (MEDIAN) com mais severidades
  for (var l = 0; l < nl; l++) {
    for (var c = 0; c < nc; c++) {
      var k = txt(l, c);
      if (k !== "SEVERIDADE" && k !== "TURNO") continue;
      var itens = linhasAbaixo(l, c);
      var tituloLado = txt(l, c + 1);
      // Colunas de origem na mesma linha do cabeçalho ("Não" / "Sim") → tabela de origem; o título fica na linha de cima
      var colNao = -1, colSim = -1;
      for (var x = c + 1; x < Math.min(nc, c + 10); x++) {
        var h = txt(l, x);
        if (h === "SIM") colSim = x;
        else if (h === "NAO" || (h === "NO" && colNao < 0)) colNao = x; // com "Não" e "No" (digitado) na tabela, vale "Não"
      }
      if (k === "SEVERIDADE" && (colSim >= 0 || colNao >= 0)) {
        var titulo = txt(l - 1, c) + txt(l - 2, c) + txt(l - 1, c - 1);
        if (titulo.indexOf("MEDIAN") === -1) continue; // a de COUNT fica de fora
        var qtd = ["SEV0", "SEV1", "SEV3"].filter(function (s) { return itens[s] !== undefined; }).length;
        if (!melhorOrigem || qtd > melhorOrigem.qtd) melhorOrigem = { qtd: qtd, itens: itens, colNao: colNao, colSim: colSim };
        continue;
      }
      // Tabela vertical: o valor fica na coluna ao lado; o título (MEDIAN / COUNT) está nessa coluna, no cabeçalho
      if (k === "TURNO" && tituloLado.indexOf("MEDIAN") === 0) {
        Object.keys(itens).forEach(function (n) { mapa.turnos[n] = [itens[n], c + 1]; });
      } else if (k === "SEVERIDADE" && tituloLado.indexOf("MEDIAN") === 0 && !Object.keys(mapa.sev).length) {
        Object.keys(itens).forEach(function (n) { mapa.sev[n] = [itens[n], c + 1]; });
      } else if (k === "SEVERIDADE" && tituloLado.indexOf("COUNT") === 0 && !Object.keys(mapa.contagem).length) {
        Object.keys(itens).forEach(function (n) { mapa.contagem[n] = [itens[n], c + 1]; });
      }
    }
  }
  if (melhorOrigem) Object.keys(melhorOrigem.itens).forEach(function (n) {
    if (melhorOrigem.colNao >= 0) mapa.negocio[n] = [melhorOrigem.itens[n], melhorOrigem.colNao];
    if (melhorOrigem.colSim >= 0) mapa.tecnologia[n] = [melhorOrigem.itens[n], melhorOrigem.colSim];
  });

  // Geral: "Total geral" da tabela mais à esquerda (por analista), valor na coluna ao lado.
  // Reserva: o Total geral da tabela de severidade (é a mesma mediana geral).
  var geral = null;
  for (var cc = 0; cc < nc && !geral; cc++) {
    for (var ll = 0; ll < nl; ll++) if (txt(ll, cc) === "TOTALGERAL") { geral = [ll, cc + 1]; break; }
  }
  if (!geral && mapa.sev.TOTALGERAL) geral = mapa.sev.TOTALGERAL;
  if (geral) mapa.geral.GERAL = geral;
  return mapa;
}

// Duração → minutos. Lê primeiro o texto exibido ("00:12:34", "1:05", "-0:03:10"); sem texto de hora,
// usa o número (fração de dia do Sheets). Não usa o Date da célula: datas de 1899 têm fuso histórico
// (LMT) e o cálculo sairia alguns minutos errado.
function _minutosDuracaoTempo(valor, exibido) {
  var m = String(exibido || "").trim().match(/^(-?)(\d+):(\d{2})(?::(\d{2}))?/);
  if (m) {
    var min = parseInt(m[2], 10) * 60 + parseInt(m[3], 10) + (m[4] ? parseInt(m[4], 10) / 60 : 0);
    return m[1] === "-" ? -min : min;
  }
  if (typeof valor === "number") return valor * 1440;
  return null;
}

function obterDadosAnaliseTempo() {
  try {
    var cfg = obterConfig();
    var nomeAbaTempo = exigirFonte_("ABA_ANALISE_TEMPO"); // aba do mês (FONTES_POR_MES); aceita "Nome 1 | Nome 2"
    var planilhaTempo = SpreadsheetApp.openById(cfg.ID_PLANILHA_ANALISE_TEMPO), aba = null;
    nomeAbaTempo.split("|").map(function (n) { return n.trim(); }).filter(Boolean).some(function (n) { aba = obterAbaFlexivel(planilhaTempo, n); return !!aba; });
    if (!aba) throw new Error("A aba '" + nomeAbaTempo + "' não foi encontrada na planilha Análise de tempos. O nome da aba muda todo mês: confira ABA_ANALISE_TEMPO em FONTES_POR_MES (Config.js).");
    // Uma leitura só (até 80 linhas x 30 colunas) e os valores procurados pelos rótulos
    var faixa = aba.getRange(1, 1, Math.max(1, Math.min(aba.getLastRow(), 80)), Math.max(1, Math.min(aba.getLastColumn(), 30)));
    var valores = faixa.getValues(), exibidos = faixa.getDisplayValues();
    var mapa = _mapearAnaliseTempo_(exibidos);
    var resultado = { sucesso: true, aba: aba.getName(), naoEncontrados: [] };
    Object.keys(ANALISE_TEMPO_ITENS_).forEach(function (grupo) {
      resultado[grupo] = ANALISE_TEMPO_ITENS_[grupo].map(function (nome) {
        var pos = mapa[grupo][_chaveTempo_(nome)];
        if (!pos) {
          resultado.naoEncontrados.push(grupo + " › " + nome);
          var vazio = { nome: nome, celula: "não encontrado", texto: "--" };
          if (grupo === "contagem") vazio.valor = 0; else vazio.minutos = null;
          return vazio;
        }
        var valor = valores[pos[0]][pos[1]], texto = exibidos[pos[0]][pos[1]];
        var base = { nome: nome, celula: _a1Tempo_(pos[0], pos[1]), texto: String(texto || "").trim() || "--" };
        if (grupo === "contagem") base.valor = converterNumeroGraficoAlertas(valor);
        else base.minutos = _minutosDuracaoTempo(valor, texto);
        return base;
      });
    });
    // Aba sem a tabela "Turno": a mediana sai da coluna Turno da aba de lançamentos do mês ("Análise Dez26 acionamento" → "Dez26")
    if (!Object.keys(mapa.turnos).length) _turnosDosLancamentos_(planilhaTempo, aba.getName(), resultado);
    if (resultado.naoEncontrados.length) console.warn("Análise de Tempo — não encontrados na aba " + aba.getName() + ": " + resultado.naoEncontrados.join(", "));
    return resultado;
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Mediana por turno calculada linha a linha (colunas "Turno" e "TEMPO ENTRE RESPOSTA DE ACIONAMENTO E MARCO ZERO")
function _turnosDosLancamentos_(planilha, nomeAnalise, resultado) {
  var m = String(nomeAnalise).match(/^An[áa]lise\s+(\S+)/i), aba = m ? planilha.getSheetByName(m[1]) : null;
  if (!aba || aba.getLastRow() < 2) return;
  var v = aba.getRange(1, 1, aba.getLastRow(), aba.getLastColumn()).getDisplayValues();
  var cab = v[0].map(_chaveTempo_);
  var cTurno = cab.indexOf("TURNO"), cTempo = cab.indexOf(_chaveTempo_("TEMPO ENTRE RESPOSTA DE ACIONAMENTO E MARCO ZERO"));
  if (cTurno < 0 || cTempo < 0) return;
  var porTurno = {};
  v.slice(1).forEach(function (l) {
    var min = _minutosDuracaoTempo(null, l[cTempo]), k = _chaveTempo_(l[cTurno]);
    if (min === null || min < 0 || !k) return;
    (porTurno[k] = porTurno[k] || []).push(min);
  });
  resultado.turnos = resultado.turnos.map(function (item) {
    var x = porTurno[_chaveTempo_(item.nome)];
    if (!x) return item;
    x.sort(function (a, b) { return a - b; });
    var meio = Math.floor(x.length / 2), med = x.length % 2 ? x[meio] : (x[meio - 1] + x[meio]) / 2;
    var seg = Math.round(med * 60), dois = function (n) { return (n < 10 ? "0" : "") + n; };
    var i = resultado.naoEncontrados.indexOf("turnos › " + item.nome);
    if (i >= 0) resultado.naoEncontrados.splice(i, 1);
    return { nome: item.nome, celula: aba.getName() + " (col. Turno, " + x.length + " linhas)", minutos: med,
             texto: dois(Math.floor(seg / 3600)) + ":" + dois(Math.floor(seg / 60) % 60) + ":" + dois(seg % 60) };
  });
}

// Conferência pelo editor: mostra no log cada célula lida pela Análise de Tempo
function testarAnaliseTempo(mes) {
  definirMesPainel_(mes || "2026-11");
  var r = obterDadosAnaliseTempo();
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  Logger.log("Aba: " + r.aba + (r.naoEncontrados.length ? " · NÃO ENCONTRADOS: " + r.naoEncontrados.join(", ") : " · todos os valores encontrados"));
  Object.keys(ANALISE_TEMPO_ITENS_).forEach(function (grupo) {
    r[grupo].forEach(function (i) {
      Logger.log(grupo + " · " + i.nome + " (" + i.celula + "): " + i.texto + (i.minutos !== undefined ? " → " + (i.minutos === null ? "sem tempo" : i.minutos.toFixed(1) + " min") : ""));
    });
  });
}

// Conferência pelo editor: mostra no log os totais usados na Assertividade
function testarAssertividadeAlertas() {
  var aba = obterAbaFlexivel(obterPlanilhaAlvo(), "Gestão de Alertas");
  if (!aba) { Logger.log("Aba 'Gestão de Alertas' não encontrada."); return; }
  var a = calcularAssertividadeAlertas_(aba);
  Logger.log("Linhas de dia somadas: " + a.linhas);
  Logger.log("Total de Alertas (col. C): " + a.alertas);
  Logger.log("Total de Gestão (col. D): " + a.gestao);
  Logger.log("Assertividade (Gestão ÷ Alertas): " + (a.percentual === null ? "sem alertas" : a.percentual.toFixed(2) + "%"));
}

function obterDadosAlertas() {
  try {
    var planilha = obterPlanilhaAlvo();
    var aba = obterAbaFlexivel(planilha, "Gestão de Alertas");
    if (!aba) throw new Error("A aba 'Gestão de Alertas' não foi encontrada.");

    var dadosEvolucao = aba.getRange("A2:D32").getValues();
    var evolucao = [["Data", "Alertas", "Gestão"]];
    var pontosEvolucao = [];
    var hoje = new Date();
    hoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());

    for (var i = 0; i < dadosEvolucao.length; i++) {
      var dataBruta = dadosEvolucao[i][0];
      var quantidadeAlertas = dadosEvolucao[i][2];
      var quantidadeGestao = dadosEvolucao[i][3];
      var dataNormalizada = converterDataGraficoAlertas(dataBruta);
      if (!dataNormalizada || dataNormalizada.getTime() > hoje.getTime()) continue;

      var alertasNumero = converterNumeroGraficoAlertas(quantidadeAlertas);
      var gestaoNumero = converterNumeroGraficoAlertas(quantidadeGestao);
      if (alertasNumero === 0 && gestaoNumero === 0) continue;

      pontosEvolucao.push({ data: dataNormalizada, linha: [formatarDataGraficoAlertas(dataNormalizada), alertasNumero, gestaoNumero] });
    }

    pontosEvolucao.sort(function (a, b) { return a.data.getTime() - b.data.getTime(); });
    for (var p = 0; p < pontosEvolucao.length; p++) evolucao.push(pontosEvolucao[p].linha);

    var valoresExibidos = aba.getDataRange().getDisplayValues();
    var linhasBrutas = [];
    for (var l = 1; l < valoresExibidos.length; l++) {
      var linhaTabela = valoresExibidos[l];
      if (!linhaTabela.some(function (v) { return v !== ""; })) continue;
      // Dias do futuro (data na coluna A depois de hoje) ficam fora: a tabela mostra só até hoje.
      // A coluna A vem exibida como "dd/MM" (sem ano) — o ano é o do período do painel.
      // Linhas sem data (ex.: "CONSOLIDADO") continuam.
      var dataLinha = converterDataGraficoAlertas(linhaTabela[0]);
      var diaMes = !dataLinha && /^(\d{1,2})\/(\d{1,2})$/.exec(String(linhaTabela[0]).trim());
      if (diaMes) dataLinha = new Date(obterPeriodo().ano, parseInt(diaMes[2], 10) - 1, parseInt(diaMes[1], 10));
      if (dataLinha && dataLinha.getTime() > hoje.getTime()) continue;
      linhasBrutas.push(linhaTabela);
    }
    // Colunas que não entram na tabela, pelo título (sem acento/maiúsculas)
    var normalizarTitulo = function (t) { return String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase(); };
    var COLUNAS_OCULTAS = ["ALERTAS SEM GESTAO"];
    // Só as colunas com algum dado: colunas em branco (mesmo que tenham título) saem da tabela
    var colunasComDado = [];
    var larguraTabela = valoresExibidos.length ? valoresExibidos[0].length : 0;
    for (var c = 0; c < larguraTabela; c++) {
      if (COLUNAS_OCULTAS.indexOf(normalizarTitulo(valoresExibidos[0][c])) !== -1) continue;
      if (linhasBrutas.some(function (lt) { return String(lt[c]).trim() !== ""; })) colunasComDado.push(c);
    }
    var recortarColunas = function (lt) { return colunasComDado.map(function (c) { return lt[c]; }); };
    var cabecalhos = valoresExibidos.length ? recortarColunas(valoresExibidos[0]) : [];
    var linhas = linhasBrutas.map(recortarColunas);

    // Totais do mês: Alertas = soma da col. C e Gestão = soma da col. D (linhas de dia, sem a linha de total)
    var assertividade = calcularAssertividadeAlertas_(aba);

    return { sucesso: true, total: assertividade.alertas, totalGestao: assertividade.gestao, evolucao: evolucao, assertividade: assertividade, porPeriodo: obterAlertasPorPeriodo_(), promovidosIC: obterPromovidosIC_(), baseAlertas: obterIndicadoresBaseAlertas_(), cenariosWarRoom: obterCenariosWarRoom_(), distribuicoes: obterDistribuicoesAlertas_(), cabecalhos: cabecalhos, linhas: linhas, aba: aba.getName(), coluna: "C" };
  } catch (erro) {
    return { sucesso: false, total: 0, totalGestao: 0, evolucao: [["Data", "Alertas", "Gestão"]], cabecalhos: [], linhas: [], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

function normalizarTextoEcab(valor) {
  return valor ? valor.toString().trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "") : "";
}

// "dd/mm/aaaa", "dd/mm/aaaa hh:mm" ou "dd/mm" (sem ano usa o ano do período) → Date; senão null
function _dataEcab_(texto, anoPadrao) {
  var m = String(texto || "").match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  var ano = m[3] ? Number(m[3].length === 2 ? "20" + m[3] : m[3]) : anoPadrao;
  var d = new Date(ano, Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) || d.getDate() !== Number(m[1]) ? null : d;
}

// ECABs por dia (Correção e Melhoria). Devolve { tabela: [["Data","Correção","Melhoria"], ...], coluna: "B" }.
// Num mês só, todos os dias do mês aparecem (zerados quando não há ECAB).
function _ecabPorDia_(cabecalho, linhas) {
  var periodo = obterPeriodo(), anoPadrao = periodo.inicio.getFullYear();
  var cheia = function (j) { return linhas.filter(function (l) { return String(l[j] || "").trim() !== ""; }); };
  var ehColunaData = function (j) {
    var c = cheia(j);
    return c.length && c.filter(function (l) { return _dataEcab_(l[j], anoPadrao); }).length / c.length >= 0.7;
  };
  var coluna = -1;
  for (var j = 0; j < cabecalho.length && coluna < 0; j++) {
    if (/data|dia|abertura|date/i.test(String(cabecalho[j])) && ehColunaData(j)) coluna = j;
  }
  for (var k = 0; k < cabecalho.length && coluna < 0; k++) if (k !== 3 && ehColunaData(k)) coluna = k;
  var tabela = [["Data", "Correção", "Melhoria"]];
  if (coluna < 0) return { tabela: tabela, coluna: "" };

  var porDia = {};
  var chave = function (d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd"); };
  linhas.forEach(function (l) {
    var d = _dataEcab_(l[coluna], anoPadrao);
    if (!d || d < periodo.inicio || d >= periodo.fim) return;
    var k = chave(d), tipo = normalizarTextoEcab(l[3]);
    porDia[k] = porDia[k] || { c: 0, m: 0 };
    if (tipo === "CORRECAO") porDia[k].c++;
    else if (tipo === "MELHORIA") porDia[k].m++;
  });
  var rotulo = function (k) { return k.slice(8, 10) + "/" + k.slice(5, 7); };
  if (!ehConsolidado_(mesAtualPainel_())) {
    for (var d = new Date(periodo.inicio); d < periodo.fim; d.setDate(d.getDate() + 1)) {
      var kd = chave(d), v = porDia[kd] || { c: 0, m: 0 };
      tabela.push([rotulo(kd), v.c, v.m]);
    }
  } else {
    Object.keys(porDia).sort().forEach(function (kd) { tabela.push([rotulo(kd), porDia[kd].c, porDia[kd].m]); });
  }
  return { tabela: tabela, coluna: coluna < 26 ? String.fromCharCode(65 + coluna) : String(coluna + 1) };
}

// Oferta de Serviço de cada ECAB (04/12/2026, card CDES-3927). Ordem de busca, linha a linha:
//   1. a coluna da aba ECABs cujo cabeçalho tem "Oferta" (o time preenche; achada pelo nome, em qualquer posição);
//   2. a oferta da change na BASE SMs da Cálculos do mês (coluna com "CHG…" → coluna "Oferta de serviço"). A BASE SMs
//      só traz as changes da Torre Técnica, então muitas ECABs não estão lá;
//   3. "Sem oferta".
// Devolve { lista: [oferta de cada linha], fonte: { coluna, daAba, daBase, sem } }.
function _ofertasEcab_(cabecalho, linhas) {
  var jOferta = -1, jChange = -1;
  cabecalho.forEach(function (h, j) {
    var t = normalizarTextoEcab(h);
    if (jOferta < 0 && t.indexOf("OFERTA") !== -1) jOferta = j;
    if (jChange < 0 && t.indexOf("CHANGE") !== -1) jChange = j;
  });
  if (jChange < 0) jChange = 1; // "Nº da Change" fica na col. B
  var precisaBase = linhas.some(function (l) { return jOferta < 0 || String(l[jOferta] || "").trim() === ""; });
  var base = precisaBase ? _ofertaPorChangeBaseSms_() : {};
  var fonte = { coluna: jOferta >= 0 ? _a1Tempo_(0, jOferta).replace(/\d+$/, "") : "", daAba: 0, daBase: 0, sem: 0 };
  var lista = linhas.map(function (l) {
    var v = jOferta >= 0 ? String(l[jOferta] || "").trim() : "";
    if (v) { fonte.daAba++; return v; }
    var chg = String(l[jChange] || "").trim().toUpperCase().match(/CHG\d+/);
    if (chg && base[chg[0]]) { fonte.daBase++; return base[chg[0]]; }
    fonte.sem++;
    return "Sem oferta";
  });
  return { lista: lista, fonte: fonte };
}

// BASE SMs da Cálculos do mês: { "CHG0093835": "Capta/SAP", ... }. Uma change com várias tarefas fica com a
// oferta da primeira tarefa que tiver oferta. Sem a planilha ou a aba: {} (o gráfico mostra "Sem oferta").
function _ofertaPorChangeBaseSms_() {
  try {
    var aba = _obterAbaBaseChange(abrirFonte_("ID_PLANILHA_CHANGES"));
    if (!aba) return {};
    var v = aba.getDataRange().getDisplayValues();
    if (v.length < 2) return {};
    var jOferta = -1, jChange = -1;
    v[0].forEach(function (h, j) { if (jOferta < 0 && normalizarTextoEcab(h).indexOf("OFERTA") !== -1) jOferta = j; });
    // Coluna da change: a primeira com "CHG…" nas primeiras linhas (o cabeçalho é "Número", igual ao da CTASK)
    for (var j = 0; j < v[0].length && jChange < 0; j++) {
      for (var i = 1; i < Math.min(v.length, 30); i++) if (/^CHG\d+$/i.test(String(v[i][j]).trim())) { jChange = j; break; }
    }
    if (jOferta < 0 || jChange < 0) return {};
    var mapa = {};
    for (var k = 1; k < v.length; k++) {
      var chg = String(v[k][jChange]).trim().toUpperCase(), of = String(v[k][jOferta]).trim();
      if (chg && of && !mapa[chg]) mapa[chg] = of;
    }
    return mapa;
  } catch (e) {
    return {};
  }
}

function obterDadosEcab() {
  try {
    var planilha = obterPlanilhaAlvo();
    var aba = obterAbaFlexivel(planilha, "ECABs");
    if (!aba) throw new Error("A aba 'ECABs' não foi encontrada.");

    var valoresExibidos = aba.getDataRange().getDisplayValues();
    var quantidadeCorrecao = 0;
    var quantidadeMelhoria = 0;

    // Tabela principal = da col. A até a última coluna antes do primeiro cabeçalho vazio (linha 1).
    // O que vem depois (o consolidado por tipo no canto direito da aba) não entra na tabela nem nas contagens.
    // Também para num cabeçalho repetido (04/12/2026): se a coluna vazia que separa o consolidado ganhar um nome
    // (ex.: "Oferta de Serviço" em H), o "Tipo" do consolidado (I) repete o da col. D e a tabela acaba ali.
    var cabecalhoAba = valoresExibidos[0] || [];
    var ultimaColuna = 0, cabecalhosVistos = {};
    while (ultimaColuna < cabecalhoAba.length) {
      var nomeCabecalho = normalizarTextoEcab(cabecalhoAba[ultimaColuna]);
      if (!nomeCabecalho || cabecalhosVistos[nomeCabecalho]) break;
      cabecalhosVistos[nomeCabecalho] = true;
      ultimaColuna++;
    }
    if (ultimaColuna < 4) ultimaColuna = cabecalhoAba.length; // proteção: o tipo fica na col. D
    var bloco = valoresExibidos.map(function (l) { return l.slice(0, ultimaColuna); });
    var linhasEcab = bloco.slice(1).filter(function (l) { return l.some(function (v) { return String(v).trim() !== ""; }); });

    // Contagem pela coluna D (tipo)
    linhasEcab.forEach(function (l) {
      var tipoNormalizado = normalizarTextoEcab(l[3]);
      if (tipoNormalizado === "CORRECAO") quantidadeCorrecao++;
      else if (tipoNormalizado === "MELHORIA") quantidadeMelhoria++;
    });

    // Visão diária: coluna de data achada pelo cabeçalho (Data, Dia, Abertura...) ou pela primeira coluna
    // com datas em pelo menos 70% das linhas. Conta Correção e Melhoria por dia.
    var diario = _ecabPorDia_(bloco[0] || [], linhasEcab);

    // Oferta de Serviço de cada linha (gráfico "ECABs por Oferta de Serviço", 04/12/2026). O navegador conta
    // as ofertas das linhas do período, então a lista anda junto com "linhas".
    var ofertas = _ofertasEcab_(bloco[0] || [], linhasEcab);

    return { sucesso: true, correcao: quantidadeCorrecao, melhoria: quantidadeMelhoria, grafico: [["Tipo", "Quantidade"], ["Correção", quantidadeCorrecao], ["Melhoria", quantidadeMelhoria]],
             cabecalhos: bloco[0] || [], linhas: linhasEcab.slice(0, LIMITE_LINHAS_MODAL), totalRegistros: linhasEcab.length,
             ofertaLinhas: ofertas.lista.slice(0, LIMITE_LINHAS_MODAL), ofertaFonte: ofertas.fonte,
             diario: diario.tabela, colunaData: diario.coluna, aba: aba.getName(), coluna: "D" };
  } catch (erro) {
    return { sucesso: false, correcao: 0, melhoria: 0, grafico: [["Tipo", "Quantidade"]], cabecalhos: [], linhas: [], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

function obterDadosSlaPorPrioridade(nomeAba) {
  var planilha = obterPlanilhaAlvo();
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var configuracao = [
    { prioridade: "P1", dentro: "D35", fora: "E35", total: "F35", percentual: "G35" },
    { prioridade: "P2", dentro: "H35", fora: "I35", total: "J35", percentual: "K35" },
    { prioridade: "P3", dentro: "L35", fora: "M35", total: "N35", percentual: "O35" },
    { prioridade: "P4", dentro: "P35", fora: "Q35", total: "R35", percentual: "S35" },
    { prioridade: "P5", dentro: "T35", fora: "U35", total: "V35", percentual: "W35" }
  ];
  return configuracao.map(function (item) {
    var dentro = Number(aba.getRange(item.dentro).getValue()) || 0;
    var fora = Number(aba.getRange(item.fora).getValue()) || 0;
    var total = Number(aba.getRange(item.total).getValue()) || 0;
    var percentualPlanilha = aba.getRange(item.percentual).getValue();
    var percentual = typeof percentualPlanilha === "number" && !isNaN(percentualPlanilha) ? (percentualPlanilha <= 1 ? percentualPlanilha * 100 : percentualPlanilha) : (total > 0 ? (dentro / total) * 100 : 0);
    return { prioridade: item.prioridade, dentro: dentro, fora: fora, total: total, percentual: percentual, semOcorrencias: dentro === 0 && fora === 0 };
  });
}

function obterDadosSlaResolucaoResposta() {
  try {
    var cfg = obterConfig();
    var dadosResolucao = obterDadosSlaPorPrioridade(cfg.ABA_SLA_RESOLUCAO);
    var resolucao = dadosResolucao.map(function (item) { return { prioridade: item.prioridade, prazo: item.prioridade === "P1" ? "45 min" : "Prazo fixo", dentro: item.dentro, fora: item.fora, total: item.total, percentual: item.percentual, semOcorrencias: item.semOcorrencias }; });
    // SLA de Resposta só é lido quando ABA_SLA_RESPOSTA estiver configurada (Config.js / Propriedades do script).
    // Enquanto os dados de resposta não existem, não lê nada — antes a aba repetia os números da Resolução.
    var respostaDisponivel = !!cfg.ABA_SLA_RESPOSTA, resposta = [], aviso = "";
    if (respostaDisponivel) {
      // Daily até set/2026 não tem a aba "SLA Resposta": a Resolução continua e a Resposta fica como "não disponível"
      try {
        resposta = obterDadosSlaPorPrioridade(cfg.ABA_SLA_RESPOSTA).map(function (item) { return { prioridade: item.prioridade, prazo: item.prioridade === "P1" ? "15 min" : "Prazo fixo", dentro: item.dentro, fora: item.fora, total: item.total, percentual: item.percentual, semOcorrencias: item.semOcorrencias }; });
      } catch (eResp) {
        respostaDisponivel = false;
        aviso = "SLA de Resposta: " + (eResp && eResp.message ? eResp.message : String(eResp));
      }
    }
    return { sucesso: true, resolucao: resolucao, resposta: resposta, respostaDisponivel: respostaDisponivel, aviso: aviso };
  } catch (erro) {
    return { sucesso: false, resolucao: [], resposta: [], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// ===== 80x20 =====
// Planilha ID_PLANILHA_8020, aba ABA_8020 (Config.js): A = dia, B = N1, C = N2, D = Total, dias a partir da linha 3.
// Soma B, C e D linha a linha desde a 3 e PARA na linha de total (col. A começando com "Total"): o total da
// planilha nunca entra na soma, esteja ele na linha 24, 25 ou mais abaixo. Linha com a col. A vazia é pulada;
// dia com data depois de hoje fica de fora. % N1 = Total N1 ÷ Total Geral × 100.
//
// Página 80x20 completa (cada bloco em try/catch próprio — um bloco com erro não derruba os outros,
// o erro vai em "avisos" e aparece só no quadro dele):
//   visoes.com / visoes.sem → abas CALCULOS (com / sem massivas): dias N1/N2, turnos, top serviços N2 + torres
//   massivas  → BASE 80X20: massiva = chamado com 2+ filhos (col. R >= 2); relacionados = soma dos filhos; por Nível (col. S)
//   expurgos  → BASE EXPURGOS 80x20, motivos em O:P até a linha "Total"
function obterDados8020() {
  try {
    var cfg = obterConfig();
    var planilha = abrirFonte_("ID_PLANILHA_8020");
    var avisos = [];
    var bloco = function (nome, fn) {
      try { return fn(); } catch (e) { avisos.push(nome + ": " + (e && e.message ? e.message : e)); return null; }
    };
    var com = bloco("Com massivas", function () { return _lerCalculos8020_(planilha, cfg.ABA_8020); });
    if (!com) throw new Error(avisos[0]); // a visão principal é obrigatória
    var sem = bloco("Sem massivas", function () { return _lerCalculos8020_(planilha, cfg.ABA_8020_SEM_MASSIVAS); });
    if (com) com.torres = bloco("Torres (com massivas)", function () { return _lerTorres8020_(planilha, cfg.ABA_8020_TORRE); });
    if (sem) sem.torres = bloco("Torres (sem massivas)", function () { return _lerTorres8020_(planilha, cfg.ABA_8020_TORRE_SEM_MASSIVAS); });
    var base = bloco("BASE 80X20", function () { return _lerBase8020_(planilha, cfg.ABA_8020_BASE); });
    var baseSem = bloco("BASE SEM MASSIVAS", function () { return _lerBase8020_(planilha, cfg.ABA_8020_BASE_SEM_MASSIVAS); });
    // Automação da coluna UC4 do Evolutivo por Torre: BASE 80X20, filtros nas colunas R, Q e O (_automacao8020_)
    var auto = bloco("Automação (BASE 80X20)", function () { return _automacao8020_(planilha, cfg.ABA_8020_BASE); });
    if (auto) { if (com) com.automacao = auto.com; if (sem) sem.automacao = auto.sem; }
    // UC4 com massivas lançada à mão no mês (Config.js › FONTES_POR_MES › UC4_COM_MASSIVAS_8020_MANUAL) tem prioridade
    var uc4Manual = (fontesPorMes_()[cfg.MES_CHAVE] || {}).UC4_COM_MASSIVAS_8020_MANUAL; // Matriz › CFG_FONTES (H:I) ou FONTES_POR_MES
    if (com && uc4Manual) {
      var mn1 = Number(uc4Manual.n1) || 0, mn2 = Number(uc4Manual.n2) || 0;
      com.automacao = { substituiTorre: true, n1: mn1, n2: mn2, outros: 0, total: mn1 + mn2, linhas: 0, manual: true,
                        aba: "valor lançado à mão", coluna: "", regra: "Config.js › UC4_COM_MASSIVAS_8020_MANUAL" };
    }
    // Impacto das massivas: chamados da BASE completa que não estão na BASE sem massivas (por nível)
    if (base && baseSem) {
      base.massivas.impacto = {
        total: base.contagem.total - baseSem.contagem.total,
        n1: base.contagem.n1 - baseSem.contagem.n1,
        n2: base.contagem.n2 - baseSem.contagem.n2,
        baseCom: base.contagem, baseSem: baseSem.contagem
      };
    }
    var expurgos = bloco("Expurgos", function () { return _lerExpurgos8020_(planilha, cfg.ABA_8020_EXPURGOS); });
    // Total de Massivas lançado à mão para o mês (FONTES_POR_MES › MASSIVAS_8020_MANUAL), quando existir
    var massivas = base ? base.massivas : null;
    var manual = (fontesPorMes_()[cfg.MES_CHAVE] || {}).MASSIVAS_8020_MANUAL; // Matriz › CFG_FONTES (F:G) ou FONTES_POR_MES
    if (manual) {
      massivas = massivas || {};
      massivas.n1 = { qtd: manual.n1.qtd, relacionados: manual.n1.relacionados };
      massivas.n2 = { qtd: manual.n2.qtd, relacionados: manual.n2.relacionados };
      massivas.outros = { qtd: 0, relacionados: 0 };
      massivas.manual = true;
    }
    // Campos de cima = visão "com massivas" (compatível com quem já lia n1/n2/total/dias)
    return { sucesso: true, aba: com.aba, cabecalhos: com.cabecalhos, n1: com.n1, n2: com.n2, total: com.total,
             percentualN1: com.percentualN1, dias: com.dias, linhaTotal: com.linhaTotal, ultimaLinhaDia: com.ultimaLinhaDia,
             visoes: { com: com, sem: sem }, massivas: massivas, expurgos: expurgos, avisos: avisos };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

// Procura, nas linhas do bloco, o rótulo "Total..." na 1ª coluna e devolve as linhas ANTES dele (sem vazias)
function _linhasAteTotal8020_(linhas) {
  var saida = [];
  for (var i = 0; i < linhas.length; i++) {
    var rotulo = String(linhas[i][0] || "").trim();
    if (!rotulo) { if (saida.length) break; else continue; }   // vazio depois de dados = fim do bloco
    if (_normalizarTextoInc(rotulo).indexOf("TOTAL") === 0) break;
    saida.push(linhas[i]);
  }
  return saida;
}

// Aba CALCULOS (com ou sem massivas):
//   A:D a partir da linha 3 = dia | N1 | N2 | Total (para na linha "Total")
//   H:I a partir da linha 2 = Serviço | quantidade N2 (para no "Total") → Top 5
//   Bloco de turno: procura em H20:J60 a célula "Turno" e lê Turno | Quantidade | % logo abaixo (até "Total")
function _lerCalculos8020_(planilha, nomeAba) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var ultimaLinha = aba.getLastRow();
    var cabecalhos = aba.getRange(2, 1, 1, 4).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
    if (cabecalhos.some(function (h) { return !h; })) cabecalhos = ["Dia", "N1", "N2", "Total"];
    var dias = [], n1 = 0, n2 = 0, total = 0, linhaTotal = null, ultimaLinhaDia = 2;
    if (ultimaLinha >= 3) {
      var faixa = aba.getRange(3, 1, ultimaLinha - 2, 4);
      var valores = faixa.getValues(), exibidos = faixa.getDisplayValues();
      var hoje = new Date(); hoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
      for (var i = 0; i < exibidos.length; i++) {
        var rotulo = String(exibidos[i][0] || "").trim();
        if (!rotulo) continue;
        if (_normalizarTextoInc(rotulo).indexOf("TOTAL") === 0) { linhaTotal = i + 3; break; } // linha de total: para aqui
        if (valores[i][0] instanceof Date && valores[i][0] > hoje) continue;                   // dia futuro
        var d = { data: _rotuloDiaChange(rotulo) || rotulo, n1: converterNumeroChange(valores[i][1]), n2: converterNumeroChange(valores[i][2]), total: converterNumeroChange(valores[i][3]) };
        n1 += d.n1; n2 += d.n2; total += d.total;
        dias.push(d);
        ultimaLinhaDia = i + 3;
      }
    }
    // Top 5 serviços N2 (H:I)
    var servicos = [];
    if (ultimaLinha >= 2) {
      _linhasAteTotal8020_(aba.getRange(2, 8, Math.min(ultimaLinha - 1, 60), 2).getValues()).forEach(function (l) {
        if (typeof l[1] !== "number") return; // título/cabeçalho do bloco (sem quantidade)
        servicos.push({ nome: String(l[0]).trim(), valor: l[1] });
      });
      servicos.sort(function (a, b) { return b.valor - a.valor; });
    }
    // Turno (Dia / Noite / UC4): acha o cabeçalho "Turno" em H20:J60 (sem passar do tamanho da aba)
    var turnos = [], celulaTurno = "";
    var linhasTurno = Math.max(0, Math.min(41, aba.getMaxRows() - 19));
    var blocoTurno = linhasTurno ? aba.getRange(20, 8, linhasTurno, 3).getValues() : [];
    for (var t = 0; t < blocoTurno.length; t++) {
      if (_normalizarTextoInc(blocoTurno[t][0]) === "TURNO") {
        celulaTurno = "H" + (20 + t);
        _linhasAteTotal8020_(blocoTurno.slice(t + 1)).forEach(function (l) {
          if (l[1] === "" || l[1] === null) return;
          turnos.push({ nome: String(l[0]).trim(), valor: converterNumeroChange(l[1]) });
        });
        break;
      }
    }
    return { aba: aba.getName(), cabecalhos: cabecalhos, n1: n1, n2: n2, total: total,
             percentualN1: total > 0 ? n1 / total * 100 : null, dias: dias, linhaTotal: linhaTotal, ultimaLinhaDia: ultimaLinhaDia,
             servicosN2: servicos.slice(0, 5), totalServicosN2: servicos.reduce(function (s, x) { return s + x.valor; }, 0),
             turnos: turnos, celulaTurno: celulaTurno };
}

// Aba SOLUCAO POR TORRE: acha a linha de cabeçalho com "TORRE" (nas 6 primeiras) e as colunas pelo nome
// (TORRE, TOTAL, N1, N2). Lê até "TOTAL GERAL", que vira o total da tabela.
function _lerTorres8020_(planilha, nomeAba) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var valores = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), Math.max(aba.getLastColumn(), 1)).getValues();
  for (var h = 0; h < Math.min(6, valores.length); h++) {
    var nomes = valores[h].map(function (v) { return _normalizarTextoInc(v); });
    var cTorre = nomes.indexOf("TORRE");
    if (cTorre === -1) continue;
    var cTotal = nomes.indexOf("TOTAL"), cN1 = nomes.indexOf("N1"), cN2 = nomes.indexOf("N2");
    if (cN1 === -1 || cN2 === -1) throw new Error("Cabeçalho da aba '" + nomeAba + "' sem as colunas N1/N2 (linha " + (h + 1) + ").");
    var torres = [], totalGeral = null;
    for (var i = h + 1; i < valores.length; i++) {
      var nome = String(valores[i][cTorre] || "").trim();
      if (!nome) continue;
      var item = { nome: nome, n1: converterNumeroChange(valores[i][cN1]), n2: converterNumeroChange(valores[i][cN2]) };
      item.total = cTotal !== -1 ? converterNumeroChange(valores[i][cTotal]) : item.n1 + item.n2;
      if (_normalizarTextoInc(nome).indexOf("TOTAL") === 0) { totalGeral = item; break; }
      torres.push(item);
    }
    return { aba: aba.getName(), torres: torres, totalGeral: totalGeral, linhaCabecalho: h + 1 };
  }
  throw new Error("Não achei o cabeçalho \"TORRE\" nas 6 primeiras linhas da aba '" + nomeAba + "'.");
}

// Abas BASE (1 linha = 1 chamado): BASE 80X20 e BASE 80x20 SEM MASSIVAS. Colunas pelo NOME do cabeçalho
// (as duas BASEs têm colunas em posições diferentes); sem o nome, usa a letra padrão: R inc_child_incidents, S Nível.
//   contagem = chamados (col. A preenchida) por Nível → total / n1 / n2
//   massivas = chamado com inc_child_incidents (R) > 0; relacionados = soma de R; separados pelo Nível (S) da massiva
// Só as colunas usadas são lidas (as BASEs têm milhares de linhas x ~30 colunas).
function _lerBase8020_(planilha, nomeAba) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var ultimaLinha = aba.getLastRow(), ultimaColuna = aba.getLastColumn();
  var massivas = { n1: { qtd: 0, relacionados: 0 }, n2: { qtd: 0, relacionados: 0 }, outros: { qtd: 0, relacionados: 0 } };
  var contagem = { total: 0, n1: 0, n2: 0, aba: aba.getName() };
  if (ultimaLinha < 2) return { massivas: massivas, contagem: contagem };
  var nomes = aba.getRange(1, 1, 1, ultimaColuna).getValues()[0].map(function (v) { return _normalizarTextoInc(v).replace(/\s+/g, " "); });
  var col = function (nome, padrao) { var i = nomes.indexOf(nome); return i !== -1 ? i : padrao; };
  var cFilhos = nomes.indexOf("INC_CHILD_INCIDENTS"), cNivel = col("NIVEL", 18);
  // Sem a coluna inc_child_incidents (BASE 80X20 até jun/2026) não dá para contar massivas: fica "sem dado" (27/11/2026).
  // Antes caía na col. R, que nesses meses é "Oferta de Serviço (R)".
  if (cFilhos === -1) massivas.semColunas = true;
  var numeros = aba.getRange(2, 1, ultimaLinha - 1, 1).getValues();
  var niveis = aba.getRange(2, cNivel + 1, ultimaLinha - 1, 1).getValues();
  var filhos = cFilhos !== -1 ? aba.getRange(2, cFilhos + 1, ultimaLinha - 1, 1).getValues() : null;
  for (var i = 0; i < numeros.length; i++) {
    if (!String(numeros[i][0] || "").trim()) continue; // sem número do chamado
    var nivel = _normalizarTextoInc(niveis[i][0]);
    contagem.total++;
    if (nivel === "N1") contagem.n1++; else if (nivel === "N2") contagem.n2++;
    var qtdFilhos = filhos ? converterNumeroChange(filhos[i][0]) : 0;
    if (!(qtdFilhos >= 2)) continue; // massiva = pai com 2+ filhos (a SEM MASSIVAS mantém filhos 0, 1 ou vazio), 26/11/2026
    var g = nivel === "N1" ? massivas.n1 : nivel === "N2" ? massivas.n2 : massivas.outros;
    g.qtd++; g.relacionados += qtdFilhos;
  }
  return { massivas: massivas, contagem: contagem };
}

// UC4 no Evolutivo por Torre — Cálculos › aba BASE 80X20, regra informada em 06/11/2026
// (os mesmos filtros que se faz na planilha):
//   Sem massivas: R (inc_child_incidents) = 0 ou 1  ·  Q em branco  ·  O contém "Closed by Caller"
//                 → Automação = QUANTIDADE de chamados que passam nos 3 filtros (parte verde, dentro do N1/N2 da UC4)
//   Com massivas: R diferente de 0 e 1 (desmarca 0 e 1 no filtro)  ·  Q em branco  ·  O contém "Closed by Caller"
//                 ·  Y (torre) = UC4  → SOMA da coluna R, separada em N1/N2 pela col. S.
//                 Esse é o N1/N2 da coluna UC4 do gráfico (empilhado como as outras torres, sem parte de automação).
// Separado por Nível (col. S): N1 / N2 / sem nível. Só chamados com número (col. A).
var AUTO_8020_COL_ = { O: 14, Q: 16, R: 17, S: 18, Y: 24 };
function _automacao8020_(planilha, nomeAba) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var ultima = aba.getLastRow();
  var nova = function (regra) { return { total: 0, n1: 0, n2: 0, outros: 0, linhas: 0, aba: aba.getName(), coluna: "R", regra: regra }; };
  var com = nova("R ≠ 0 e 1 · Q em branco · O = Closed by Caller · Y = UC4 · soma de R por nível (S)");
  com.substituiTorre = true; // com massivas: vira o N1/N2 da coluna UC4 (não é uma parte "Automação")
  var sem = nova("R = 0 ou 1 · Q em branco · O = Closed by Caller · quantidade");
  if (ultima < 2) return { com: com, sem: sem };
  var numeros = aba.getRange(2, 1, ultima - 1, 1).getValues();
  var bloco = aba.getRange(2, AUTO_8020_COL_.O + 1, ultima - 1, AUTO_8020_COL_.Y - AUTO_8020_COL_.O + 1).getValues(); // O..Y
  var somar = function (g, valor, nivel) {
    g.total += valor; g.linhas++;
    if (nivel === "N1") g.n1 += valor; else if (nivel === "N2") g.n2 += valor; else g.outros += valor;
  };
  for (var i = 0; i < bloco.length; i++) {
    if (!String(numeros[i][0] || "").trim()) continue;
    var l = bloco[i];
    var o = String(l[0] || "").toUpperCase().replace(/\s+/g, " ");
    if (o.indexOf("CLOSED BY CALLER") === -1) continue;   // O
    if (String(l[2] == null ? "" : l[2]).trim() !== "") continue; // Q em branco
    var rTexto = String(l[3] == null ? "" : l[3]).trim();
    var r = converterNumeroChange(l[3]);
    var nivel = _normalizarTextoInc(l[4]);
    var torreY = _normalizarTextoInc(l[AUTO_8020_COL_.Y - AUTO_8020_COL_.O]);
    if (rTexto !== "" && (r === 0 || r === 1)) somar(sem, 1, nivel);                               // sem massivas: conta o chamado
    else if (rTexto !== "" && r > 1 && torreY.indexOf("UC4") !== -1) somar(com, r, nivel);         // com massivas: soma R (só UC4)
  }
  return { com: com, sem: sem };
}
function _letraColuna8020_(c) {
  var s = "", n = c + 1;
  while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// Diagnóstico (só leitura): Automação das duas visões pela regra da BASE 80X20 (colunas O, Q, R; nível em S)
function diagnosticarAutomacao8020(mes) {
  if (mes) definirMesPainel_(mes);
  var cfg = obterConfig(), planilha = abrirFonte_("ID_PLANILHA_8020");
  try {
    var r = _automacao8020_(planilha, cfg.ABA_8020_BASE);
    [["Com massivas", r.com], ["Sem massivas", r.sem]].forEach(function (x) {
      var a = x[1];
      Logger.log(x[0] + " — aba " + a.aba + " · regra: " + a.regra + " → " + (a.substituiTorre ? "UC4 no gráfico " : "automação ") + a.total +
        " (N1 " + a.n1 + " · N2 " + a.n2 + " · sem nível " + a.outros + ") · chamados que passaram no filtro: " + a.linhas);
    });
  } catch (e) { Logger.log("Erro: " + (e && e.message ? e.message : e)); }
}

// 80x20 — chamados de UMA torre (modal do Evolutivo por Torre → "Ver chamados").
// Lê a BASE da visão escolhida: BASE 80X20 (com massivas) ou BASE 80x20 SEM MASSIVAS (Config.js).
// A coluna da torre é achada pelo cabeçalho ("TORRE", ou o 1º que contenha "TORRE"); chamado = col. A preenchida.
// "Outros" = chamados cuja torre não é nenhuma das torres que aparecem no gráfico (torresDoGrafico).
// mes = "yyyy-MM", "todos" ou vários meses ("2026-10,2026-11"): junta os meses, com a coluna "Mês" na frente. Só leitura.
function obterChamadosTorre8020(mes, visao, torre, torresDoGrafico) {
  try {
    mes = mesValido_(mes);
    var varios = ehConsolidado_(mes), meses = mesesDaChave_(mes);
    var alvo = _normalizarTextoInc(torre);
    var ehOutros = alvo.indexOf("OUTRO") === 0;
    var conhecidas = (torresDoGrafico || []).map(function (t) { return _normalizarTextoInc(t); })
      .filter(function (t) { return t.indexOf("OUTRO") !== 0; });
    var cab = null, linhas = [], abas = [], letras = [], avisos = [], vistos = {};

    meses.forEach(function (m) {
      definirMesPainel_(m);
      var cfg = obterConfig();
      if (!cfg.ID_PLANILHA_8020 || vistos[cfg.ID_PLANILHA_8020]) return;
      vistos[cfg.ID_PLANILHA_8020] = true;
      try {
        var nomeAba = visao === "sem" ? cfg.ABA_8020_BASE_SEM_MASSIVAS : cfg.ABA_8020_BASE;
        var aba = obterAbaFlexivel(abrirFonte_("ID_PLANILHA_8020"), nomeAba);
        if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
        var valores = aba.getDataRange().getDisplayValues();
        var nomes = valores[0].map(function (v) { return _normalizarTextoInc(v); });
        var cTorre = nomes.indexOf("TORRE");
        if (cTorre === -1) cTorre = nomes.findIndex(function (n) { return n.indexOf("TORRE") !== -1; });
        if (cTorre === -1) throw new Error("A aba '" + aba.getName() + "' não tem coluna de torre. Cabeçalhos: " + valores[0].filter(String).join(", "));
        var colunas = [];
        for (var j = 0; j < valores[0].length; j++) if (String(valores[0][j]).trim() !== "") colunas.push(j);
        if (!cab) cab = colunas.map(function (j) { return valores[0][j]; });
        var pos = cab.map(function (nome) { return valores[0].indexOf(nome); }); // meses seguintes: casa pelo nome
        for (var i = 1; i < valores.length; i++) {
          var l = valores[i];
          if (!String(l[0] || "").trim()) continue;
          var t = _normalizarTextoInc(l[cTorre]);
          var bate = ehOutros ? (conhecidas.indexOf(t) === -1) : t === alvo;
          if (!bate) continue;
          linhas.push((varios ? [rotuloMes_(m)] : []).concat(pos.map(function (p) { return p === -1 ? "" : l[p]; })));
        }
        abas.push(aba.getName());
        letras.push(cTorre < 26 ? String.fromCharCode(65 + cTorre) : String(cTorre + 1));
      } catch (e) {
        avisos.push(rotuloMes_(m) + ": " + (e && e.message ? e.message : e));
      }
    });
    definirMesPainel_(mes);
    if (!cab) return { sucesso: false, cabecalhos: [], linhas: [], mensagem: avisos.join(" · ") || "Sem dados." };
    return { sucesso: true, cabecalhos: (varios ? ["Mês"] : []).concat(cab), linhas: linhas.slice(0, LIMITE_LINHAS_MODAL),
             totalLinhas: linhas.length, aba: _unicosTexto_(abas).join(" + "), colunaTorre: _unicosTexto_(letras).join("/"),
             aviso: avisos.join(" · ") };
  } catch (erro) {
    return { sucesso: false, cabecalhos: [], linhas: [], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// Aba BASE EXPURGOS: tabela de motivos em O:P (procura o 1º motivo a partir da linha 1; para no "Total")
function _lerExpurgos8020_(planilha, nomeAba) {
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("A aba '" + nomeAba + "' não foi encontrada.");
  var valores = aba.getRange(1, 15, Math.min(20, aba.getMaxRows()), 2).getValues(); // O1:P20
  var motivos = [], total = null;
  for (var i = 0; i < valores.length; i++) {
    var nome = String(valores[i][0] || "").trim();
    if (!nome) { if (motivos.length) break; else continue; }
    var qtd = valores[i][1];
    if (_normalizarTextoInc(nome).indexOf("TOTAL") === 0) { total = converterNumeroChange(qtd); break; }
    if (qtd === "" || qtd === null) continue; // título do bloco (sem número)
    motivos.push({ nome: nome, valor: converterNumeroChange(qtd) });
  }
  if (total === null) total = motivos.reduce(function (s, m) { return s + m.valor; }, 0);
  return { aba: aba.getName(), motivos: motivos, total: total };
}

// ===================================================================================
// EXPORTAR PARA ANÁLISE — só leitura, não altera nada na planilha.
// Rode pelo editor e copie o log inteiro (Registro de execução) para a conversa.
//   exportarPlanilha8020()            → lista as abas + conteúdo da aba do 80x20 (ABA_8020)
//   exportarTodasAbasPlanilha8020()   → lista as abas + conteúdo de TODAS as abas da planilha
// Formato: uma linha por linha da planilha, células separadas por " | " (valor exibido, como na tela).
// Linhas e colunas vazias no fim são cortadas; cada aba vai até LIMITE_LINHAS_EXPORTACAO linhas.
// ===================================================================================
var LIMITE_LINHAS_EXPORTACAO = 400;

function exportarPlanilha8020() { _exportarPlanilhaParaLog_(obterConfig().ID_PLANILHA_8020, [obterConfig().ABA_8020]); }
function exportarTodasAbasPlanilha8020() { _exportarPlanilhaParaLog_(obterConfig().ID_PLANILHA_8020, null); }

function _exportarPlanilhaParaLog_(idPlanilha, nomesAbas) {
  var planilha = SpreadsheetApp.openById(idPlanilha);
  var abas = planilha.getSheets();
  Logger.log("=== PLANILHA: " + planilha.getName() + " (" + idPlanilha + ") ===");
  Logger.log("Abas: " + abas.map(function (a) { return a.getName() + " [" + a.getLastRow() + "x" + a.getLastColumn() + "]"; }).join(" · "));
  abas.forEach(function (aba) {
    if (nomesAbas && nomesAbas.indexOf(aba.getName()) === -1) return;
    var ultLin = aba.getLastRow(), ultCol = aba.getLastColumn();
    Logger.log("");
    Logger.log("=== ABA: " + aba.getName() + " · " + ultLin + " linhas x " + ultCol + " colunas ===");
    if (!ultLin || !ultCol) { Logger.log("(vazia)"); return; }
    var linhas = Math.min(ultLin, LIMITE_LINHAS_EXPORTACAO);
    var valores = aba.getRange(1, 1, linhas, ultCol).getDisplayValues();
    // Letras das colunas no topo, para falarmos de "coluna B", "célula C15"...
    var letras = [];
    for (var c = 1; c <= ultCol; c++) letras.push(aba.getRange(1, c).getA1Notation().replace(/\d+/g, ""));
    Logger.log("#  | " + letras.join(" | "));
    var bloco = [];
    valores.forEach(function (l, i) {
      while (l.length && String(l[l.length - 1]).trim() === "") l = l.slice(0, -1); // corta vazios do fim
      if (!l.length) return;                                                       // pula linha vazia
      bloco.push((i + 1) + " | " + l.map(function (v) { return String(v).replace(/\s+/g, " ").trim(); }).join(" | "));
      if (bloco.length === 40) { Logger.log(bloco.join("\n")); bloco = []; }       // log em pedaços (limite por linha)
    });
    if (bloco.length) Logger.log(bloco.join("\n"));
    if (ultLin > LIMITE_LINHAS_EXPORTACAO) Logger.log("... (cortado em " + LIMITE_LINHAS_EXPORTACAO + " de " + ultLin + " linhas)");
  });
  Logger.log("=== FIM ===");
}

// Conferência pelo editor: mostra as somas do 80x20 e onde está a linha de total
function testarDados8020() {
  var r = obterDados8020();
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  ["com", "sem"].forEach(function (k) {
    var v = r.visoes[k];
    Logger.log("===== VISÃO " + (k === "com" ? "COM" : "SEM") + " MASSIVAS =====");
    if (!v) { Logger.log("(não carregou — ver avisos)"); return; }
    Logger.log("Aba: " + v.aba + " · dias somados: " + v.dias.length + " (linhas 3 a " + v.ultimaLinhaDia + ") · total da planilha na linha " + (v.linhaTotal || "não encontrada"));
    Logger.log("N1 (B): " + v.n1 + " · N2 (C): " + v.n2 + " · Total (D): " + v.total + " · % N1: " + (v.percentualN1 === null ? "-" : v.percentualN1.toFixed(2) + "%"));
    Logger.log("Turnos (" + (v.celulaTurno || "bloco \"Turno\" não encontrado em H20:J60") + "): " + v.turnos.map(function (t) { return t.nome + " " + t.valor; }).join(" · "));
    Logger.log("Top 5 serviços N2 (H:I): " + v.servicosN2.map(function (s) { return s.nome + " " + s.valor; }).join(" · ") + " · soma de todos os serviços: " + v.totalServicosN2);
    if (v.torres) Logger.log("Torres (" + v.torres.aba + ", cabeçalho na linha " + v.torres.linhaCabecalho + "): " + v.torres.torres.map(function (t) { return t.nome + " " + t.n1 + "/" + t.n2; }).join(" · ") +
      " · TOTAL GERAL " + (v.torres.totalGeral ? v.torres.totalGeral.n1 + "/" + v.torres.totalGeral.n2 : "não encontrado"));
  });
  if (r.massivas) Logger.log("Massivas (BASE, col. R > 0): N1 " + r.massivas.n1.qtd + " massivas / " + r.massivas.n1.relacionados + " relacionados · N2 " +
    r.massivas.n2.qtd + " / " + r.massivas.n2.relacionados + (r.massivas.outros.qtd ? " · sem nível " + r.massivas.outros.qtd : "") + "  (PDF out/26: N1 113/1.499 · N2 45/567)");
  if (r.massivas && r.massivas.impacto) {
    var im = r.massivas.impacto;
    Logger.log("Impacto das massivas: " + im.baseCom.aba + " " + im.baseCom.total + " (N1 " + im.baseCom.n1 + " / N2 " + im.baseCom.n2 + ") − " +
      im.baseSem.aba + " " + im.baseSem.total + " (N1 " + im.baseSem.n1 + " / N2 " + im.baseSem.n2 + ") = " + im.total + " chamados (N1 " + im.n1 + " / N2 " + im.n2 + ")");
  }
  if (r.expurgos) Logger.log("Expurgos (" + r.expurgos.aba + " O:P): " + r.expurgos.motivos.map(function (m) { return m.nome + " " + m.valor; }).join(" · ") + " · Total " + r.expurgos.total);
  if (r.avisos.length) Logger.log("⚠ AVISOS:\n- " + r.avisos.join("\n- "));
}

function obterDadosRequisicoes() {
  try {
    var planilha = abrirFonte_("ID_PLANILHA_REQUISICOES");
    var aba = obterAbaFlexivel(planilha, "CÁLCULOS REQ");
    if (!aba) throw new Error("A aba 'CÁLCULOS REQ' não foi encontrada.");

    // Linha "Total" achada na col. B (um dia por linha a partir da 3: fica na 34 em mês de 31 dias, 33 em 30, 31 em
    // fevereiro — antes era sempre a 34 e fev/abr do histórico 2026 davam 0). Sem achar, fica a 34 de sempre.
    var colB = aba.getRange("B3:B45").getDisplayValues(), linhaTotal = 34;
    for (var t = 0; t < colB.length; t++) { if (/^\s*total/i.test(colB[t][0])) { linhaTotal = t + 3; break; } }
    var dentro = converterNumeroGraficoAlertas(aba.getRange("C" + linhaTotal).getValue());
    var fora = converterNumeroGraficoAlertas(aba.getRange("D" + linhaTotal).getValue());
    var total = converterNumeroGraficoAlertas(aba.getRange("E" + linhaTotal).getValue());
    var dadosFluxos = aba.getRange("H8:I10").getValues();
    var fluxos = [["Fluxo", "COUNTA de Número - RITM"]];
    for (var i = 0; i < dadosFluxos.length; i++) {
      var nomeFluxo = dadosFluxos[i][0] ? dadosFluxos[i][0].toString().trim() : "";
      if (!nomeFluxo) continue;
      fluxos.push([nomeFluxo, converterNumeroGraficoAlertas(dadosFluxos[i][1])]);
    }

    return { sucesso: true, dentro: dentro, fora: fora, total: total, totalFluxos: converterNumeroGraficoAlertas(aba.getRange("I12").getValue()), fluxos: fluxos, aba: aba.getName() };
  } catch (erro) {
    return { sucesso: false, dentro: 0, fora: 0, total: 0, totalFluxos: 0, fluxos: [["Fluxo", "COUNTA de Número - RITM"]], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// ===================================================================================
// REQUISIÇÕES — ANÁLISE DA BASE REQUISIÇÕES (calculada linha a linha; 1 linha = 1 RITM)
// Planilha: ID_PLANILHA_REQUISICOES · Aba: ABA_BASE_REQ_INDICADORES (Config.js)
// Sem filtro de período: a planilha já é a do mês, como a CÁLCULOS REQ.
// Não substitui os cards de cima da página (CÁLCULOS REQ C34/D34/E34 e H8:I10) — é uma área à parte.
// Colunas procuradas pelo NOME do cabeçalho; se o nome não for achado, usa a letra padrão.
// ===================================================================================
var REQ_COLUNAS = {
  ritm:      { nome: "NUMERO - RITM",   padrao: 0 },   // A
  abertoPor: { nome: "ABERTO POR",      padrao: 7 },   // H
  fluxo:     { nome: "FLUXO",           padrao: 8 },   // I
  atribuido: { nome: "ATRIBUIDO A",     padrao: 9 },   // J
  aberto:    { nome: "ABERTO",          padrao: 12 },  // M
  resolvido: { nome: "RESOLVED AT",     padrao: 14 },  // O
  tempo:     { nome: "TEMPO RESOLUCAO", padrao: 15 },  // P
  sla:       { nome: "SLA",             padrao: 16 }   // Q
};
var REQ_FLUXOS_MANUAIS = ["REPROCESSAR JOB", "DESBLOQUEAR JOB", "CANCELAR JOB"];
var REQ_LIMITE_SOLICITANTES = 20;

function _mapearColunasReq(cabecalho) {
  var nomes = cabecalho.map(function (h) { return _normalizarTextoInc(h).replace(/\s+/g, " "); });
  var col = {};
  Object.keys(REQ_COLUNAS).forEach(function (chave) {
    var i = nomes.indexOf(REQ_COLUNAS[chave].nome);
    col[chave] = i !== -1 ? i : REQ_COLUNAS[chave].padrao;
  });
  return col;
}

// Aceita Date, "yyyy-MM-dd HH:mm[:ss]" (exportação do ServiceNow) e "dd/MM/yyyy HH:mm[:ss]"
function _converterDataReq(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor.getTime()) || valor.getFullYear() <= 1900 ? null : valor;
  var m = valor.toString().trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    var dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10),
                      parseInt(m[4] || "0", 10), parseInt(m[5] || "0", 10), parseInt(m[6] || "0", 10));
    return isNaN(dt.getTime()) ? null : dt;
  }
  return _converterDataInc(valor);
}

// Duração ISO 8601 do ServiceNow ("PT00H14M46.999S", "P1DT02H10M00S") → minutos. Formato não reconhecido → null.
function _duracaoIsoParaMinutos(valor) {
  var m = String(valor || "").trim().toUpperCase().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m || !(m[1] || m[2] || m[3] || m[4])) return null;
  return parseFloat(m[1] || 0) * 1440 + parseFloat(m[2] || 0) * 60 + parseFloat(m[3] || 0) + parseFloat(m[4] || 0) / 60;
}

function _textoMaiusculoReq(valor) { return String(valor || "").trim().replace(/\s+/g, " ").toUpperCase(); }

function _nomeProprioReq(valor) {
  return String(valor || "").trim().replace(/\s+/g, " ").toLowerCase()
    .replace(/(^|\s)(\S)/g, function (_, espaco, letra) { return espaco + letra.toUpperCase(); });
}

function obterDadosBaseRequisicoes() {
  try {
    var cfg = obterConfig();
    var tz = Session.getScriptTimeZone();
    var planilha = abrirFonte_("ID_PLANILHA_REQUISICOES");
    var aba = obterAbaFlexivel(planilha, cfg.ABA_BASE_REQ_INDICADORES);
    if (!aba) throw new Error("A aba '" + cfg.ABA_BASE_REQ_INDICADORES + "' não foi encontrada.");

    var valores = aba.getDataRange().getValues();
    var col = _mapearColunasReq(valores.length ? valores[0] : []);

    var total = 0, dentro = 0, fora = 0, semSla = 0, manuais = 0, semData = 0;
    var duracoes = [];
    var porDia = {}, porFluxo = {}, porAnalista = {}, porSolicitante = {};
    var porHora = []; for (var h = 0; h < 24; h++) porHora.push(0);

    for (var i = 1; i < valores.length; i++) {
      var linha = valores[i];
      // Linha sem RITM (col A) = linha vazia/rodapé → ignora
      if (!String(linha[col.ritm] || "").trim()) continue;
      total++;

      // SLA (col Q): "Dentro do SLA" / "Fora do SLA"
      var sla = _normalizarTextoInc(linha[col.sla]);
      var noPrazo = sla.indexOf("DENTRO") !== -1;
      if (noPrazo) dentro++;
      else if (sla.indexOf("FORA") !== -1) fora++;
      else semSla++;

      // Fluxo (col I)
      var fluxo = _textoMaiusculoReq(linha[col.fluxo]) || "(SEM FLUXO)";
      porFluxo[fluxo] = (porFluxo[fluxo] || 0) + 1;
      if (REQ_FLUXOS_MANUAIS.indexOf(_normalizarTextoInc(fluxo).replace(/\s+/g, " ")) !== -1) manuais++;

      // Abertura (col M): dia e hora
      var dtAberto = _converterDataReq(linha[col.aberto]);
      if (dtAberto) {
        var chaveDia = Utilities.formatDate(dtAberto, tz, "yyyy-MM-dd");
        if (!porDia[chaveDia]) porDia[chaveDia] = { total: 0, dentro: 0 };
        porDia[chaveDia].total++;
        if (noPrazo) porDia[chaveDia].dentro++;
        porHora[parseInt(Utilities.formatDate(dtAberto, tz, "H"), 10)]++;
      } else {
        semData++;
      }

      // Duração: Tempo Resolução (col P); sem ela, Resolved at (col O) − Aberto (col M)
      var minutos = _duracaoIsoParaMinutos(linha[col.tempo]);
      if (minutos === null && dtAberto) {
        var dtResolvido = _converterDataReq(linha[col.resolvido]);
        if (dtResolvido && dtResolvido >= dtAberto) minutos = (dtResolvido.getTime() - dtAberto.getTime()) / 60000;
      }
      if (minutos !== null) duracoes.push(minutos);

      // Analista (col J)
      var analista = _nomeProprioReq(linha[col.atribuido]) || "(Sem analista)";
      if (!porAnalista[analista]) porAnalista[analista] = { total: 0, somaMin: 0, qtdMin: 0 };
      porAnalista[analista].total++;
      if (minutos !== null) { porAnalista[analista].somaMin += minutos; porAnalista[analista].qtdMin++; }

      // Solicitante (col H)
      var solicitante = _nomeProprioReq(linha[col.abertoPor]) || "(Não informado)";
      if (!porSolicitante[solicitante]) porSolicitante[solicitante] = { total: 0, fluxos: {} };
      porSolicitante[solicitante].total++;
      porSolicitante[solicitante].fluxos[fluxo] = (porSolicitante[solicitante].fluxos[fluxo] || 0) + 1;
    }

    // Diário: todos os dias entre a 1ª e a última abertura (dias sem requisição = 0)
    var diario = [["Data", "Requisições", "% SLA"]];
    var dias = Object.keys(porDia).sort();
    if (dias.length) {
      var p0 = dias[0].split("-"), p1 = dias[dias.length - 1].split("-");
      var d = new Date(parseInt(p0[0], 10), parseInt(p0[1], 10) - 1, parseInt(p0[2], 10), 12);
      var fim = new Date(parseInt(p1[0], 10), parseInt(p1[1], 10) - 1, parseInt(p1[2], 10), 12);
      while (d <= fim) {
        var dia = porDia[Utilities.formatDate(d, tz, "yyyy-MM-dd")];
        diario.push([Utilities.formatDate(d, tz, "dd/MM"), dia ? dia.total : 0, dia ? Math.round(dia.dentro / dia.total * 1000) / 10 : null]);
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12);
      }
    }

    var ordenarDesc = function (obj, valor) { return Object.keys(obj).sort(function (a, b) { return valor(obj[b]) - valor(obj[a]) || a.localeCompare(b); }); };

    var fluxos = [["Fluxo", "Quantidade"]];
    ordenarDesc(porFluxo, function (v) { return v; }).forEach(function (f) { fluxos.push([f, porFluxo[f]]); });

    var analistas = [["Analista", "Requisições", "Tempo médio (min)"]];
    ordenarDesc(porAnalista, function (v) { return v.total; }).forEach(function (a) {
      var x = porAnalista[a];
      analistas.push([a, x.total, x.qtdMin ? Math.round(x.somaMin / x.qtdMin * 10) / 10 : null]);
    });

    var horas = [["Hora", "Requisições"]];
    porHora.forEach(function (qtd, hora) { horas.push([(hora < 10 ? "0" : "") + hora + "h", qtd]); });

    var nomesSolicitantes = ordenarDesc(porSolicitante, function (v) { return v.total; });
    var solicitantes = nomesSolicitantes.slice(0, REQ_LIMITE_SOLICITANTES).map(function (s) {
      var x = porSolicitante[s];
      var principal = ordenarDesc(x.fluxos, function (v) { return v; })[0];
      return [s, x.total, principal, total ? Math.round(x.total / total * 1000) / 10 : 0];
    });

    return {
      sucesso: true,
      aba: aba.getName(),
      kpis: {
        total: total,
        dentro: dentro,
        fora: fora,
        semSla: semSla,
        percentualSla: total ? dentro / total * 100 : null,
        mttrMinutos: duracoes.length ? _calcMediaArr(duracoes) : null,
        comDuracao: duracoes.length,
        manuais: manuais,
        percentualManuais: total ? manuais / total * 100 : null
      },
      diario: diario,
      fluxos: fluxos,
      analistas: analistas,
      horas: horas,
      solicitantes: solicitantes,
      totalSolicitantes: nomesSolicitantes.length,
      diagnostico: { linhasLidas: Math.max(0, valores.length - 1), semData: semData }
    };
  } catch (erro) {
    return { sucesso: false, mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// ===================================================================================
// TABELAS DOS MODAIS (carregadas sob demanda, ao clicar no card)
// ===================================================================================
var LIMITE_LINHAS_MODAL = 3000;

// EXPURGO SM: só conta/lista a linha que tem o número da change na col. A (card EX e modal usam a mesma regra)
function _linhaExpurgoValida(linha) { return String(linha[0] || "").trim() !== ""; }

// Conferência pelo editor: compara a contagem antiga (getLastRow) com a nova (col. A preenchida)
function testarExpurgoChange() {
  var aba = obterAbaChangePorNome(abrirFonte_("ID_PLANILHA_CHANGES"), NOMES_ABA_EXPURGO_SM);
  if (!aba) { Logger.log("Aba EXPURGO SM não encontrada."); return; }
  Logger.log("Aba: " + aba.getName() + " · cabeçalho A1 = \"" + aba.getRange("A1").getDisplayValue() + "\"");
  Logger.log("Contagem antiga (última linha - 1): " + Math.max(aba.getLastRow() - 1, 0));
  Logger.log("Contagem nova (col. A preenchida) — card EX e modal: " + _lerTabelaAba(aba, _linhaExpurgoValida).totalLinhas);
}

// filtroLinha (opcional): recebe a linha original (todas as colunas) e devolve true para mantê-la
function _lerTabelaAba(aba, filtroLinha) {
  var valores = aba.getDataRange().getDisplayValues();
  if (!valores.length) return { cabecalhos: [], linhas: [], totalLinhas: 0, aba: aba.getName() };
  var linhas = [];
  for (var i = 1; i < valores.length; i++) {
    if (!valores[i].some(function (v) { return v !== ""; })) continue;
    if (filtroLinha && !filtroLinha(valores[i])) continue;
    linhas.push(valores[i]);
  }
  // Mantém só as colunas com cabeçalho ou com algum dado (descarta colunas totalmente vazias)
  var colunas = [];
  for (var c = 0; c < valores[0].length; c++) {
    if (valores[0][c] !== "" || linhas.some(function (l) { return l[c] !== ""; })) colunas.push(c);
  }
  var recortar = function (l) { return colunas.map(function (c) { return l[c]; }); };
  return {
    cabecalhos: recortar(valores[0]),
    linhas: linhas.slice(0, LIMITE_LINHAS_MODAL).map(recortar),
    totalLinhas: linhas.length,
    aba: aba.getName()
  };
}

// Modais da página Requisições — aba BASE REQUISIÇÕES (Config.js → ABA_BASE_REQ_INDICADORES), mesmas
// colunas/regras de obterDadosBaseRequisicoes:
//   requisicoes_dentro  → SLA (col. Q) com "Dentro"      requisicoes_fora    → SLA com "Fora"
//   requisicoes_sla     → todas, as Fora primeiro        requisicoes_manuais → Fluxo (col. I) = reprocessar/desbloquear/cancelar job
//   requisicoes_base    → todas (Volume Total / MTTR / gráfico diário)
function _tabelaBaseRequisicoes(cfg, tipo) {
  var aba = obterAbaFlexivel(abrirFonte_("ID_PLANILHA_REQUISICOES"), cfg.ABA_BASE_REQ_INDICADORES);
  if (!aba) throw new Error("A aba '" + cfg.ABA_BASE_REQ_INDICADORES + "' não foi encontrada.");
  var valores = aba.getDataRange().getDisplayValues();
  if (!valores.length) return { cabecalhos: [], linhas: [], totalLinhas: 0, aba: aba.getName() };
  var col = _mapearColunasReq(valores[0]);
  var slaDe = function (l) { return _normalizarTextoInc(l[col.sla]); };
  var ehManual = function (l) { return REQ_FLUXOS_MANUAIS.indexOf(_normalizarTextoInc(l[col.fluxo]).replace(/\s+/g, " ")) !== -1; };
  var filtros = {
    requisicoes_dentro:  function (l) { return slaDe(l).indexOf("DENTRO") !== -1; },
    requisicoes_fora:    function (l) { return slaDe(l).indexOf("FORA") !== -1; },
    requisicoes_manuais: ehManual
  };
  var linhas = valores.slice(1).filter(function (l) { return String(l[col.ritm] || "").trim() !== ""; });
  if (filtros[tipo]) linhas = linhas.filter(filtros[tipo]);
  if (tipo === "requisicoes_sla") linhas.sort(function (a, b) { return (slaDe(a).indexOf("FORA") !== -1 ? 0 : 1) - (slaDe(b).indexOf("FORA") !== -1 ? 0 : 1); });
  // Só as colunas com algum dado (o modal ainda esconde as que ficarem vazias)
  var colunas = [];
  for (var c = 0; c < valores[0].length; c++) {
    if (linhas.some(function (l) { return String(l[c]).trim() !== ""; })) colunas.push(c);
  }
  var recortar = function (l) { return colunas.map(function (c) { return l[c]; }); };
  return { cabecalhos: recortar(valores[0]), linhas: linhas.slice(0, LIMITE_LINHAS_MODAL).map(recortar), totalLinhas: linhas.length, aba: aba.getName() };
}

// Relatório de alertas (10/12/2026): Base de Dados - Gestão de Alertas (Alertas Gerais + Autenticacao), linhas do mês,
// colunas achadas pelo nome do cabeçalho. Sufixo do tipo = cenário [War Room (col. Y), Intervenção Técnica (col. W)].
var COLUNAS_RELATORIO_ALERTAS_ = ["Chamado", "Descrição", "Horário de Início do Alerta (Davis)", "Validação do Impacto",
  "Equipes Acionadas", "Solução", "Houve Intervenção Técnica?", "Abertura de WR?", "Duração", "Grupo Resolvedor"];
var CENARIOS_RELATORIO_ALERTAS_ = { evitados: ["SIM", "SIM"], wr_sem_acao: ["SIM", "NAO"], acao_sem_wr: ["NAO", "SIM"], sem_nada: ["NAO", "NAO"] };
// Prioridade e Grupo de atribuição: CSVs exportados da lista de incidentes do ServiceNow (Exportar > CSV), na pasta
// "ServiceNow - incidentes" do drive compartilhado. Colunas number, priority, assignment_group (o ServiceNow grava em
// Windows-1252). Lê todos os CSVs da pasta; chamado repetido → vale o arquivo atualizado por último.
var PASTA_SERVICENOW_NOME_ = "ServiceNow - incidentes";
// A conta do gatilho do painel não enxerga a pasta: sem ela, vale a cópia da aba SNOW_ALERTAS da Matriz,
// gravada por sincronizarServiceNow() numa conta com acesso à pasta (11/12/2026).
var ABA_COPIA_SERVICENOW_ = "SNOW_ALERTAS";
var _snowMemo_ = null; // uma leitura por execução: são os alertas do ano inteiro
function _incidentesServiceNow_() {
  if (_snowMemo_) return _snowMemo_;
  try { _snowMemo_ = _lerPastaServiceNow_(); }
  catch (e) {
    _snowMemo_ = _lerCopiaServiceNow_();
    if (!_snowMemo_) throw e;
  }
  return _snowMemo_;
}
function _lerCopiaServiceNow_() {
  var ss = abrirMatriz_(), aba = ss && ss.getSheetByName(ABA_COPIA_SERVICENOW_);
  if (!aba || aba.getLastRow() < 2) return null;
  var mapa = {}, atualizado = null;
  aba.getRange(2, 1, aba.getLastRow() - 1, 4).getValues().forEach(function (l) {
    if (!l[0]) return;
    mapa[l[0]] = { prioridade: l[1], grupo: l[2] };
    if (l[3] instanceof Date && (!atualizado || l[3] > atualizado)) atualizado = l[3];
  });
  return { mapa: mapa, atualizado: atualizado };
}
function sincronizarServiceNow() {
  try { sincronizarCsat(); } catch (eCsat) { Logger.log("[C-SAT] cópia não atualizada: " + eCsat.message); }
  var snow = _lerPastaServiceNow_();
  var linhas = Object.keys(snow.mapa).sort().map(function (n) { return [n, snow.mapa[n].prioridade, snow.mapa[n].grupo, snow.atualizado]; });
  if (!linhas.length) throw new Error("nenhum chamado nos CSVs da pasta; a cópia anterior foi mantida");
  var antes = _lerCopiaServiceNow_();
  if (antes && antes.atualizado && Math.abs(antes.atualizado - snow.atualizado) < 1000 && Object.keys(antes.mapa).length === linhas.length) {
    Logger.log("[ServiceNow] sem exportação nova: a cópia já tem " + linhas.length + " chamados.");
    return;
  }
  var aba = _garantirAba_(abrirMatriz_(), ABA_COPIA_SERVICENOW_, ["Chamado", "Prioridade", "Grupo de Atribuição", "Exportado em"]);
  var faltam = linhas.length + 1 - aba.getMaxRows();
  if (faltam > 0) aba.insertRowsAfter(aba.getMaxRows(), faltam);
  aba.getRange(2, 1, linhas.length, 4).setValues(linhas);
  var sobra = aba.getLastRow() - linhas.length - 1;
  if (sobra > 0) aba.getRange(linhas.length + 2, 1, sobra, 4).clearContent();
  var lida = _lerCopiaServiceNow_();
  Logger.log("[ServiceNow] " + linhas.length + " chamados copiados para a aba " + ABA_COPIA_SERVICENOW_ + " · lidos de volta: " +
    Object.keys(lida.mapa).length + " · exportado em " + lida.atualizado);
}
function _lerPastaServiceNow_() {
  var pastas = DriveApp.getFoldersByName(PASTA_SERVICENOW_NOME_);
  if (!pastas.hasNext()) throw new Error("pasta '" + PASTA_SERVICENOW_NOME_ + "' não encontrada no Drive");
  var it = pastas.next().getFiles(), arquivos = [];
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed() && /\.csv$/i.test(f.getName())) arquivos.push(f); }
  arquivos.sort(function (a, b) { return a.getLastUpdated() - b.getLastUpdated(); });
  var mapa = {}, atualizado = null;
  arquivos.forEach(function (f) {
    var blob = f.getBlob(), texto = blob.getDataAsString("UTF-8");
    if (texto.indexOf("\uFFFD") !== -1) texto = blob.getDataAsString("windows-1252");
    var linhas = Utilities.parseCsv(texto.replace(/^\uFEFF/, ""));
    var cab = linhas[0].map(function (c) { return String(c).trim().toLowerCase(); });
    var n = cab.indexOf("number"), p = cab.indexOf("priority"), g = cab.indexOf("assignment_group");
    if (n === -1 || p === -1 || g === -1) return;
    for (var i = 1; i < linhas.length; i++) mapa[String(linhas[i][n]).trim().toUpperCase()] = { prioridade: linhas[i][p], grupo: linhas[i][g] };
    atualizado = f.getLastUpdated();
  });
  return { mapa: mapa, atualizado: atualizado };
}
function _tabelaRelatorioAlertas_(cfg, tipo) {
  var base = _baseAlertasDoMes_(cfg.ABA_CONSOLIDADO_ALERTAS);
  var normal = function (t) { return _normalizarTextoInc(t).replace(/\s+/g, " ").trim(); };
  var cab = base.cabecalhoExibido.map(normal);
  var pos = COLUNAS_RELATORIO_ALERTAS_.map(function (nome) { return cab.indexOf(normal(nome)); });
  var cenario = CENARIOS_RELATORIO_ALERTAS_[tipo.replace("alertas_relatorio_", "")];
  var linhas = [], problems = 0, fuso = Session.getScriptTimeZone() || "America/Sao_Paulo";
  var snow = { mapa: {}, atualizado: null }, erroSnow = "";
  try { snow = _incidentesServiceNow_(); } catch (e) { erroSnow = e && e.message ? e.message : String(e); console.warn("ServiceNow: " + erroSnow); }
  // A célula Chamado pode ter vários INC ("INC1 / INC2"): junta os valores distintos
  var doSnow = function (chamado, campo) {
    var vistos = [];
    (String(chamado).toUpperCase().match(/INC\d+/g) || []).forEach(function (n) {
      var x = snow.mapa[n];
      if (x && x[campo] && vistos.indexOf(x[campo]) === -1) vistos.push(x[campo]);
    });
    return vistos.join(" / ");
  };
  base.linhas.forEach(function (l, i) {
    if (cenario && (_simNaoAlertas(l[COL_WAR_ROOM_ALERTAS_]) !== cenario[0] || _simNaoAlertas(l[COL_ACAO_TECNICA_ALERTAS_]) !== cenario[1])) return;
    problems += converterNumeroGraficoAlertas(l[COL_QTD_PROBLEMS_ALERTAS_]);
    var d = converterDataGraficoAlertas(l[base.indiceData]);
    var v = pos.map(function (p) { return p === -1 ? "" : base.exibidas[i][p]; });
    linhas.push({ d: d, celulas: [Utilities.formatDate(d, fuso, "dd/MM/yyyy"), v[0], doSnow(v[0], "prioridade"), doSnow(v[0], "grupo")].concat(v.slice(1)) });
  });
  linhas.sort(function (a, b) { return a.d - b.d; });
  var faltando = COLUNAS_RELATORIO_ALERTAS_.filter(function (_, j) { return pos[j] === -1; });
  var avisos = [];
  if (cenario) avisos.push("o número do bloco soma a coluna Quantidade de Problems: " + problems + " no mês");
  if (faltando.length) avisos.push("coluna não encontrada na base: " + faltando.join(", "));
  avisos.push(erroSnow || !snow.atualizado ? "Prioridade e Grupo de Atribuição indisponíveis (sem acesso ou sem CSV na pasta do ServiceNow)"
    : "Prioridade e Grupo de Atribuição: ServiceNow exportado em " + Utilities.formatDate(snow.atualizado, fuso, "dd/MM HH:mm"));
  return { cabecalhos: ["Data", COLUNAS_RELATORIO_ALERTAS_[0], "Prioridade", "Grupo de Atribuição"].concat(COLUNAS_RELATORIO_ALERTAS_.slice(1)), linhas: linhas.slice(0, LIMITE_LINHAS_MODAL).map(function (x) { return x.celulas; }),
           totalLinhas: linhas.length, aba: base.aba, aviso: avisos.join(" · ") };
}

// Gestão de Alertas: Fornecedor, Aplicação Sysmap e Accenture (como no Book), Prioridade e Grupo de Atribuição (10/12/2026).
// Equipes Acionadas separadas por vírgula: cada equipe recebe a Quantidade de Problems da linha; no fornecedor a linha
// conta uma vez. Prioridade e Grupo: cada chamado INC do mês uma vez, com o dado do CSV do ServiceNow.
var APELIDOS_EQUIPE_ALERTAS_ = { "SYSMAP CB": "Sysmap CB", "SYSMAP CAPTA": "Sysmap Capta",
  "SYSMAP MI NEGOCIO EXP VENDAS": "Sysmap Mi Negocio", "TD-ACCT-SS-FVNATURAYAVON": "FV Natura y Avon" };
function _fornecedorEquipe_(chave) {
  if (chave.indexOf("SYSMAP") !== -1) return "Sysmap";
  if (/ACCENTURE|ACCT/.test(chave)) return "Accenture";
  if (chave.indexOf("COMPASSO") !== -1) return "Compasso";
  if (/^GERA\b/.test(chave)) return "GERA";
  if (chave === "OBSERVABILITY") return "Observability";
  return "";
}
function _rankingAlertas_(mapa) {
  return Object.keys(mapa).filter(function (k) { return mapa[k] > 0; }).map(function (k) { return [k, mapa[k]]; })
    .sort(function (a, b) { return b[1] - a[1] || String(a[0]).localeCompare(String(b[0])); });
}
function obterDistribuicoesAlertas_() {
  try {
    var base = _baseAlertasDoMes_(obterConfig().ABA_CONSOLIDADO_ALERTAS);
    var normal = function (t) { return _normalizarTextoInc(t).replace(/\s+/g, " ").trim(); };
    var cab = base.cabecalhoExibido.map(normal), iEq = cab.indexOf(normal("Equipes Acionadas")), iCh = cab.indexOf(normal("Chamado"));
    if (iEq === -1) throw new Error("Não achei a coluna Equipes Acionadas na aba '" + base.aba + "'.");
    var fornecedor = {}, sysmap = {}, accenture = {}, nomes = {}, chamados = {};
    var somar = function (mapa, k, v) { mapa[k] = (mapa[k] || 0) + v; };
    base.linhas.forEach(function (l, i) {
      var p = converterNumeroGraficoAlertas(l[COL_QTD_PROBLEMS_ALERTAS_]), forn = {}, apps = {};
      String(base.exibidas[i][iEq]).split(",").forEach(function (bruto) {
        var nome = bruto.trim(), chave = normal(nome);
        if (!chave || chave === "N/A") return;
        var f = _fornecedorEquipe_(chave);
        if (APELIDOS_EQUIPE_ALERTAS_[chave]) { nome = APELIDOS_EQUIPE_ALERTAS_[chave]; chave = normal(nome); }
        if (!nomes[chave]) nomes[chave] = nome;
        forn[f || nomes[chave]] = true;
        if (f === "Sysmap" || f === "Accenture") apps[nomes[chave]] = f;
      });
      Object.keys(forn).forEach(function (f) { somar(fornecedor, f, p); });
      Object.keys(apps).forEach(function (a) { somar(apps[a] === "Sysmap" ? sysmap : accenture, a, p); });
      if (iCh !== -1) (String(base.exibidas[i][iCh]).toUpperCase().match(/INC\d+/g) || []).forEach(function (n) { chamados[n] = true; });
    });
    var prioridade = {}, grupo = {}, comSnow = 0, snowEm = "", erroSnow = "";
    try {
      var snow = _incidentesServiceNow_();
      Object.keys(chamados).forEach(function (n) {
        var x = snow.mapa[n];
        if (!x) return;
        comSnow++;
        somar(prioridade, x.prioridade || "(sem prioridade)", 1);
        somar(grupo, x.grupo || "(sem grupo)", 1);
      });
      if (snow.atualizado) snowEm = Utilities.formatDate(snow.atualizado, Session.getScriptTimeZone() || "America/Sao_Paulo", "dd/MM HH:mm");
    } catch (e) { erroSnow = e && e.message ? e.message : String(e); console.warn("ServiceNow: " + erroSnow); }
    return { sucesso: true, aba: base.aba, fornecedor: _rankingAlertas_(fornecedor), sysmap: _rankingAlertas_(sysmap),
             accenture: _rankingAlertas_(accenture), prioridade: _rankingAlertas_(prioridade), grupo: _rankingAlertas_(grupo),
             chamados: Object.keys(chamados).length, chamadosComSnow: comSnow, snowEm: snowEm, erroSnow: erroSnow };
  } catch (e) {
    return { sucesso: false, mensagem: e && e.message ? e.message : String(e) };
  }
}

function obterTabelaDetalhe(tipo) {
  try {
    var cfg = obterConfig();
    var resultado;
    if (tipo === "changes" || tipo === "changes_falhas") {
      var planilhaChanges = abrirFonte_("ID_PLANILHA_CHANGES");
      var abaChanges = _obterAbaBaseChange(planilhaChanges);
      if (!abaChanges) throw new Error("A aba '" + cfg.ABA_BASE_CHANGES + "' não foi encontrada.");
      // A BASE SMs acumula o histórico todo: só as linhas com Término real no mês do filtro (mesma data do card
      // e das barrinhas). Sem essa coluna, lê tudo e avisa. (02/12/2026)
      var cabChanges = abaChanges.getRange(1, 1, 1, abaChanges.getLastColumn()).getDisplayValues()[0];
      var colTermino = -1;
      cabChanges.forEach(function (t, j) { if (colTermino === -1 && /t[eé]rmino real|actual end/i.test(String(t))) colTermino = j; });
      var periodoChanges = obterPeriodo(), foraDoMesChanges = 0, repetidasChanges = 0, numerosVistos = {};
      var noMes = function (l) {
        if (colTermino === -1) return true;
        var d = converterDataGraficoAlertas(l[colTermino]);
        if (d && d >= periodoChanges.inicio && d < periodoChanges.fim) return true;
        foraDoMesChanges++; return false;
      };
      // Mesma tarefa (col. A, Número) repetida na base conta uma vez, como no card (ex.: CTASK0040244 em nov/2026)
      var primeiraVez = function (l) {
        var num = String(l[0] || "").trim();
        if (!num) return true;
        if (numerosVistos[num]) { repetidasChanges++; return false; }
        numerosVistos[num] = true; return true;
      };
      // Falhas (F): linhas com "SIM" na coluna O (índice 14) — mesma regra do card
      resultado = _lerTabelaAba(abaChanges, function (l) {
        return (tipo !== "changes_falhas" || normalizarNomeAbaChange(l[14]) === "SIM") && noMes(l) && primeiraVez(l);
      });
      resultado.aviso = (colTermino === -1 ? "sem a coluna Término real: mostrando o histórico todo"
        : "só Término real em " + periodoChanges.rotulo + " (" + foraDoMesChanges + " de outros meses fora)") +
        (repetidasChanges ? " · " + repetidasChanges + " linha(s) com Número repetido contada(s) uma vez" : "");
      resultado.recortadoNoMes = colTermino !== -1;
    } else if (tipo === "changes_expurgo") {
      var abaExpurgo = obterAbaChangePorNome(abrirFonte_("ID_PLANILHA_CHANGES"), NOMES_ABA_EXPURGO_SM);
      if (!abaExpurgo) throw new Error("A aba 'EXPURGO SM' não foi encontrada.");
      resultado = _lerTabelaAba(abaExpurgo, _linhaExpurgoValida);
    } else if (tipo.indexOf("requisicoes_") === 0) {
      // Cards da página Requisições: linhas da BASE REQUISIÇÕES (1 linha = 1 RITM), com o filtro do card
      resultado = _tabelaBaseRequisicoes(cfg, tipo);
    } else if (tipo === "requisicoes") {
      // Sem ABA_BASE_REQUISICOES configurada, usa a BASE REQUISIÇÕES (mesma aba da análise detalhada)
      var abaBaseReqNome = cfg.ABA_BASE_REQUISICOES || cfg.ABA_BASE_REQ_INDICADORES;
      if (abaBaseReqNome) {
        var planilhaReq = abrirFonte_("ID_PLANILHA_REQUISICOES");
        var abaReq = obterAbaFlexivel(planilhaReq, abaBaseReqNome);
        if (!abaReq) throw new Error("A aba '" + abaBaseReqNome + "' não foi encontrada.");
        resultado = _lerTabelaAba(abaReq);
      } else {
        // Sem aba base configurada: resumo da CÁLCULOS REQ
        var req = obterDadosRequisicoes();
        if (!req.sucesso) throw new Error(req.mensagem);
        var linhasResumo = [["SLA", "Dentro do SLA", String(req.dentro)], ["SLA", "Fora do SLA", String(req.fora)], ["SLA", "Total", String(req.total)]];
        for (var f = 1; f < req.fluxos.length; f++) linhasResumo.push(["Fluxo", req.fluxos[f][0], String(req.fluxos[f][1])]);
        resultado = { cabecalhos: ["Grupo", "Indicador", "Quantidade"], linhas: linhasResumo, totalLinhas: linhasResumo.length, aba: req.aba };
      }
    } else if (tipo === "alertas_intervencao" || tipo === "alertas_warroom") {
      // Registro de Gestão de Alertas, aba Alertas Gerais: linhas com Sim/Não na col. W (Intervenção Técnica)
      // ou na col. Y (War Room) — os "Sim" primeiro. Mesma regra de Sim/Não dos gráficos.
      // Só as linhas do mês do filtro (coluna de data da Alertas Gerais) — a planilha acumula todos os meses.
      var baseMes = _baseAlertasDoMes_(cfg.ABA_BASE_ALERTAS);
      var indiceSimNao = tipo === "alertas_intervencao" ? COL_ACAO_TECNICA_ALERTAS_ : COL_WAR_ROOM_ALERTAS_; // W / Y
      var respondeu = function (l) { var r = _simNaoAlertas(l[indiceSimNao]); return r === "SIM" || r === "NAO"; };
      var abaBase = { getName: function () { return baseMes.aba; } };
      var cabecalhoBase = baseMes.cabecalhoExibido || [];
      var linhasBase = baseMes.exibidas.filter(respondeu).sort(function (a, b) {
        return (_simNaoAlertas(a[indiceSimNao]) === "SIM" ? 0 : 1) - (_simNaoAlertas(b[indiceSimNao]) === "SIM" ? 0 : 1);
      });
      // Só as colunas com algum dado (o modal ainda esconde as que ficarem vazias)
      var colunasBase = [];
      for (var cb = 0; cb < cabecalhoBase.length; cb++) {
        if (linhasBase.some(function (l) { return String(l[cb]).trim() !== ""; })) colunasBase.push(cb);
      }
      var recortarBase = function (l) { return colunasBase.map(function (c) { return l[c]; }); };
      var sims = linhasBase.filter(function (l) { return _simNaoAlertas(l[indiceSimNao]) === "SIM"; }).length;
      resultado = {
        cabecalhos: recortarBase(cabecalhoBase),
        linhas: linhasBase.slice(0, LIMITE_LINHAS_MODAL).map(recortarBase),
        totalLinhas: linhasBase.length,
        aba: abaBase.getName(),
        aviso: "Sim: " + sims + " · Não: " + (linhasBase.length - sims) + " · os Sim primeiro"
      };
    } else if (tipo.indexOf("alertas_relatorio") === 0) {
      resultado = _tabelaRelatorioAlertas_(cfg, tipo);
    } else {
      throw new Error("Tipo de tabela desconhecido: " + tipo);
    }
    resultado.sucesso = true;
    return resultado;
  } catch (erro) {
    console.error("Erro em obterTabelaDetalhe(" + tipo + "): " + (erro && erro.stack ? erro.stack : erro));
    return { sucesso: false, cabecalhos: [], linhas: [], mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

function gerarIdExecucaoChange() { return "CHANGE-" + Utilities.getUuid().substring(0, 8).toUpperCase(); }

function logChange(idExecucao, indicador, etapa, detalhes) {
  console.log(JSON.stringify({ dataHora: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "America/Sao_Paulo", "yyyy-MM-dd HH:mm:ss"), execucao: idExecucao, modulo: "CHANGE", indicador: indicador, etapa: etapa, detalhes: detalhes || {} }));
}

function normalizarNomeAbaChange(valor) {
  var texto = (valor || "").toString().toUpperCase();
  texto = texto.replace(/[ÁÀÃÂÄ]/g,"A").replace(/[ÉÈÊË]/g,"E").replace(/[ÍÌÎÏ]/g,"I").replace(/[ÓÒÕÔÖ]/g,"O").replace(/[ÚÙÛÜ]/g,"U").replace(/Ç/g,"C");
  return texto.replace(/[^A-Z0-9]/g, "");
}

// Procura a aba pelo nome normalizado: primeiro nome exato; depois aba cujo nome CONTÉM o procurado.
// (Antes também aceitava o inverso, o que deixava abas de nome curto/vazio "casarem" por engano.)
function obterAbaChangePorNome(planilha, nomesPossiveis) {
  var nomes = nomesPossiveis.map(normalizarNomeAbaChange).filter(function (n) { return n; });
  var abas = planilha.getSheets();
  var normalizados = abas.map(function (a) { return normalizarNomeAbaChange(a.getName()); });
  for (var j = 0; j < nomes.length; j++) {
    for (var i = 0; i < abas.length; i++) if (normalizados[i] === nomes[j]) return abas[i];
  }
  for (var j2 = 0; j2 < nomes.length; j2++) {
    for (var i2 = 0; i2 < abas.length; i2++) if (normalizados[i2] && normalizados[i2].indexOf(nomes[j2]) !== -1) return abas[i2];
  }
  return null;
}

var NOMES_ABA_CALCULOS_SM = ["CALCULOS SM", "CÁLCULOS SM", "CALCULO SM", "CÁLCULO SM"];
var NOMES_ABA_EXPURGO_SM  = ["EXPURGO SM", "EXPURGOS SM"];

// Nome primeiro ("CALCULOS SM"); o gid só é usado se nenhuma aba com esse nome existir.
// (O gid antigo 1599415246 passou a ser a aba BASE SMs.)
function _obterAbaCalculosChange(planilha) {
  var porNome = obterAbaChangePorNome(planilha, NOMES_ABA_CALCULOS_SM);
  if (porNome) return porNome;
  var idAba = Number(obterConfig().ID_ABA_CALCULOS_SM);
  var abas = planilha.getSheets();
  for (var i = 0; i < abas.length; i++) if (Number(abas[i].getSheetId()) === idAba) return abas[i];
  return null;
}

function _obterAbaBaseChange(planilha) {
  return obterAbaChangePorNome(planilha, [obterConfig().ABA_BASE_CHANGES, "BASE SMs", "BASES SMs"]);
}

var MESES_ABREV_CHANGE = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };

// Rótulo de dia da tabela dinâmica → "dd/MM". Aceita "1-out.", "01-out", "01/10", "01/10/2026", "2026-10-01".
// Qualquer outro texto (cabeçalho, "Total geral") → null.
function _rotuloDiaChange(texto) {
  var t = (texto || "").toString().trim();
  var dois = function (n) { n = parseInt(n, 10); return (n < 10 ? "0" : "") + n; };
  var m = t.match(/^(\d{1,2})[-\s\/]([A-Za-zÇç]{3})[a-zç]*\.?$/);
  if (m) {
    var mes = MESES_ABREV_CHANGE[normalizarNomeAbaChange(m[2])];
    return mes ? dois(m[1]) + "/" + dois(mes) : null;
  }
  m = t.match(/^(\d{1,2})\/(\d{1,2})(\/\d{2,4})?$/);
  if (m) return dois(m[1]) + "/" + dois(m[2]);
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[3] + "/" + m[2];
  return null;
}

function converterNumeroChange(valor) {
  if (typeof valor === "number") return isNaN(valor) ? 0 : valor;
  if (valor === null || typeof valor === "undefined" || valor === "") return 0;
  var texto = valor.toString().trim().replace(/\s/g, "");
  if (texto.indexOf(",") !== -1 && texto.indexOf(".") !== -1) texto = texto.replace(/\./g, "").replace(",", ".");
  else if (texto.indexOf(",") !== -1) texto = texto.replace(",", ".");
  texto = texto.replace(/[^0-9.-]/g, "");
  var numero = parseFloat(texto);
  return isNaN(numero) ? 0 : numero;
}

// Execute no editor do Apps Script para ver no log o que o módulo Changes está lendo
function diagnosticarChanges() {
  var cfg = obterConfig();
  var planilha = abrirFonte_("ID_PLANILHA_CHANGES");
  Logger.log("Planilha: " + planilha.getName());
  Logger.log("Abas: " + planilha.getSheets().map(function (a) { return a.getName() + " (gid " + a.getSheetId() + ")"; }).join(" | "));
  var calc = _obterAbaCalculosChange(planilha);
  Logger.log("Aba cálculos: " + (calc ? calc.getName() : "NÃO ENCONTRADA"));
  if (calc) {
    Logger.log("B60 (total antigo): [" + calc.getRange("B60").getDisplayValue() + "]");
    Logger.log("A2:B59 (por dia): " + JSON.stringify(calc.getRange("A2:B59").getDisplayValues().filter(function (l) { return l[0] || l[1]; })));
    Logger.log("J2:K6 (ofertas): " + JSON.stringify(calc.getRange("J2:K6").getDisplayValues()));
  }
  var exp = obterAbaChangePorNome(planilha, NOMES_ABA_EXPURGO_SM);
  Logger.log("Aba expurgo: " + (exp ? exp.getName() + " — " + exp.getLastRow() + " linhas" : "NÃO ENCONTRADA"));
  var bases = _obterAbaBaseChange(planilha);
  Logger.log("Aba bases: " + (bases ? bases.getName() + " — " + bases.getLastRow() + " linhas; cabeçalho col O: [" + bases.getRange(1, 15).getDisplayValue() + "]" : "NÃO ENCONTRADA"));
  Logger.log("Resultado enviado ao painel: " + JSON.stringify(obterDadosChange()));
}

function obterDadosChange() {
  var idExecucao = gerarIdExecucaoChange();
  var inicioExecucao = new Date().getTime();
  try {
    var cfg = obterConfig();
    var planilha = abrirFonte_("ID_PLANILHA_CHANGES");
    var abaCalculos = _obterAbaCalculosChange(planilha);
    var abaExpurgo = obterAbaChangePorNome(planilha, NOMES_ABA_EXPURGO_SM);
    var abaBases = _obterAbaBaseChange(planilha);

    if (!abaCalculos) throw new Error("A aba de cálculos de Change não foi encontrada (gid " + cfg.ID_ABA_CALCULOS_SM + " / 'CÁLCULOS SM').");

    // Tabela dinâmica em A:B — "Término real - Dia-mês" | quantidade, terminando em "Total geral".
    // Entram no gráfico só as linhas com rótulo de dia ("1-out."); o total vem da linha "Total geral".
    var faixaDiaria = abaCalculos.getRange("A2:B59").getDisplayValues();
    var diario = [["Data", "Quantidade"]];
    var total = null, celulaTotal = "";
    for (var i = 0; i < faixaDiaria.length; i++) {
      var rotulo = (faixaDiaria[i][0] || "").trim();
      if (normalizarNomeAbaChange(rotulo) === "TOTALGERAL") {
        total = converterNumeroChange(faixaDiaria[i][1]);
        celulaTotal = "B" + (i + 2);
        break;
      }
      var rotuloDia = _rotuloDiaChange(rotulo);
      if (rotuloDia) diario.push([rotuloDia, converterNumeroChange(faixaDiaria[i][1])]);
    }
    // Reserva: célula B60 (layout antigo) ou soma dos dias
    if (total === null) {
      var b60 = abaCalculos.getRange("B60").getDisplayValue();
      if (b60 !== "") { total = converterNumeroChange(b60); celulaTotal = "B60"; }
      else { total = diario.slice(1).reduce(function (s, l) { return s + l[1]; }, 0); celulaTotal = "soma dos dias"; }
    }

    // Volume = "Total geral" da tabela Violado? (G:H), como no Book (26/11/2026). A tabela por dia (A:B) às vezes
    // não é atualizada até o fim do mês (set/2026: parou em 24/09 com 150; a Violado? tem 189).
    var faixaViolado = abaCalculos.getRange("G1:H10").getDisplayValues();
    if (normalizarNomeAbaChange(faixaViolado[0][0]).indexOf("VIOLADO") === 0) {
      for (var v = 1; v < faixaViolado.length; v++) {
        if (normalizarNomeAbaChange(faixaViolado[v][0]) !== "TOTALGERAL") continue;
        var totalViolado = converterNumeroChange(faixaViolado[v][1]);
        if (totalViolado) { total = totalViolado; celulaTotal = "H" + (v + 1); }
        break;
      }
    }

    var dadosServicosOrigem = abaCalculos.getRange("J2:K6").getValues();
    var servicos = [["Oferta de Serviço", "Quantidade"]];
    for (var j = 0; j < dadosServicosOrigem.length; j++) {
      var nomeServico = dadosServicosOrigem[j][0] ? dadosServicosOrigem[j][0].toString().trim() : "";
      if (!nomeServico) continue;
      servicos.push([nomeServico, converterNumeroChange(dadosServicosOrigem[j][1])]);
    }

    // EX: mesma contagem do modal (linhas com a col. A preenchida). getLastRow() contava também
    // linhas só com formatação/fórmula vazia, e o card divergia da tabela.
    var totalEx = abaExpurgo ? _lerTabelaAba(abaExpurgo, _linhaExpurgoValida).totalLinhas : 0;

    var totalF = 0;
    if (abaBases && abaBases.getLastRow() > 1) {
      var valoresColunaO = abaBases.getRange(2, 15, abaBases.getLastRow() - 1, 1).getDisplayValues();
      for (var k = 0; k < valoresColunaO.length; k++) {
        if (normalizarNomeAbaChange(valoresColunaO[k][0]) === "SIM") totalF++;
      }
    }

    logChange(idExecucao, "RESUMO", "fim", {
      abaCalculos: abaCalculos.getName(), abaExpurgo: abaExpurgo ? abaExpurgo.getName() : null, abaBases: abaBases ? abaBases.getName() : null,
      total: total, celulaTotal: celulaTotal, ex: totalEx, f: totalF, dias: diario.length - 1, servicos: servicos.length - 1, ms: new Date().getTime() - inicioExecucao
    });
    return { sucesso: true, total: total, ex: totalEx, f: totalF, diario: diario, servicos: servicos, planilha: planilha.getName(), aba: abaCalculos.getName(),
             abaExpurgo: abaExpurgo ? abaExpurgo.getName() : "", abaBases: abaBases ? abaBases.getName() : "", celula: celulaTotal, idExecucao: idExecucao };
  } catch (erro) {
    console.error("[" + idExecucao + "] Erro em obterDadosChange: " + (erro && erro.stack ? erro.stack : erro));
    return { sucesso: false, total: 0, ex: 0, f: 0, diario: [["Data", "Quantidade"]], servicos: [["Oferta de Serviço", "Quantidade"]], mensagem: erro && erro.message ? erro.message : String(erro), idExecucao: idExecucao };
  }
}
