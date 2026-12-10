// ===================================================================================
// CONFIGURAÇÃO DO DASHBOARD
//
// 1) FONTES_POR_MES — as planilhas que mudam todo mês (Daily, Cálculos, aba da Análise de tempos,
//    Registro de Gestão de Alertas). SÓ os meses listados aqui aparecem no filtro do painel.
//    Campo vazio = fonte do mês ainda não configurada: o quadro mostra o aviso em vez de usar a
//    planilha de outro mês. Para um mês novo: copie o bloco do mês anterior e troque os links.
//
// 2) CONFIG_PADRAO — o que vale para todos os meses (RegistroINC, nomes de abas, comentários...).
//    Para trocar sem editar código, crie uma Propriedade do Script com o mesmo nome em:
//      Editor do Apps Script > Configurações do projeto > Propriedades do script
//    A propriedade, quando preenchida, tem prioridade sobre o padrão.
//
// Ao abrir, o painel mostra o ÚLTIMO MÊS FECHADO (ex.: em novembro, outubro). O usuário troca o mês
// no filtro do topo; "Todos os dados" soma os meses configurados.
// Execute mostrarConfiguracao() no editor para conferir os valores em uso.
// ===================================================================================
var FONTES_POR_MES = {
  "2026-10": {
    URL_PLANILHA_DAILY:         "https://docs.google.com/spreadsheets/d/10ZecSYkO8XRu55TrNRmmlN7TEkBJZIkTpxVLE9AIx6c/edit?gid=1664248265#gid=1664248265",
    ID_PLANILHA_CALCULOS:       "1j7ikIZnPXAOXZu2ESWoOSgsA8R8JZfUGQJV5JG_oEmM", // "Cálculos Book Operacional - Out/26": Requisições, Changes e 80x20
    ABA_ANALISE_TEMPO:          "Análise Out26 acionamento",                   // aba do mês na planilha Análise de tempos
    ID_PLANILHA_GESTAO_ALERTAS: "1cDBE06uzjQQb9S302X8ynvKje9aZB2t61ITmdiCOAXc", // Registro de Gestão de Alertas (Resumo de Indicadores e Alertas Gerais)
    // 80x20 — Total de Massivas lançado à mão (provisório). Tire a linha para ler da BASE 80X20.
    MASSIVAS_8020_MANUAL:       { n1: { qtd: 158, relacionados: 1918 }, n2: { qtd: 59, relacionados: 813 } },
    // 80x20 — coluna UC4 do Evolutivo por Torre na visão COM massivas, lançada à mão (06/11/2026).
    // Tire a linha para voltar ao cálculo pela BASE 80X20 (Código.js → _automacao8020_).
    UC4_COM_MASSIVAS_8020_MANUAL: { n1: 8, n2: 113 }
  },
  "2026-11": {
    URL_PLANILHA_DAILY:         "https://docs.google.com/spreadsheets/d/1i-opX8-qhJsRJDkW2J5fuy4DbHNDvzIBHtwdQ9Ruf9Y/edit?gid=1664248265#gid=1664248265", // "11_26.Novembro - Daily Operacional"
    ID_PLANILHA_CALCULOS:       "1xExbf43SeTnH03PdEzLmKcNIVyxnxPhgkfUlUXWoI9M", // "Cálculos Book Operacional - Nov/26"
    ABA_ANALISE_TEMPO:          "Análise Nov26 acionamento",                   // conferido em 10/11 (testarAnaliseTempo)
    // Registro de Gestão de Alertas: a MESMA planilha de outubro (acumula os meses). O painel separa os meses pela
    // coluna de data da aba Alertas Gerais (Código.js → _baseAlertasDoMes_).
    ID_PLANILHA_GESTAO_ALERTAS: "1cDBE06uzjQQb9S302X8ynvKje9aZB2t61ITmdiCOAXc"
  }
};

var CONFIG_PADRAO = {
  ID_ABA_CALCULOS_SM:       "162913247",   // reserva: a aba é procurada primeiro pelo nome "CALCULOS SM"
  ABA_BASE_CHANGES:         "BASE SMs",    // tabela do modal de Changes e contagem de Falhas (col. O)
  ABA_BASE_REQUISICOES:     "",            // tabela do modal de Requisições; vazio = mostra o resumo da CÁLCULOS REQ
  ABA_BASE_REQ_INDICADORES: "BASE REQUISIÇÕES", // cards/gráficos da análise detalhada na página Requisições (1 linha = 1 RITM)
  // Incidentes Críticos (SEV 0/1) e SLA SEV 3: de onde vêm.
  //   "IC_SEV3"     = planilha Daily do mês › aba ABA_IC_SEV3 (preenchida pelo extrator do Chat) — PADRÃO desde 06/11/2026
  //   "REGISTROINC" = Registro de Incidentes › RegistroINC (fonte antiga; fica como reserva)
  FONTE_INCIDENTES:         "IC_SEV3",
  ABA_IC_SEV3:              "IC + SEV 3",
  ID_PLANILHA_REGISTRO_INC: "1PlCM6BTdHFso7ZgA48uk60M0_YwA-SIfltHP-N4RIN4",
  ABA_REGISTRO_INC:         "RegistroINC",
  LINHA_INICIO_INC:         "1689",   // só otimiza a leitura; o filtro real é pelo período (Col H)
  ABA_SLA_RESOLUCAO:        "Incidentes SLA Resolução", // planilha Daily, linha 35 (P1–P5)
  ABA_SLA_RESPOSTA:         "SLA Resposta",       // vazio = dados de resposta ainda não existem → painel mostra "em breve". Ex.: "SLA Resposta"
  ABA_RESUMO_ALERTAS:       "Resumo de Indicadores", // % Dia em C7 e % Noite em D7 (Dia x Noite); C13:C15 = Promovidos a IC (SEV 0, 1, 3)
  ABA_BASE_ALERTAS:         "Alertas Gerais", // col. W = Houve Intervenção Técnica? (conta só Sim e Não) · col. Y = War Room
  ABA_CONSOLIDADO_ALERTAS:  "Alertas Consolidado", // base das fórmulas do Resumo: Dia x Noite e War Room (soma da col. F)
  // A planilha de alertas acumula todos os meses: o painel conta só as linhas do mês, pela coluna de data.
  // H = Horário Real de Início do Alerta (vale para Alertas Gerais e Alertas Consolidado). Vazio = achada sozinha.
  COLUNA_DATA_BASE_ALERTAS:  "H",
  // M = Turno de Início do Alerta ("A - Dia", "B - Noite"...) — mesma coluna das fórmulas C7:C8 do Resumo.
  COLUNA_TURNO_BASE_ALERTAS: "M",
  ID_PLANILHA_ANALISE_TEMPO: "1Ojr4pf3UpfTKAYfYe4DZ-O6ixg2gdogQjVPTxPklAxo", // Análise de tempos (a ABA é do mês: FONTES_POR_MES)
  ABA_8020:                 "CALCULOS 80X20 C/ EXPURGOS", // A = dia, B = N1, C = N2, D = Total; dias a partir da linha 3
  ABA_8020_SEM_MASSIVAS:    "CALCULOS 80X20 C/ EXPURGOS S/ MASSIVAS", // mesma estrutura, visão "Sem massivas"
  ABA_8020_TORRE:           "SOLUCAO POR TORRE 80X20",              // TORRE | TOTAL | N1 | %N1 | N2 | %N2
  ABA_8020_TORRE_SEM_MASSIVAS: "SOLUCAO POR TORRE 80X20 S/ MASSIVAS",
  ABA_8020_BASE:            "BASE 80X20",                 // 1 linha = 1 chamado (total de massivas: col. R e S)
  ABA_8020_BASE_SEM_MASSIVAS: "BASE 80x20 SEM MASSIVAS",  // mesma base sem os chamados de massivas (impacto das massivas)
  ABA_8020_EXPURGOS:        "BASE EXPURGOS 80x20",        // motivos do expurgo em O:P
  // Priorizações (página Priorizações): uma planilha para todos os meses, filtrada pela data (col. B). Ver Priorizacoes.js
  ID_PLANILHA_PRIORIZACOES: "1wmLqhDxjLsIkaZxcoOH6kv3gdEjnGTMJDwto8rhtJoc",
  ABA_PRIORIZACOES:         "Registro",                   // A Quantidade · B Data · C Abrangência · H Grupo Resolvedor · R Serviço
  // C-SAT: os 3 arquivos são .xlsx no Drive. Um gatilho diário converte cada um numa cópia Planilha Google
  // (CsatBases.js); o painel lê a cópia. Aqui ficam os IDs dos .xlsx ORIGINAIS e as abas.
  ID_XLSX_CSAT_ENQUETES:    "1feuOAYjsnxKWijUICW9Xj_znVF12IvsZ",  // Enquete Malasia.xlsx
  ABA_CSAT_ENQUETES:        "base",
  ID_XLSX_CSAT_MALASIA:     "1IAyC7suo3A_Hx02QCfcti8IcRzw5PAs5",  // BASE MALASIA.xlsx (atendimentos; liga pelo Protocolo)
  ABA_CSAT_MALASIA:         "BASE MALASIA",
  ID_XLSX_CSAT_ANALISTAS:   "18XhADeWn7fy08VWuSmSW_ukoC8o4N_uk",  // Analistas Enquetes.xlsx
  ABA_CSAT_ANALISTAS:       "Planilha1",
  // Comentários dos usuários sobre os quadros do painel (MVP: página 80x20).
  // A = comentário · B = nome do usuário · C = data · D = campo de inclusão (página › quadro). Ver Comentarios.js
  ID_PLANILHA_COMENTARIOS:  "1s1BdvOp4bLNUQxCOA2ZATvAg3aoyH8f1UcqkuDlCV9g",
  ABA_COMENTARIOS:          ""            // vazio = primeira aba da planilha
};

// Chaves usadas pelo código que vêm do mês (FONTES_POR_MES): ID_PLANILHA_CALCULOS vale para as três
// planilhas de Requisições/Changes/80x20 e ID_PLANILHA_GESTAO_ALERTAS para Resumo e Base de alertas.
var CHAVES_DO_MES_ = {
  URL_PLANILHA_DAILY:         "URL_PLANILHA_DAILY",
  ID_PLANILHA_REQUISICOES:    "ID_PLANILHA_CALCULOS",
  ID_PLANILHA_CHANGES:        "ID_PLANILHA_CALCULOS",
  ID_PLANILHA_8020:           "ID_PLANILHA_CALCULOS",
  ABA_ANALISE_TEMPO:          "ABA_ANALISE_TEMPO",
  ID_PLANILHA_GESTAO_ALERTAS: "ID_PLANILHA_GESTAO_ALERTAS",
  ID_PLANILHA_BASE_ALERTAS:   "ID_PLANILHA_GESTAO_ALERTAS"
};

var NOMES_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                   "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

var _configCache = null;
var _mesContexto_ = null; // "yyyy-MM" ou "todos" — definido no início de cada chamada (Meses.js → obterDadosPainel)

// ----- Meses do filtro -----
// Só entra no filtro o mês com as fontes principais preenchidas (Daily e Cálculos). Mês ainda vazio
// (ex.: novembro antes de alguém colar os links) não aparece — nem no filtro nem em "Todos os dados".
// Fontes de cada mês. Com a Matriz configurada (Propriedade ID_MATRIZ_DAILY — Etl.js), vêm da aba CFG_FONTES;
// sem ela (ou se a leitura falhar), vêm do FONTES_POR_MES acima, que fica como RESERVA.
var _fontesMemo_ = null;
function fontesPorMes_() {
  if (_fontesMemo_) return _fontesMemo_;
  var daMatriz = null;
  try { daMatriz = lerFontesMatriz_(); } catch (e) { Logger.log("[Config] CFG_FONTES da Matriz indisponível — usando FONTES_POR_MES: " + e.message); }
  _fontesMemo_ = daMatriz && Object.keys(daMatriz).length ? daMatriz : FONTES_POR_MES;
  return _fontesMemo_;
}
function situacaoMes_(chave) {
  var f = fontesPorMes_()[chave] || {};
  return String(f.SITUACAO || "").toUpperCase() === "FECHADO" ? "FECHADO" : "ABERTO";
}

function _mesConfigurado_(chave) {
  var f = fontesPorMes_()[chave] || {};
  return !!(String(f.URL_PLANILHA_DAILY || "").trim() && String(f.ID_PLANILHA_CALCULOS || "").trim());
}
function mesesDisponiveis() {
  var todos = Object.keys(fontesPorMes_()).sort();
  var ok = todos.filter(_mesConfigurado_);
  return ok.length ? ok : todos;
}

function _doisDigitos_(n) { return (n < 10 ? "0" : "") + n; }

// Mês ATUAL (o de hoje), pedido em 26/11/2026 — antes era o último mês fechado. Se o mês atual não estiver
// configurado (CFG_FONTES), o mais recente antes dele.
function mesPadrao_() {
  var lista = mesesDisponiveis();
  var atual = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM");
  var candidatos = lista.filter(function (k) { return k <= atual; });
  return candidatos.length ? candidatos[candidatos.length - 1] : lista[0];
}

// Chave do filtro: "yyyy-MM" (um mês), "todos" ou vários meses separados por vírgula ("2026-10,2026-11").
// Vários meses: só os configurados, sem repetir e em ordem. Um só vira a chave do mês; todos viram "todos";
// nenhum válido vira o mês padrão.
function mesValido_(mes) {
  if (mes === "todos") return "todos";
  var lista = mesesDisponiveis();
  if (String(mes || "").indexOf(",") === -1) return lista.indexOf(mes) !== -1 ? mes : mesPadrao_();
  var escolhidos = lista.filter(function (m) { return String(mes).split(",").map(function (x) { return x.trim(); }).indexOf(m) !== -1; });
  if (!escolhidos.length) return mesPadrao_();
  if (escolhidos.length === 1) return escolhidos[0];
  if (escolhidos.length === lista.length) return "todos";
  return escolhidos.join(",");
}

// Mais de um mês ("todos" ou uma lista): os números são a soma dos meses (Meses.js → calcularTodosOsMeses_)
function ehConsolidado_(chave) { return chave === "todos" || String(chave || "").indexOf(",") !== -1; }

// Meses que uma chave do filtro representa
function mesesDaChave_(chave) {
  if (chave === "todos") return mesesDisponiveis();
  return String(chave).split(",");
}

var NOMES_MESES_CURTOS_ = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function rotuloMes_(chave) {
  if (chave === "todos") {
    var l = mesesDisponiveis();
    return "Todos os dados (" + rotuloMes_(l[0]) + " a " + rotuloMes_(l[l.length - 1]) + ")";
  }
  if (String(chave).indexOf(",") !== -1) return rotuloVariosMeses_(String(chave).split(","));
  var p = String(chave).split("-");
  return NOMES_MESES[parseInt(p[1], 10) - 1] + "/" + p[0];
}

// Vários meses: seguidos = "Agosto/2026 a Outubro/2026 (3 meses)"; com buraco = "Ago/2026 + Out/2026"
function rotuloVariosMeses_(meses) {
  var indice = function (m) { var p = m.split("-"); return parseInt(p[0], 10) * 12 + parseInt(p[1], 10) - 1; };
  var seguidos = meses.every(function (m, i) { return i === 0 || indice(m) === indice(meses[i - 1]) + 1; });
  if (seguidos) return rotuloMes_(meses[0]) + " a " + rotuloMes_(meses[meses.length - 1]) + " (" + meses.length + " meses)";
  return meses.map(function (m) { var p = m.split("-"); return NOMES_MESES_CURTOS_[parseInt(p[1], 10) - 1] + "/" + p[0]; }).join(" + ");
}

// Lista para o filtro do topo: os meses configurados + "Todos os dados"
function opcoesFiltroMes_() {
  return mesesDisponiveis().map(function (k) { return { valor: k, rotulo: rotuloMes_(k) }; })
    .concat([{ valor: "todos", rotulo: "Todos os dados" }]);
}

// Define o mês das próximas leituras (obterConfig / obterPeriodo) nesta execução
function definirMesPainel_(mes) {
  _mesContexto_ = mesValido_(mes);
  _configCache = null;
}
function mesAtualPainel_() { return _mesContexto_ || mesPadrao_(); }

function obterConfig() {
  if (_configCache) return _configCache;
  var props = PropertiesService.getScriptProperties().getProperties();
  var cfg = {};
  Object.keys(CONFIG_PADRAO).forEach(function (chave) {
    var valor = props[chave];
    cfg[chave] = (valor !== undefined && valor !== null && String(valor).trim() !== "") ? String(valor).trim() : CONFIG_PADRAO[chave];
  });
  // Fontes do mês (sem cair no padrão: mês sem fonte fica vazio e o quadro avisa)
  var mes = mesAtualPainel_(), fontes = fontesPorMes_()[mes] || {};
  Object.keys(CHAVES_DO_MES_).forEach(function (chave) { cfg[chave] = String(fontes[CHAVES_DO_MES_[chave]] || "").trim(); });
  cfg.MES_CHAVE = mes;
  _configCache = cfg;
  return cfg;
}

// Valor obrigatório de uma fonte do mês; vazio = erro com a explicação de onde preencher
function exigirFonte_(chave) {
  var cfg = obterConfig(), valor = cfg[chave];
  if (!valor) {
    var mes = cfg.MES_CHAVE;
    throw new Error("Fonte de " + (mes === "todos" ? "Todos os dados" : rotuloMes_(mes)) + " ainda não configurada: " +
      (CHAVES_DO_MES_[chave] || chave) + (idMatriz_() ? " (Matriz › aba CFG_FONTES › linha " + mes + ")." : " (Config.js › FONTES_POR_MES › " + mes + ")."));
  }
  return valor;
}

// Abre a planilha de uma fonte do mês (aceita ID ou link)
function abrirFonte_(chave) {
  var v = exigirFonte_(chave);
  return v.indexOf("http") === 0 ? SpreadsheetApp.openByUrl(v) : SpreadsheetApp.openById(v);
}

// Período de referência: [inicio, fim) — do dia 1 do mês até o dia 1 do mês seguinte.
// "todos" ou vários meses: do 1º dia do primeiro mês até o fim do último (os quadros somam mês a mês,
// então um buraco na seleção — ex.: out + dez — não entra na soma).
function obterPeriodo() {
  var chave = mesAtualPainel_();
  var lista = mesesDaChave_(chave);
  var ini = lista[0].split("-"), fim = lista[lista.length - 1].split("-");
  var anoIni = parseInt(ini[0], 10), mesIni = parseInt(ini[1], 10), anoFim = parseInt(fim[0], 10), mesFim = parseInt(fim[1], 10);
  return {
    chave: chave,
    mes: mesIni,
    ano: anoIni,
    inicio: new Date(anoIni, mesIni - 1, 1),
    fim: new Date(anoFim, mesFim, 1),
    rotulo: rotuloMes_(chave)
  };
}

function mostrarConfiguracao() {
  var props = PropertiesService.getScriptProperties().getProperties();
  var origemFontes = fontesPorMes_() === FONTES_POR_MES ? "Config.js › FONTES_POR_MES (reserva)" : "Matriz › CFG_FONTES";
  Logger.log("Fontes dos meses vêm de: " + origemFontes);
  Logger.log("Meses do filtro: " + mesesDisponiveis().map(rotuloMes_).join(", ") + " · mês ao abrir (último fechado): " + rotuloMes_(mesPadrao_()));
  var fora = Object.keys(fontesPorMes_()).filter(function (k) { return mesesDisponiveis().indexOf(k) === -1; });
  if (fora.length) Logger.log("Fora do filtro (Daily ou Cálculos vazios): " + fora.map(rotuloMes_).join(", "));
  mesesDisponiveis().forEach(function (m) {
    definirMesPainel_(m);
    var cfg = obterConfig();
    Logger.log("— " + rotuloMes_(m) + " [" + situacaoMes_(m) + "]: " + Object.keys(CHAVES_DO_MES_).map(function (k) { return k + "=" + (cfg[k] || "(VAZIO — não configurado)"); }).join(" · "));
  });
  definirMesPainel_(mesPadrao_());
  var cfg = obterConfig();
  Object.keys(CONFIG_PADRAO).forEach(function (chave) {
    var origem = (props[chave] !== undefined && String(props[chave]).trim() !== "") ? "propriedade" : "padrão";
    Logger.log(chave + " = " + cfg[chave] + "  (" + origem + ")");
  });
}
