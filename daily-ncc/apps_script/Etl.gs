// ===================================================================================
// ETL DO DAILY NCC — MATRIZ ÚNICA
// Estudo: estudos\Estudo - Matriz Única com ETL Daily NCC.md (Fases 1 e 2)
//
// O robô de 5 min (gatilho atualizarCachePainel → executarEtl) faz, a cada rodada:
//   1. Lê a aba CFG_FONTES da Matriz (meses, links e Situação ABERTO/FECHADO).
//   2. Para cada mês, olha a DATA DE MODIFICAÇÃO de cada planilha de origem (rápido, sem abrir a planilha).
//      Nada mudou → reaproveita o pacote anterior. Mudou (ou passou ETL_IDADE_MAX_MIN) → recalcula o mês
//      com as MESMAS funções de cálculo do painel (Código.js etc.). Mês FECHADO não é recalculado sozinho.
//   3. Grava na Matriz: OURO_PACOTES (o pacote que o painel lê), OURO_INDICADORES (os números, legíveis),
//      LOG_EXECUCOES e LOG_FRESCOR. Grava também no CacheService (leitura rápida do painel).
//   Uma função com erro mantém o último valor bom dela (o quadro não zera) e o erro vai para o log.
//
// Uso no editor (uma vez):  criarMatrizDaily()      → cria a planilha Matriz e as abas (ou completa as abas)
// Rodar agora:              executarEtlAgora()      → recalcula os meses ABERTOS e grava
// Mês fechado:              reprocessarMes("2026-10") · reprocessarTudo()
// Conferência:              diagnosticarMatriz()
// ===================================================================================

var ETL_VERSAO_REGRAS = 4;        // suba 1 quando mudar uma regra de cálculo e rode reprocessarTudo() · 2 = Dia x Noite por dia nos alertas (25/11/2026) · 3 = semanas do C-SAT de domingo a sábado (02/12/2026) · 4 = oferta de serviço dos ECABs (04/12/2026)
var ETL_MAX_MESES_NOVOS = 3;      // mês FECHADO ainda sem pacote: no máximo 3 por rodada (o resto fica para as próximas)
var ETL_IDADE_MAX_MIN = 60;       // mês ABERTO é recalculado pelo menos a cada 60 min, mesmo sem mudança detectada
var ETL_FRESCOR_MIN = 60;         // LOG_FRESCOR é regravado no máximo a cada 60 min (ou quando algo é recalculado)
var ETL_LOG_MAX_LINHAS = 3000;    // LOG_EXECUCOES guarda as últimas 3.000 linhas
var MATRIZ_CELULA_MAX_ = 45000;   // limite do Google: 50 mil caracteres por célula
var MATRIZ_CACHE_FONTES_ = "matriz:cfg_fontes:v1";

var MATRIZ_ABAS_ = {
  FONTES: "CFG_FONTES",
  PACOTES: "OURO_PACOTES",
  INDICADORES: "OURO_INDICADORES",
  EXECUCOES: "LOG_EXECUCOES",
  FRESCOR: "LOG_FRESCOR"
};
var MATRIZ_CABECALHOS_ = {
  CFG_FONTES: ["Mês (aaaa-mm)", "Link da Daily", "Link ou ID da Cálculos Book", "Aba da Análise de tempos",
               "Link ou ID do Registro de Gestão de Alertas", "Massivas N1 manual (qtd/relacionados)",
               "Massivas N2 manual (qtd/relacionados)", "UC4 N1 manual", "UC4 N2 manual", "Situação", "Observação"],
  OURO_PACOTES: ["Mês", "Calculado em", "Execução", "Versão das regras", "Assinatura das fontes", "Erros", "Partes", "Pacote (gzip base64) →"],
  OURO_INDICADORES: ["Mês", "Página", "Indicador", "Valor", "Calculado em", "Execução", "Versão das regras"],
  LOG_EXECUCOES: ["Início", "Execução", "Disparo", "Resultado", "Meses recalculados", "Meses sem mudança", "Duração (s)", "Mensagem"],
  LOG_FRESCOR: ["Fonte", "Mês", "ID", "Última modificação na origem", "Verificado em", "Horas sem mudança"]
};
var ETL_PAGINAS_ = {
  obterDadosGraficoDiario: "Incidentes Críticos", obterDadosSEV3: "SEV 3", obterDadosAlertas: "Gestão de Alertas",
  obterDadosEcab: "ECABs", obterDadosRequisicoes: "Requisições", obterDadosBaseRequisicoes: "Requisições (análise)",
  obterDadosChange: "Changes", obterDadosSlaResolucaoResposta: "Resposta e Resoluções", obterDadosAnaliseTempo: "Análise de Tempo",
  obterDados8020: "80x20", obterDadosPriorizacoes: "Priorizações", obterDadosCsat: "C-SAT"
};

// ---------- Matriz: abrir e ler a configuração ----------
function idMatriz_() { return PropertiesService.getScriptProperties().getProperty("ID_MATRIZ_DAILY") || ""; }

var _matrizMemo_ = null;
function abrirMatriz_() {
  if (_matrizMemo_) return _matrizMemo_;
  var id = idMatriz_();
  if (!id) return null;
  _matrizMemo_ = SpreadsheetApp.openById(_idDeLinkOuId_(id));
  return _matrizMemo_;
}

function _idDeLinkOuId_(v) {
  var m = String(v || "").match(/\/d\/([-\w]{20,})/);
  return m ? m[1] : String(v || "").trim();
}

// CFG_FONTES → { "2026-11": { URL_PLANILHA_DAILY, ID_PLANILHA_CALCULOS, ABA_ANALISE_TEMPO, ID_PLANILHA_GESTAO_ALERTAS,
//                             MASSIVAS_8020_MANUAL?, UC4_COM_MASSIVAS_8020_MANUAL?, SITUACAO } } — mesmo formato do FONTES_POR_MES
// Fica 15 min no CacheService (o ETL renova a cada rodada). null = Matriz não configurada.
function lerFontesMatriz_() {
  var id = idMatriz_();
  if (!id) return null;
  var cache = CacheService.getScriptCache(), txt = cache.get(MATRIZ_CACHE_FONTES_);
  if (txt) return JSON.parse(txt);
  var aba = abrirMatriz_().getSheetByName(MATRIZ_ABAS_.FONTES);
  if (!aba) throw new Error("a aba " + MATRIZ_ABAS_.FONTES + " não existe na Matriz — rode criarMatrizDaily().");
  var tz = Session.getScriptTimeZone(), ult = aba.getLastRow(), saida = {};
  if (ult >= 2) {
    var faixa = aba.getRange(2, 1, ult - 1, 11), vals = faixa.getValues(), exib = faixa.getDisplayValues();
    for (var i = 0; i < vals.length; i++) {
      var mes = vals[i][0] instanceof Date ? Utilities.formatDate(vals[i][0], tz, "yyyy-MM") : String(exib[i][0]).trim();
      if (!/^\d{4}-\d{2}$/.test(mes)) continue;
      var l = exib[i].map(function (x) { return String(x || "").trim(); });
      var f = {
        URL_PLANILHA_DAILY: l[1], ID_PLANILHA_CALCULOS: l[2], ABA_ANALISE_TEMPO: l[3], ID_PLANILHA_GESTAO_ALERTAS: l[4],
        SITUACAO: l[9].toUpperCase() === "FECHADO" ? "FECHADO" : "ABERTO"
      };
      var n1 = _qtdRelacionados_(l[5]), n2 = _qtdRelacionados_(l[6]);
      if (n1 && n2) f.MASSIVAS_8020_MANUAL = { n1: n1, n2: n2 };
      if (l[7] !== "" && l[8] !== "") f.UC4_COM_MASSIVAS_8020_MANUAL = { n1: _numeroBr_(l[7]), n2: _numeroBr_(l[8]) };
      saida[mes] = f;
    }
  }
  cache.put(MATRIZ_CACHE_FONTES_, JSON.stringify(saida), 900);
  return saida;
}
// "158/1918" ou "158 / 1.918" → { qtd: 158, relacionados: 1918 }
function _qtdRelacionados_(t) {
  var m = String(t || "").match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/);
  return m ? { qtd: _numeroBr_(m[1]), relacionados: _numeroBr_(m[2]) } : null;
}
function _numeroBr_(t) { return Number(String(t).replace(/\./g, "").replace(",", ".")) || 0; }

// ---------- Criar a Matriz (rodar uma vez no editor) ----------
// Sem a Propriedade ID_MATRIZ_DAILY: cria a planilha "Matriz Daily NCC" no seu Drive e grava o ID.
// Com ela (ex.: você criou a planilha num Drive compartilhado e colou o ID): só cria/completa as abas.
function criarMatrizDaily() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("ID_MATRIZ_DAILY"), ss;
  if (id) {
    ss = SpreadsheetApp.openById(_idDeLinkOuId_(id));
    Logger.log("Matriz já configurada: " + ss.getUrl() + " — conferindo as abas.");
  } else {
    ss = SpreadsheetApp.create("Matriz Daily NCC");
    props.setProperty("ID_MATRIZ_DAILY", ss.getId());
    Logger.log("Matriz criada: " + ss.getUrl() + " (Propriedade ID_MATRIZ_DAILY gravada).");
  }
  Object.keys(MATRIZ_CABECALHOS_).forEach(function (nome) { _garantirAba_(ss, nome, MATRIZ_CABECALHOS_[nome]); });
  ss.getSheets().forEach(function (a) {
    if (!MATRIZ_CABECALHOS_[a.getName()] && a.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(a);
  });

  var cfg = ss.getSheetByName(MATRIZ_ABAS_.FONTES);
  cfg.getRange("A:A").setNumberFormat("@");   // "2026-11" não pode virar data
  cfg.getRange("F:G").setNumberFormat("@");   // "158/1918" não pode virar data/fração
  cfg.getRange("J2:J500").setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["ABERTO", "FECHADO"], true).build());
  if (cfg.getLastRow() < 2) {
    var tz = Session.getScriptTimeZone(), mesHoje = Utilities.formatDate(new Date(), tz, "yyyy-MM");
    var linhas = Object.keys(FONTES_POR_MES).sort().map(function (mes) {
      var f = FONTES_POR_MES[mes], ma = f.MASSIVAS_8020_MANUAL, uc = f.UC4_COM_MASSIVAS_8020_MANUAL;
      return [mes, f.URL_PLANILHA_DAILY || "", f.ID_PLANILHA_CALCULOS || "", f.ABA_ANALISE_TEMPO || "", f.ID_PLANILHA_GESTAO_ALERTAS || "",
              ma ? ma.n1.qtd + "/" + ma.n1.relacionados : "", ma ? ma.n2.qtd + "/" + ma.n2.relacionados : "",
              uc ? uc.n1 : "", uc ? uc.n2 : "", mes < mesHoje ? "FECHADO" : "ABERTO", "copiado do Config.js em " + Utilities.formatDate(new Date(), tz, "dd/MM/yyyy")];
    });
    if (linhas.length) cfg.getRange(2, 1, linhas.length, linhas[0].length).setValues(linhas);
    Logger.log("CFG_FONTES preenchida com " + linhas.length + " mês(es) do Config.js. Confira a coluna Situação.");
  }
  ss.getSheetByName(MATRIZ_ABAS_.PACOTES).setColumnWidths(8, 1, 120);
  CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
  Logger.log("Próximo passo: executarEtlAgora() e depois diagnosticarMatriz().");
}

function _garantirAba_(ss, nome, cabecalhos) {
  var aba = ss.getSheetByName(nome) || ss.insertSheet(nome);
  if (aba.getMaxColumns() < cabecalhos.length) aba.insertColumnsAfter(aba.getMaxColumns(), cabecalhos.length - aba.getMaxColumns());
  var atual = aba.getRange(1, 1, 1, cabecalhos.length).getDisplayValues()[0];
  if (atual.join("") === "") {
    aba.getRange(1, 1, 1, cabecalhos.length).setValues([cabecalhos]).setFontWeight("bold").setBackground("#e8eaed");
    aba.setFrozenRows(1);
  }
  return aba;
}

// ---------- ETL ----------
function executarEtlAgora() { return executarEtl(true, null, "manual"); }
function reprocessarMes(mes) {
  if (!mes) throw new Error('Informe o mês, ex.: reprocessarMes("2026-10")');
  return executarEtl(true, [mes], "reprocessar " + mes);
}
function reprocessarTudo() { return executarEtl(true, "todos-fechados-inclusive", "reprocessar tudo"); }

// forcar = true: recalcula os meses ABERTOS mesmo sem mudança.
// mesesForcados = ["2026-10"]: recalcula também esses meses (inclusive FECHADOS). "todos-fechados-inclusive" = todos.
function executarEtl(forcar, mesesForcados, disparo) {
  forcar = forcar === true;
  disparo = disparo || (forcar ? "manual" : "gatilho");
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(forcar ? 240000 : 1000)) { Logger.log("[ETL] outra rodada em andamento — pulando."); return; }
  var tz = Session.getScriptTimeZone(), inicio = new Date(), t0 = Date.now();
  var execucao = Utilities.formatDate(inicio, tz, "yyyyMMdd-HHmmss");
  var recalculados = [], semMudanca = [], mensagens = [], resultado = "OK";
  try {
    // Configuração sempre fresca na rodada (e já deixa o CacheService pronto para o painel)
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = null;
    var erroMatriz = null;
    try { ss = abrirMatriz_(); } catch (e) { erroMatriz = e; mensagens.push("Matriz inacessível: " + e.message); resultado = "ERRO"; }
    // Conta sem acesso à Matriz (ex.: gatilho criado por outra pessoa): não calcula nem grava o cache. Antes ela gravava
    // um cache só com os meses do Config (sem o Book, sem jan–set e sem o histórico) e o painel alternava. 27/11/2026.
    if (erroMatriz) {
      var conta = ""; try { conta = Session.getEffectiveUser().getEmail(); } catch (eConta) { conta = "?"; }
      Logger.log("[ETL] sem acesso à Matriz (conta do gatilho: " + (conta || "?") + ") — rodada ignorada, cache não alterado.");
      return;
    }
    if (!ss) mensagens.push("Matriz não configurada (rode criarMatrizDaily) — só o cache foi atualizado.");

    var pacotesMatriz = ss ? _lerPacotesMatriz_(ss) : {};
    var memoModificacao = {}, frescor = [], porMes = {}, novosNaRodada = 0, adiados = [];
    mesesDisponiveis().forEach(function (mes) {
      var anterior = lerCachePainel_(mes) || (pacotesMatriz[mes] ? _descomprimirPacote_(pacotesMatriz[mes].b64) : null);
      var fechado = situacaoMes_(mes) === "FECHADO";
      var forcadoAqui = mesesForcados === "todos-fechados-inclusive" || (mesesForcados && mesesForcados.indexOf(mes) !== -1) || (forcar && !fechado);
      var assinatura = _assinaturaFontesMes_(mes, memoModificacao, frescor);
      var semPacote = !anterior || !anterior.dados;
      var mudou = anterior && anterior.assinatura !== assinatura;
      var velho = anterior && (Date.now() - (anterior.calculadoEm || anterior.geradoEm || 0)) > ETL_IDADE_MAX_MIN * 60000;
      var regraNova = anterior && anterior.versaoRegras !== ETL_VERSAO_REGRAS;
      var foraDaMatriz = !!ss && !pacotesMatriz[mes]; // ex.: 1ª rodada — até mês FECHADO precisa ir uma vez para a Matriz
      var recalcular = forcadoAqui || semPacote || foraDaMatriz || (!fechado && (mudou || velho || regraNova));
      if (!recalcular) { porMes[mes] = anterior; semMudanca.push(mes); return; }
      // Histórico: vários meses FECHADOS novos de uma vez estourariam os 30 min da rodada — vão aos poucos
      if (fechado && !forcadoAqui && (semPacote || foraDaMatriz)) {
        if (novosNaRodada >= ETL_MAX_MESES_NOVOS) { if (!semPacote) porMes[mes] = anterior; adiados.push(mes); return; }
        novosNaRodada++;
      }

      var pacote = _calcularPacoteMes_(mes, anterior);
      // Mês lançado no Book Executivo NCC: o painel segue o Book (_aplicarBook_, 26/11/2026)
      try { _aplicarBook_(mes, pacote.dados); } catch (eBook) { mensagens.push(rotuloMes_(mes) + ": Book não aplicado → " + eBook.message); }
      pacote.assinatura = assinatura;
      pacote.versaoRegras = ETL_VERSAO_REGRAS;
      pacote.execucao = execucao;
      porMes[mes] = pacote;
      recalculados.push(mes);
      var nErros = Object.keys(pacote.erros).length;
      if (nErros) {
        resultado = resultado === "ERRO" ? "ERRO" : "PARCIAL";
        mensagens.push(rotuloMes_(mes) + ": " + Object.keys(pacote.erros).map(function (n) { return n + " → " + pacote.erros[n]; }).join(" | "));
      }
      Logger.log("[ETL] " + rotuloMes_(mes) + " recalculado (" + (semPacote ? "sem pacote" : forcadoAqui ? "forçado" : foraDaMatriz ? "1ª gravação na Matriz" : mudou ? "fonte mudou" : velho ? "passou de " + ETL_IDADE_MAX_MIN + " min" : "regra nova") +
                 ") em " + pacote.duracaoTotalMs + " ms" + (nErros ? " · ⚠ " + nErros + " erro(s)" : ""));
    });
    if (adiados.length) mensagens.push("Meses novos para as próximas rodadas: " + adiados.join(", "));

    // "Todos os dados": soma dos pacotes dos meses (sem ler planilha)
    var dadosTodos = {}, errosTodos = {};
    FUNCOES_PAINEL_.forEach(function (nome) {
      try {
        dadosTodos[nome] = calcularTodosOsMeses_(nome, function (m) {
          var r = porMes[m] && porMes[m].dados && porMes[m].dados[nome];
          if (r === undefined) throw new Error("sem dados");
          return JSON.parse(JSON.stringify(r));
        });
      } catch (e) { errosTodos[nome] = e.message || String(e); }
    });
    var agora = Date.now();
    porMes.todos = { mes: "todos", geradoEm: agora, calculadoEm: agora, periodo: rotuloMes_("todos"), duracoesMs: {}, duracaoTotalMs: 0,
                     erros: errosTodos, dados: dadosTodos, assinatura: "", versaoRegras: ETL_VERSAO_REGRAS, execucao: execucao };
    if (recalculados.length || !pacotesMatriz.todos) recalculados.push("todos");

    // Histórico 2026 (seção no fim das páginas): a mesma série mensal em todos os pacotes
    var historico = _montarHistorico_(porMes);
    Object.keys(porMes).forEach(function (mes) { porMes[mes].historico = historico; });

    // Cache do painel: todos os pacotes, com geradoEm = agora ("dados conferidos às HH:MM")
    Object.keys(porMes).forEach(function (mes) { porMes[mes].geradoEm = agora; gravarCachePainel_(mes, porMes[mes]); });
    PropertiesService.getScriptProperties().setProperty("ETL_ULTIMA_VERIFICACAO", String(agora));

    // Matriz: só o que foi recalculado (rodada sem mudança não escreve nada na planilha)
    if (ss) {
      if (recalculados.length) {
        _gravarPacotesMatriz_(ss, recalculados.map(function (m) { return porMes[m]; }));
        _gravarIndicadoresMatriz_(ss, Object.keys(porMes).map(function (m) { return porMes[m]; }));
      }
      var props = PropertiesService.getScriptProperties(), ultFrescor = Number(props.getProperty("ETL_FRESCOR_EM") || 0);
      if (recalculados.length || agora - ultFrescor > ETL_FRESCOR_MIN * 60000) {
        _gravarFrescor_(ss, frescor);
        props.setProperty("ETL_FRESCOR_EM", String(agora));
      }
    }
  } catch (e) {
    resultado = "ERRO";
    mensagens.push(e && e.stack ? e.stack : String(e));
    Logger.log("[ETL] ERRO: " + (e && e.stack ? e.stack : e));
  } finally {
    var duracao = (Date.now() - t0) / 1000;
    var mesesRec = recalculados.filter(function (m) { return m !== "todos"; });
    if (mesesRec.length || resultado !== "OK" || disparo !== "gatilho") {
      try {
        var ssLog = abrirMatriz_();
        if (ssLog) _registrarExecucao_(ssLog, [inicio, execucao, disparo, mesesRec.length ? resultado : (resultado === "OK" ? "SEM MUDANÇA" : resultado),
          mesesRec.join(", "), semMudanca.join(", "), Math.round(duracao * 10) / 10, mensagens.join(" · ").substring(0, 45000)]);
      } catch (e2) { Logger.log("[ETL] não gravou o log: " + e2.message); }
    }
    Logger.log("[ETL] " + resultado + " · recalculados: " + (mesesRec.join(", ") || "nenhum") + " · sem mudança: " + (semMudanca.join(", ") || "nenhum") +
               " · " + duracao.toFixed(1) + " s" + (mensagens.length ? "\n   " + mensagens.join("\n   ") : ""));
    lock.releaseLock();
  }
}

// Roda as 12 funções do painel para um mês. Função com erro mantém o último valor bom (anterior).
function _calcularPacoteMes_(mes, anterior) {
  var inicioMes = Date.now(), dados = {}, duracoesMs = {}, erros = {};
  FUNCOES_PAINEL_.forEach(function (nome) {
    var t0 = Date.now(), resultado, falha = null;
    definirMesPainel_(mes);
    try {
      resultado = globalThis[nome]();
      if (resultado && (resultado.erro || resultado.sucesso === false)) falha = resultado.erro || resultado.mensagem || "retorno com erro";
    } catch (e) { falha = e.message || String(e); }
    duracoesMs[nome] = Date.now() - t0;
    if (falha) {
      erros[nome] = falha;
      if (anterior && anterior.dados && anterior.dados[nome] !== undefined) { dados[nome] = anterior.dados[nome]; return; }
    }
    if (resultado !== undefined) dados[nome] = JSON.parse(JSON.stringify(resultado)); // datas viram texto, como no cache
  });
  var agora = Date.now();
  return { mes: mes, geradoEm: agora, calculadoEm: agora, periodo: rotuloMes_(mes), duracoesMs: duracoesMs,
           duracaoTotalMs: agora - inicioMes, erros: erros, dados: dados };
}

// "id:dataDeModificação|..." de todas as planilhas que o mês lê. Muda quando qualquer uma é editada.
function _assinaturaFontesMes_(mes, memo, frescor) {
  definirMesPainel_(mes);
  var cfg = obterConfig(), props = PropertiesService.getScriptProperties();
  var csat = function (chave) { try { return (JSON.parse(props.getProperty("CSAT_CONVERTIDO_" + chave) || "null") || {}).id || ""; } catch (e) { return ""; } };
  var fontes = [
    ["Daily", cfg.URL_PLANILHA_DAILY, mes],
    ["Cálculos Book", cfg.ID_PLANILHA_REQUISICOES, mes], // = ID_PLANILHA_CALCULOS do mês (Config.js › CHAVES_DO_MES_)
    ["Análise de tempos", cfg.ID_PLANILHA_ANALISE_TEMPO, "todos os meses"],
    ["Registro de Gestão de Alertas", cfg.ID_PLANILHA_GESTAO_ALERTAS, "todos os meses"],
    ["Priorizações", cfg.ID_PLANILHA_PRIORIZACOES, "todos os meses"],
    ["C-SAT Enquete Malasia (cópia)", csat("ENQUETES"), "todos os meses"],
    ["C-SAT BASE MALASIA (cópia)", csat("MALASIA"), "todos os meses"]
  ];
  if (String(cfg.FONTE_INCIDENTES).toUpperCase() === "REGISTROINC") fontes.push(["RegistroINC", cfg.ID_PLANILHA_REGISTRO_INC, "todos os meses"]);
  return fontes.map(function (f) {
    var id = _idDeLinkOuId_(f[1]);
    if (!id) return f[0] + ":vazio";
    var jaVisto = memo.hasOwnProperty(id), mod = _modificadoEm_(id, memo);
    if (!jaVisto) frescor.push([f[0], f[2], id, mod]);
    return id + ":" + mod;
  }).join("|") + "|regras:" + ETL_VERSAO_REGRAS;
}
function _modificadoEm_(id, memo) {
  if (memo.hasOwnProperty(id)) return memo[id];
  var v;
  try { v = Drive.Files.get(id, { fields: "modifiedTime", supportsAllDrives: true }).modifiedTime; }
  catch (e) {
    try { v = DriveApp.getFileById(id).getLastUpdated().toISOString(); } catch (e2) { v = "ERRO: " + e.message; }
  }
  memo[id] = v;
  return v;
}

// ---------- Matriz: gravação ----------
// OURO_PACOTES: 1 linha por mês; o pacote (gzip base64) dividido em células de até 45 mil caracteres a partir da col. H
function _gravarPacotesMatriz_(ss, pacotes) {
  var aba = _garantirAba_(ss, MATRIZ_ABAS_.PACOTES, MATRIZ_CABECALHOS_.OURO_PACOTES);
  var ult = aba.getLastRow(), linhaDoMes = {};
  if (ult >= 2) aba.getRange(2, 1, ult - 1, 1).getValues().forEach(function (l, i) { linhaDoMes[_mesDaCelulaMatriz_(l[0])] = i + 2; });
  var proxima = Math.max(ult, 1) + 1;
  pacotes.forEach(function (p) {
    var b64 = _comprimirPacote_(p), partes = [];
    for (var i = 0; i < b64.length; i += MATRIZ_CELULA_MAX_) partes.push(b64.substring(i, i + MATRIZ_CELULA_MAX_));
    var linha = [p.mes, new Date(p.calculadoEm), p.execucao || "", p.versaoRegras || "", String(p.assinatura || "").substring(0, MATRIZ_CELULA_MAX_),
                 JSON.stringify(p.erros || {}).substring(0, MATRIZ_CELULA_MAX_), partes.length].concat(partes);
    var r = linhaDoMes[p.mes] || proxima++;
    if (aba.getMaxColumns() < linha.length) aba.insertColumnsAfter(aba.getMaxColumns(), linha.length - aba.getMaxColumns());
    aba.getRange(r, 1, 1, aba.getMaxColumns()).clearContent();
    aba.getRange(r, 1).setNumberFormat("@"); // "2026-10" fica texto (sem isso a planilha converte em data)
    aba.getRange(r, 1, 1, linha.length).setValues([linha]);
  });
}

// Mês da coluna A da OURO_PACOTES → "yyyy-MM". As linhas gravadas até 17/11/2026 viraram DATA na planilha
// ("2026-10" → 01/10/2026): sem esta conversão a leitura não achava o mês, o painel não usava a reserva da
// Matriz e o ETL recalculava todo mês a cada rodada, inclusive os FECHADOS ("1ª gravação na Matriz").
function _mesDaCelulaMatriz_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM");
  return String(v || "").trim();
}

// { mes: { b64, calculadoEm } } lido da OURO_PACOTES
function _lerPacotesMatriz_(ss) {
  var aba = ss.getSheetByName(MATRIZ_ABAS_.PACOTES), saida = {};
  if (!aba || aba.getLastRow() < 2) return saida;
  aba.getRange(2, 1, aba.getLastRow() - 1, aba.getLastColumn()).getValues().forEach(function (l) {
    var mes = _mesDaCelulaMatriz_(l[0]), n = Number(l[6]) || 0;
    if (!mes || !n) return;
    saida[mes] = { b64: l.slice(7, 7 + n).join(""), calculadoEm: l[1] instanceof Date ? l[1].getTime() : 0 };
  });
  return saida;
}

// OURO_INDICADORES: os números de cada página em linhas legíveis, de TODOS os meses — a aba é reescrita inteira a
// partir dos pacotes (sem ler o que já está lá). Até 26/11/2026 só as linhas dos meses recalculados eram trocadas, mas
// o Sheets converte "2026-11" em data e a comparação nunca achava o mês: cada recálculo ACRESCENTAVA ~5 mil linhas
// (609 mil em 26/11/2026, com rodadas de 400–1.500 s). Agora o mês vai como texto ('2026-11), a formatação é limpa
// (números não aparecem mais como data) e as linhas que sobram na grade são apagadas.
function _gravarIndicadoresMatriz_(ss, pacotes) {
  var aba = _garantirAba_(ss, MATRIZ_ABAS_.INDICADORES, MATRIZ_CABECALHOS_.OURO_INDICADORES);
  var nCol = MATRIZ_CABECALHOS_.OURO_INDICADORES.length, todas = [];
  pacotes.filter(function (p) { return p && p.dados; })
    .sort(function (a, b) { return a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0; })
    .forEach(function (p) {
      var quando = new Date(p.calculadoEm || p.geradoEm || Date.now());
      FUNCOES_PAINEL_.forEach(function (nome) {
        var r = p.dados[nome];
        if (!r || typeof r !== "object") return;
        var folhas = [];
        _achatar_(r, "", folhas, 0);
        folhas.slice(0, 400).forEach(function (f) {
          todas.push(["'" + p.mes, ETL_PAGINAS_[nome] || nome, f[0], f[1], quando, p.execucao || "", p.versaoRegras || ""]);
        });
      });
    });
  var maxLin = aba.getMaxRows();
  if (maxLin > 1) aba.getRange(2, 1, maxLin - 1, nCol).clearContent().clearFormat();
  if (todas.length) aba.getRange(2, 1, todas.length, nCol).setValues(todas);
  var manter = 1 + todas.length + 100, sobra = aba.getMaxRows() - manter; // 100 linhas vazias de folga
  if (sobra > 0) aba.deleteRows(manter + 1, sobra);
}
// Só números, sim/não e textos curtos; listas e tabelas ficam só no pacote
function _achatar_(obj, prefixo, saida, prof) {
  if (prof > 4 || obj === null || typeof obj !== "object" || Array.isArray(obj)) return;
  Object.keys(obj).forEach(function (k) {
    var v = obj[k], caminho = prefixo ? prefixo + "." + k : k;
    if (v === null || v === undefined) return;
    if (typeof v === "number" || typeof v === "boolean") saida.push([caminho, v]);
    else if (typeof v === "string" && v.length <= 120) saida.push([caminho, "'" + v]); // ' = nunca vira fórmula/data
    else if (typeof v === "object" && !Array.isArray(v)) _achatar_(v, caminho, saida, prof + 1);
  });
}

function _registrarExecucao_(ss, linha) {
  var aba = _garantirAba_(ss, MATRIZ_ABAS_.EXECUCOES, MATRIZ_CABECALHOS_.LOG_EXECUCOES);
  aba.appendRow(linha);
  var excesso = aba.getLastRow() - 1 - ETL_LOG_MAX_LINHAS;
  if (excesso > 0) aba.deleteRows(2, excesso);
}

function _gravarFrescor_(ss, frescor) {
  var aba = _garantirAba_(ss, MATRIZ_ABAS_.FRESCOR, MATRIZ_CABECALHOS_.LOG_FRESCOR);
  var agora = new Date(), nCol = MATRIZ_CABECALHOS_.LOG_FRESCOR.length;
  var linhas = frescor.map(function (f) {
    var d = /^\d{4}-/.test(f[3]) ? new Date(f[3]) : null;
    return [f[0], f[1], f[2], d || f[3], agora, d ? Math.round((agora - d) / 360000) / 10 : ""];
  });
  var ult = aba.getLastRow();
  if (ult >= 2) aba.getRange(2, 1, ult - 1, nCol).clearContent();
  if (linhas.length) aba.getRange(2, 1, linhas.length, nCol).setValues(linhas);
}

// ---------- compressão (mesmo formato do Cache.js / front) ----------
function _comprimirPacote_(p) {
  return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(p), "application/json")).getBytes());
}
function _descomprimirPacote_(b64) {
  try {
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), "application/x-gzip");
    return JSON.parse(Utilities.ungzip(blob).getDataAsString("UTF-8"));
  } catch (e) { return null; }
}

// Reserva do painel: cache vazio → pacote da OURO_PACOTES (lido com a conta de quem abre: precisa de leitura na Matriz).
// geradoEm vira a hora da última conferência do ETL, para o painel não ir buscar ao vivo à toa.
function lerPacoteMatrizComprimido_(mes) {
  var ss = abrirMatriz_();
  if (!ss) return null;
  var p = _lerPacotesMatriz_(ss)[mes];
  if (!p || !p.b64) return null;
  var pacote = _descomprimirPacote_(p.b64);
  if (!pacote) return null;
  var verificado = Number(PropertiesService.getScriptProperties().getProperty("ETL_ULTIMA_VERIFICACAO") || 0);
  pacote.geradoEm = Math.max(pacote.calculadoEm || pacote.geradoEm || 0, verificado);
  try { gravarCachePainel_(mes, pacote); } catch (e) { /* só acelera a próxima leitura */ }
  return _comprimirPacote_(pacote);
}

// ---------- Conferência ----------
function diagnosticarMatriz() {
  var id = idMatriz_();
  if (!id) { Logger.log("Matriz NÃO configurada: rode criarMatrizDaily()."); return; }
  var ss = abrirMatriz_(), tz = Session.getScriptTimeZone();
  Logger.log("Matriz: " + ss.getUrl());
  Logger.log("Fontes vêm de: " + (fontesPorMes_() === FONTES_POR_MES ? "Config.js (RESERVA — a CFG_FONTES não foi lida!)" : "CFG_FONTES"));
  mesesDisponiveis().forEach(function (m) {
    definirMesPainel_(m);
    var c = obterConfig();
    Logger.log("— " + m + " [" + situacaoMes_(m) + "] Daily=" + (c.URL_PLANILHA_DAILY ? "ok" : "VAZIO") + " · Cálculos=" + (c.ID_PLANILHA_REQUISICOES ? "ok" : "VAZIO") +
               " · Análise=" + (c.ABA_ANALISE_TEMPO || "VAZIO") + " · Alertas=" + (c.ID_PLANILHA_GESTAO_ALERTAS ? "ok" : "VAZIO"));
  });
  var pac = _lerPacotesMatriz_(ss);
  Object.keys(pac).sort().forEach(function (m) {
    var p = _descomprimirPacote_(pac[m].b64);
    Logger.log("OURO_PACOTES " + m + ": calculado em " + (pac[m].calculadoEm ? Utilities.formatDate(new Date(pac[m].calculadoEm), tz, "dd/MM HH:mm") : "?") +
               " · " + Math.round(pac[m].b64.length / 1024) + " KB · " + (p ? Object.keys(p.dados || {}).length + " quadros" : "ILEGÍVEL") +
               (p && p.erros && Object.keys(p.erros).length ? " · ⚠ erros: " + JSON.stringify(p.erros) : ""));
  });
  var ver = Number(PropertiesService.getScriptProperties().getProperty("ETL_ULTIMA_VERIFICACAO") || 0);
  Logger.log("Última conferência do ETL: " + (ver ? Utilities.formatDate(new Date(ver), tz, "dd/MM/yyyy HH:mm") + " (há " + Math.round((Date.now() - ver) / 60000) + " min)" : "nunca"));
  var gat = ScriptApp.getProjectTriggers().filter(function (g) { return g.getHandlerFunction() === "atualizarCachePainel"; });
  Logger.log("Gatilho do ETL (atualizarCachePainel): " + (gat.length ? "ativo" : "NÃO configurado — rode configurarGatilhoCachePainel()"));
}

// ===================================================================================
// HISTÓRICO 2026 — testar um mês ANTES de incluí-lo na CFG_FONTES da Matriz (25/11/2026)
// Calcula o pacote do mês EM MEMÓRIA, com as fontes de FONTES_HISTORICO_2026_, pelo mesmo _calcularPacoteMes_ do ETL,
// e escreve no registro de execução o resumo de cada quadro e os erros. NÃO grava nada (nem cache, nem Matriz) e não
// muda o filtro do painel: as fontes valem só dentro desta execução.
// Uso no editor: testarSetembro2026() — ou testarMesHistorico("2026-MM") para outro mês da lista.
// Gestão de Alertas: a base da CFG_FONTES ("Base de Dados - Gestão de Alertas") cobre de fev/2025 em diante.
// ===================================================================================
var FONTES_HISTORICO_2026_ = {
  "2026-01": { URL_PLANILHA_DAILY: "1Dvy9HfGMGJzL9Qu2gXWLX3ND_6A7hZg31MyeaJlar2w", ID_PLANILHA_CALCULOS: "1onQrIj0uCnK4jh4dj6xt4yZryCqPURFW8G8yVGwepnQ", ABA_ANALISE_TEMPO: "Análise Jan26 acionamento" },
  "2026-02": { URL_PLANILHA_DAILY: "1ESRluCLb3DPZ9T1Q4MisIElULoG629NrjVPtpAli6lc", ID_PLANILHA_CALCULOS: "1Ww8ugLgah75kM6OysGSbY4anc855_W6UnbIUSMcruLE", ABA_ANALISE_TEMPO: "Análise Fev26 acionamento" },
  "2026-03": { URL_PLANILHA_DAILY: "1L9YwlksnlNwRk4lCMurSPTJGEplZUyZ6AjBKuNStHnw", ID_PLANILHA_CALCULOS: "1zkRfeziqY3V2_dd_LSKAvAf-idjy_TTsnHf4zFta36Q", ABA_ANALISE_TEMPO: "Análise Mar26 acionamento" },
  "2026-04": { URL_PLANILHA_DAILY: "1r8_I_O9AZepMR4_gqi2N4qymPt2dtK-yJDLh_MNr-r8", ID_PLANILHA_CALCULOS: "1KvRlRMIxVg-KpAKn4WNlwOEiBK12swqCcfa6xLgRwaQ", ABA_ANALISE_TEMPO: "Análise Abr26 acionamento" },
  "2026-05": { URL_PLANILHA_DAILY: "1oFysinsGJcnYgwMqle3hrfnPpuKA31AQSAeoPA5vkPA", ID_PLANILHA_CALCULOS: "1i4UF4LtP0QcFNEjUkpdmBJjqjONmuMgFYPqyWg1J-tI", ABA_ANALISE_TEMPO: "Análise Mai26 acionamento" },
  "2026-06": { URL_PLANILHA_DAILY: "1635ZDlMuJX_iUo2UFdpI0y_qZrbTuK88CoS-92aXvAk", ID_PLANILHA_CALCULOS: "1ikHlOkNm1hBlQSZyjmt7bA4JVAspP6VhtH1VXawq2o4", ABA_ANALISE_TEMPO: "Análise Jun26 acionamento" }, // Cálculos: só existe a "Cópia de ... Jun/26"
  "2026-07": { URL_PLANILHA_DAILY: "1MvirecMY2OqDi3Xry2JVMM072z1A4jfSIalfLT9jcGs", ID_PLANILHA_CALCULOS: "1coUb4gVkpVUmzUr6NFcT9hKsfGnn2sIVRqMiL7ZK0-Q", ABA_ANALISE_TEMPO: "Análise Jul26 acionamento" },
  "2026-08": { URL_PLANILHA_DAILY: "1Gm_v0XupTdwi1HOAPGWBfLIOVZ60qmqB55WLxXi1nd4", ID_PLANILHA_CALCULOS: "1bMGX3x0xzKOmkQMLd1sCLq7IwQumL3irQqXfqjeWLm0", ABA_ANALISE_TEMPO: "Análise Ago26 acionamento" },
  "2026-09": { URL_PLANILHA_DAILY: "12rPcU4cggumWK3cSlc6gh4JnaCQ5F4G08cbscVuG9V8", ID_PLANILHA_CALCULOS: "1qej_2T1EJSrGoNB9mJYXJ-lXtQBVUPvfXfJWOCDeFk4", ABA_ANALISE_TEMPO: "Análise Set26 acionamento" }
};
var ID_REGISTRO_ALERTAS_HISTORICO_ = "10B8q4gVFfgOQiT1h_vtVjjosBI99TJNcy5Z53EeIRHg"; // "Base de Dados - Gestão de Alertas", a mesma da CFG_FONTES de out/nov (fev/2025 em diante)

function testarSetembro2026() { return testarMesHistorico("2026-09"); }

function testarMesHistorico(mes) {
  var fontes = FONTES_HISTORICO_2026_[mes];
  if (!fontes) throw new Error('Mês fora da lista FONTES_HISTORICO_2026_: ' + mes);
  var copia = {}, atuais = fontesPorMes_();
  Object.keys(atuais).forEach(function (k) { copia[k] = atuais[k]; });
  copia[mes] = { URL_PLANILHA_DAILY: fontes.URL_PLANILHA_DAILY, ID_PLANILHA_CALCULOS: fontes.ID_PLANILHA_CALCULOS,
                 ABA_ANALISE_TEMPO: fontes.ABA_ANALISE_TEMPO, ID_PLANILHA_GESTAO_ALERTAS: ID_REGISTRO_ALERTAS_HISTORICO_, SITUACAO: "FECHADO" };
  _fontesMemo_ = copia; _configCache = null; // só nesta execução
  var resumo = function (v) {
    if (v === null || v === undefined) return String(v);
    if (typeof v !== "object") return String(v);
    var partes = [];
    Object.keys(v).forEach(function (k) {
      var x = v[k];
      if (typeof x === "number" || typeof x === "boolean") partes.push(k + "=" + x);
      else if (typeof x === "string" && x.length <= 40) partes.push(k + "=" + x);
      else if (Array.isArray(x)) partes.push(k + "[" + x.length + "]");
      else if (x && typeof x === "object") {
        var nums = Object.keys(x).filter(function (j) { return typeof x[j] === "number" || (typeof x[j] === "string" && /^[\d.,]+$/.test(x[j])); })
                              .map(function (j) { return j + "=" + x[j]; });
        if (nums.length) partes.push(k + "{" + nums.slice(0, 8).join(", ") + "}");
      }
    });
    return partes.join(" · ").substring(0, 700);
  };
  try {
    var t0 = Date.now(), pacote = _calcularPacoteMes_(mes, null);
    Logger.log("===== " + rotuloMes_(mes) + " — teste em memória (nada gravado) — " + Math.round((Date.now() - t0) / 1000) + " s =====");
    FUNCOES_PAINEL_.forEach(function (nome) {
      var erro = pacote.erros[nome];
      Logger.log((erro ? "⚠ " : "✓ ") + nome + " (" + (pacote.duracoesMs[nome] || 0) + " ms)" + (erro ? " — ERRO: " + erro : "") +
                 "\n   " + resumo(pacote.dados[nome]));
    });
    Logger.log("Erros: " + Object.keys(pacote.erros).length + " de " + FUNCOES_PAINEL_.length + " quadros.");
    return pacote.erros;
  } finally {
    _fontesMemo_ = null; _configCache = null;
  }
}

// Testa de uma vez os meses de FONTES_HISTORICO_2026_ que ainda NÃO estão na CFG_FONTES (só leitura, nada gravado).
// No fim, um resumo por mês: quadros com erro e alguns números para conferir.
function testarHistoricoPendentes() {
  var naCfg = fontesPorMes_(), resumo = [];
  Object.keys(FONTES_HISTORICO_2026_).sort().reverse().forEach(function (mes) {
    if (naCfg[mes]) { resumo.push(mes + ": já está na CFG_FONTES — pulado"); return; }
    var t0 = Date.now(), erros;
    try { erros = testarMesHistorico(mes); }
    catch (e) { resumo.push(mes + ": FALHOU — " + (e && e.message ? e.message : e)); return; }
    var nomes = Object.keys(erros || {});
    resumo.push(mes + ": " + (nomes.length ? nomes.length + " quadro(s) com erro — " + nomes.map(function (n) { return n + ": " + erros[n]; }).join(" | ") : "ok") +
                " (" + Math.round((Date.now() - t0) / 1000) + " s)");
  });
  Logger.log("===== RESUMO =====\n" + resumo.join("\n"));
}

// Força o recálculo dos meses do histórico 2026 que já estão na CFG_FONTES e na Matriz (grava Matriz + cache, como o gatilho).
// Use depois de mudar regra de leitura das planilhas antigas — mês FECHADO não é recalculado sozinho.
function reprocessarHistorico2026() {
  CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_); _fontesMemo_ = null; // CFG_FONTES fresca (linhas recém-incluídas)
  var naCfg = mesesDisponiveis(), ss = abrirMatriz_(), naMatriz = ss ? _lerPacotesMatriz_(ss) : {};
  // Só os que já têm pacote na Matriz; os novos o gatilho calcula sozinho (ETL_MAX_MESES_NOVOS por rodada)
  var meses = Object.keys(FONTES_HISTORICO_2026_).filter(function (m) { return naCfg.indexOf(m) !== -1 && naMatriz[m]; });
  Logger.log("Reprocessando: " + (meses.join(", ") || "nenhum"));
  return executarEtl(true, meses, "reprocessar histórico 2026"); // true: espera até 4 min se o gatilho estiver rodando
}

// ---------- Conferência com o Book Executivo NCC ----------
// compararComBook(): para cada mês que está no Book e na Matriz, compara o número do painel (pacote da OURO_PACOTES)
// com o lançado na planilha Book Executivo NCC e grava a aba CONF_BOOK da Matriz (Mês | Página | Indicador | Painel |
// Book | Situação). Só lê o Book; não mexe em pacote, cache nem filtro. No registro sai o resumo por mês.
var ID_BOOK_EXECUTIVO_NCC_ = "1B5gJzAjjHkjUUOvIvOKFoCaSSs2QomYJigaKReep0vo";
// compararComBookAplicado(): ensaio — aplica o Book em memória (_aplicarBook_) antes de comparar; não grava pacote nem cache.
function compararComBookAplicado() { return compararComBook(true); }
function compararComBook(aplicarAntes) {
  var book = SpreadsheetApp.openById(ID_BOOK_EXECUTIVO_NCC_), ss = abrirMatriz_();
  if (!ss) throw new Error("Matriz não configurada.");
  var pacotes = _lerPacotesMatriz_(ss);
  // Abas do Book com 1 linha por mês: { "2026-10": [valores exibidos da linha] }
  var serie = function (nomeAba) {
    var aba = book.getSheetByName(nomeAba), m = {};
    if (!aba) return m;
    aba.getDataRange().getDisplayValues().forEach(function (l) { var k = String(l[0]).trim(); if (/^\d{4}-\d{2}$/.test(k)) m[k] = l; });
    return m;
  };
  var B = {
    ind: serie("NCC_Indicadores"), ic: serie("NCC_IC"), sev3: serie("NCC_SEV3"), p8020: serie("NCC_8020"),
    sem: serie("NCC_TT_8020_SemMassiva"), ga: serie("NCC_GA"), gaIe: serie("NCC_GA_Alerta_IE"), chg: serie("NCC_Changes"),
    req: serie("NCC_TT_REQ"), ecab: serie("NCC_IC_ECAB"), icOrig: serie("NCC_IC_Origem"), icChg: serie("NCC_IC_CHG_SLA"),
    sev3Orig: serie("NCC_SEV3_Origem"), csat: serie("NCC_CSAT_3Meses"), tempo: serie("NCC_Tempo_Acionamento")
  };
  var priorBook = {}, abaPrior = book.getSheetByName("NCC_Priorizacoes_Cards");
  if (abaPrior) abaPrior.getDataRange().getDisplayValues().forEach(function (l) {
    if (_normalizarTextoInc(l[0]).indexOf("TOTAL DE PRIORIZ") === 0) priorBook[String(l[2]).trim()] = ["", l[1]];
  });
  var minutos = function (t) { var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(t || "").trim()); return m ? Number(m[1]) * 60 + Number(m[2]) + (Number(m[3]) || 0) / 60 : null; };
  // "1.257" → 1257 · "96,67%" → 96.67 · "-" ou vazio → null
  var num = function (t) {
    t = String(t === null || t === undefined ? "" : t).trim();
    if (!t || t === "-") return null;
    t = t.replace(/%$/, "").replace(/\s/g, "");
    if (/,/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    var n = Number(t);
    return isNaN(n) ? null : n;
  };
  var pct = function (a, b) { return b ? a / b * 100 : null; };
  // Valor da linha "rótulo" de uma tabela [["Origem","Quantidade"],["Tecnologia",3],...]
  var daTabela = function (tab, rotulo) {
    var alvo = _normalizarTextoInc(rotulo), achou = null;
    (tab || []).slice(1).forEach(function (l) { if (achou === null && _normalizarTextoInc(l[0]).indexOf(alvo) === 0) achou = Number(l[1]) || 0; });
    return achou === null ? 0 : achou;
  };
  var saida = [["Mês", "Página", "Indicador", "Painel", "Book", "Situação"]], resumo = {};
  var comparar = function (mes, pagina, indicador, painel, linhaBook, col, ehPct) {
    if (!linhaBook) return;
    var vb = num(linhaBook[col]);
    var vp = painel === null || painel === undefined || isNaN(painel) ? null : Number(painel);
    var situacao;
    if (vb === null && vp === null) situacao = "ok (vazio)";
    else if (vb === null) situacao = "sem no Book";
    else if (vp === null) situacao = "sem no painel";
    else situacao = (ehPct ? Math.abs(Math.round(vp * 100) - Math.round(vb * 100)) <= 1 : Math.round(vp) === Math.round(vb)) ? "ok" : "DIFERENTE";
    saida.push([mes, pagina, indicador, vp === null ? "" : (ehPct ? Math.round(vp * 100) / 100 : vp), linhaBook[col], situacao]);
    var r = resumo[mes] || (resumo[mes] = { ok: 0, dif: [] });
    if (situacao.indexOf("ok") === 0) r.ok++;
    else r.dif.push(pagina + " › " + indicador + " (painel " + (vp === null ? "-" : Math.round(vp * 100) / 100) + " x Book " + linhaBook[col] + ")");
  };
  var compararTempo = function (mes, indicador, txtPainel, txtBook) {
    if (!txtBook) return;
    var a = minutos(txtPainel), b = minutos(txtBook);
    var sit = a === null && b === null ? "ok (vazio)" : b === null ? "sem no Book" : a === null ? "sem no painel" : Math.abs(a - b) < 0.02 ? "ok" : "DIFERENTE";
    saida.push([mes, "Análise de Tempo", indicador, txtPainel || "", txtBook, sit]);
    var r = resumo[mes] || (resumo[mes] = { ok: 0, dif: [] });
    if (sit.indexOf("ok") === 0) r.ok++; else r.dif.push("Análise de Tempo › " + indicador + " (painel " + (txtPainel || "-") + " x Book " + txtBook + ")");
  };
  var meses = Object.keys(B.ic).filter(function (m) { return pacotes[m]; }).sort();
  meses.forEach(function (mes) {
    var d = (_descomprimirPacote_(pacotes[mes].b64) || {}).dados || {};
    if (aplicarAntes === true) _aplicarBook_(mes, d);
    var ic = d.obterDadosGraficoDiario || {}, sla = ic.sla || {}, s0 = sla.sev0 || {}, s1 = sla.sev1 || {}, s3 = ic.slaSev3 || {};
    var sev3 = d.obterDadosSEV3 || {}, k3 = sev3.kpis || {};
    var p8 = d.obterDados8020 || {}, sem = (p8.visoes && p8.visoes.sem) || {};
    var ga = d.obterDadosAlertas || {}, cwr = ga.cenariosWarRoom || {}, prom = ga.promovidosIC || {};
    var chg = d.obterDadosChange || {}, req = d.obterDadosRequisicoes || {}, ecab = d.obterDadosEcab || {};
    var sr = d.obterDadosSlaResolucaoResposta || {}, cs = d.obterDadosCsat || {};
    var ie = cwr.impactos && cwr.impactos[0] ? cwr.impactos[0].valor : null;

    // Os cards de IC somam a série diária (JS.html › somarCriticos): confere por ela
    var sd0 = 0, sd1 = 0;
    (ic.diario || []).slice(1).forEach(function (l) { sd0 += Number(l[1]) || 0; sd1 += Number(l[2]) || 0; });
    if (ic.totais && typeof ic.totais.total === "number") { sd0 = Number(ic.totais.sev0) || 0; sd1 = Number(ic.totais.total) - sd0; }
    comparar(mes, "Incidentes Críticos", "Total (SEV 0 + 1)", sd0 + sd1, B.ic[mes], 1);
    comparar(mes, "Incidentes Críticos", "SEV 0", sd0, B.ic[mes], 2);
    comparar(mes, "Incidentes Críticos", "SEV 1", sd1, B.ic[mes], 3);
    comparar(mes, "Incidentes Críticos", "SLA (%)", typeof sla.percentual === "number" ? sla.percentual : pct(sla.dentroSla, sla.totalSla), B.ic[mes], 4, true);
    comparar(mes, "Incidentes Críticos", "Gerados por changes", ic.extras ? ic.extras.ofensorChange : null, B.icChg[mes], 1);
    comparar(mes, "Incidentes Críticos", "Origem Tecnologia", daTabela(ic.origem, "Tecnologia"), B.icOrig[mes], 1);
    comparar(mes, "Incidentes Críticos", "Origem Negócio", daTabela(ic.origem, "Negocio"), B.icOrig[mes], 2);
    comparar(mes, "Incidentes Críticos", "Origem Indefinido", daTabela(ic.origem, "Indefinido"), B.icOrig[mes], 3);
    comparar(mes, "SEV 3", "Total", k3.total, B.sev3[mes], 1);
    comparar(mes, "SEV 3", "SLA (%)", typeof s3.percentual === "number" ? s3.percentual : pct(s3.dentroSla, s3.totalSla), B.sev3[mes], 2, true);
    comparar(mes, "SEV 3", "Origem Tecnologia", daTabela(sev3.origemCategoria, "Tecnologia"), B.sev3Orig[mes], 1);
    comparar(mes, "SEV 3", "Origem Negócio", daTabela(sev3.origemCategoria, "Negocio"), B.sev3Orig[mes], 2);
    comparar(mes, "SEV 3", "Origem Indefinido", daTabela(sev3.origemCategoria, "Indefinido"), B.sev3Orig[mes], 3);
    comparar(mes, "80x20", "Total", p8.total, B.p8020[mes], 1);
    comparar(mes, "80x20", "N1", p8.n1, B.p8020[mes], 2);
    comparar(mes, "80x20", "N2", p8.n2, B.p8020[mes], 3);
    comparar(mes, "80x20", "Retenção N1 (%)", p8.percentualN1, B.p8020[mes], 4, true);
    comparar(mes, "80x20 sem massivas", "Total", sem.total, B.sem[mes], 1);
    comparar(mes, "80x20 sem massivas", "N1", sem.n1, B.sem[mes], 2);
    comparar(mes, "80x20 sem massivas", "N2", sem.n2, B.sem[mes], 3);
    comparar(mes, "80x20 sem massivas", "Retenção N1 (%)", sem.percentualN1, B.sem[mes], 4, true);
    comparar(mes, "Gestão de Alertas", "Alertas", ga.total, B.ga[mes], 1);
    comparar(mes, "Gestão de Alertas", "Gestão", ga.totalGestao, B.ga[mes], 2);
    comparar(mes, "Gestão de Alertas", "Impacto Evitado", ie, B.ga[mes], 3);
    comparar(mes, "Gestão de Alertas", "SLA / assertividade (%)", ga.assertividade ? ga.assertividade.percentual : null, B.ga[mes], 4, true);
    comparar(mes, "Gestão de Alertas", "Promovidos a IC", prom.total, B.gaIe[mes], 4);
    comparar(mes, "Changes", "Volume", chg.total, B.chg[mes], 1);
    comparar(mes, "Changes", "SLA (%)", chg.total ? pct(chg.total - (chg.f || 0), chg.total) : null, B.chg[mes], 2, true);
    comparar(mes, "Requisições", "Volume", req.total, B.req[mes], 1);
    comparar(mes, "Requisições", "SLA (%)", pct(req.dentro, req.total), B.req[mes], 2, true);
    comparar(mes, "ECABs", "Correção", ecab.correcao, B.ecab[mes], 2);
    comparar(mes, "ECABs", "Melhoria", ecab.melhoria, B.ecab[mes], 4);
    comparar(mes, "ECABs", "Total", ecab.totalRegistros, B.ecab[mes], 5);
    (sr.resolucao || []).forEach(function (r, i) {
      comparar(mes, "Resposta e Resoluções", "Resolução " + r.prioridade + " (%)", r.semOcorrencias ? null : r.percentual, B.ind[mes], 1 + i, true);
    });
    (sr.resposta || []).forEach(function (r, i) {
      comparar(mes, "Resposta e Resoluções", "Resposta " + r.prioridade + " (%)", r.semOcorrencias ? null : r.percentual, B.ind[mes], 6 + i, true);
    });
    comparar(mes, "C-SAT", "C-SAT (%)", typeof cs.csat === "number" ? cs.csat : pct(cs.promotores, cs.respondidas), B.csat[mes], 1, true);
    comparar(mes, "C-SAT", "Enviadas", cs.enviadas, B.csat[mes], 2);
    var at = d.obterDadosAnaliseTempo || {}, lAt = B.tempo[mes];
    if (lAt) {
      compararTempo(mes, "Geral", at.geral && at.geral[0] ? at.geral[0].texto : "", lAt[3]);
      compararTempo(mes, "SEV 3", ((at.sev || []).filter(function (i) { return i.nome === "SEV 3"; })[0] || {}).texto || "", lAt[2]);
    }
    comparar(mes, "Priorizações", "Total", (d.obterDadosPriorizacoes || {}).total, priorBook[mes], 1);
    comparar(mes, "C-SAT", "Respondidas", cs.respondidas, B.csat[mes], 3);
  });

  var aba = ss.getSheetByName("CONF_BOOK") || ss.insertSheet("CONF_BOOK");
  aba.clearContents();
  aba.getRange(1, 1, saida.length, saida[0].length).setNumberFormat("@")
     .setValues(saida.map(function (l) { return l.map(function (v) { return v === null || v === undefined ? "" : String(v); }); }));
  aba.setFrozenRows(1);
  Logger.log("Book x painel — meses: " + meses.join(", "));
  meses.forEach(function (m) {
    var r = resumo[m] || { ok: 0, dif: [] };
    Logger.log(m + ": " + r.ok + " ok · " + r.dif.length + " diferente(s)" + (r.dif.length ? "\n   " + r.dif.join("\n   ") : ""));
  });
  return resumo;
}

// ---------- Valores do Book Executivo NCC nos meses fechados (26/11/2026) ----------
// Regra combinada: o painel segue o Book. Para cada mês que já está lançado no Book Executivo NCC, os totais, as séries
// diárias, as origens, os SLAs e o C-SAT do pacote passam a ser os do Book — mesmo quando a planilha de origem diz outra
// coisa (ex.: set/2026 fechado no Book com dados até 29/09). Listas dos modais continuam vindo da planilha de origem.
// _aplicarBook_ roda no ETL depois de calcular o mês; aplicarBookNosPacotes() aplica nos pacotes já gravados.
var _bookMemo_ = null;
function _lerBookNcc_() {
  if (_bookMemo_) return _bookMemo_;
  var book = SpreadsheetApp.openById(ID_BOOK_EXECUTIVO_NCC_), abas = {};
  var ler = function (nome) {
    if (!abas[nome]) { var aba = book.getSheetByName(nome); abas[nome] = aba ? aba.getDataRange().getDisplayValues() : []; }
    return abas[nome];
  };
  _bookMemo_ = {
    // aba com 1 linha por mês (Mês na col. A) → a linha do mês
    linha: function (nome, mes) { var l = ler(nome).filter(function (x) { return String(x[0]).trim() === mes; }); return l.length ? l[l.length - 1] : null; },
    // aba com várias linhas por mês → as linhas do mês (Mês na coluna colMes)
    linhas: function (nome, mes, colMes) { return ler(nome).filter(function (x) { return String(x[colMes || 0]).trim() === mes; }); }
  };
  return _bookMemo_;
}
// "1.257" → 1257 · "96,67%" → 96.67 · "-" ou vazio → null
function _numBook_(t) {
  t = String(t === null || t === undefined ? "" : t).trim();
  if (!t || t === "-") return null;
  t = t.replace(/%$/, "").replace(/\s/g, "");
  if (/,/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  var n = Number(t);
  return isNaN(n) ? null : n;
}
// Linhas diárias do Book (col. B = "dd/MM") em ordem de dia
function _diasBook_(linhas) {
  return linhas.filter(function (l) { return /^\d{1,2}\/\d{1,2}/.test(String(l[1]).trim()); })
    .sort(function (a, b) { return parseInt(a[1], 10) - parseInt(b[1], 10); });
}
function _ddmm_(t) { var p = String(t).trim().split("/"); return ("0" + parseInt(p[0], 10)).slice(-2) + "/" + ("0" + parseInt(p[1], 10)).slice(-2); }

function _aplicarBook_(mes, dados) {
  if (!dados || !/^\d{4}-\d{2}$/.test(mes)) return null;
  var bk;
  try { bk = _lerBookNcc_(); } catch (e) { Logger.log("[Book] sem acesso ao Book Executivo NCC: " + e.message); return null; }
  var n = _numBook_, ano = mes.slice(0, 4), feito = [];
  var lIc = bk.linha("NCC_IC", mes);
  if (!lIc) return null; // mês ainda não lançado no Book

  // Incidentes Críticos (SEV 0 e 1)
  var ic = dados.obterDadosGraficoDiario;
  if (ic && !ic.erro) {
    var dIc = _diasBook_(bk.linhas("NCC_IC_Diario", mes));
    if (dIc.length) { ic.diario = [["Data", "SEV 0", "SEV 1"]].concat(dIc.map(function (l) { return [_ddmm_(l[1]), n(l[2]) || 0, n(l[3]) || 0]; })); feito.push("IC diário"); }
    var tot = n(lIc[1]), s0 = n(lIc[2]), s1 = n(lIc[3]), slaIc = n(lIc[4]);
    if (tot !== null) {
      var sla = ic.sla || (ic.sla = {});
      sla.totalSla = tot;
      sla.dentroSla = slaIc === null ? tot : Math.round(tot * slaIc / 100);
      if (slaIc !== null) sla.percentual = slaIc; // o % exato do Book (98,36% não sai de 62 inteiros)
      // Os cards somam a série diária; no Book ela nem sempre fecha com o total do mês → cards usam estes totais
      ic.totais = { sev0: s0 === null ? 0 : s0, sev1: s1 === null ? 0 : s1, total: tot };
      var fora = tot - sla.dentroSla, f0 = Math.min(fora, s0 || 0);
      if (s0 !== null) sla.sev0 = { dentro: s0 - f0, fora: f0 };
      if (s1 !== null) sla.sev1 = { dentro: s1 - (fora - f0), fora: fora - f0 };
      feito.push("IC total/SLA");
    }
    var lChg = bk.linha("NCC_IC_CHG_SLA", mes);
    if (lChg && n(lChg[1]) !== null) { ic.extras = ic.extras || {}; ic.extras.ofensorChange = n(lChg[1]); feito.push("IC ofensor"); }
    var lOrig = bk.linha("NCC_IC_Origem", mes);
    if (lOrig) {
      ic.origem = [["Origem", "Quantidade"], ["Tecnologia", n(lOrig[1]) || 0], ["Negócio", n(lOrig[2]) || 0]];
      if (n(lOrig[3])) ic.origem.push(["Indefinido", n(lOrig[3])]);
      feito.push("IC origem");
    }
    var l3 = bk.linha("NCC_SEV3", mes);
    if (l3 && n(l3[1]) !== null) {
      var t3 = n(l3[1]), p3 = n(l3[2]), s3o = ic.slaSev3 || (ic.slaSev3 = {});
      s3o.totalSla = t3; s3o.dentroSla = p3 === null ? t3 : Math.round(t3 * p3 / 100);
      if (p3 !== null) s3o.percentual = p3;
    }
  }

  // SEV 3
  var sev3 = dados.obterDadosSEV3, lS3 = bk.linha("NCC_SEV3", mes);
  if (sev3 && lS3 && n(lS3[1]) !== null) {
    sev3.kpis = sev3.kpis || {};
    sev3.kpis.total = n(lS3[1]); sev3.kpis.volumeMes = n(lS3[1]);
    var dS3 = _diasBook_(bk.linhas("NCC_SEV3_Diario", mes));
    if (dS3.length) sev3.diario = [["Data", "Quantidade"]].concat(dS3.map(function (l) { return [_ddmm_(l[1]), n(l[2]) || 0]; }));
    var lO3 = bk.linha("NCC_SEV3_Origem", mes);
    if (lO3) {
      sev3.origemCategoria = [["Origem", "Quantidade"], ["Tecnologia", n(lO3[1]) || 0], ["Negócio", n(lO3[2]) || 0]];
      if (n(lO3[3])) sev3.origemCategoria.push(["Indefinido", n(lO3[3])]);
    }
    feito.push("SEV 3");
  }

  // 80x20 (com e sem massivas)
  var p8 = dados.obterDados8020;
  if (p8 && p8.sucesso !== false) {
    var por = function (alvo, l) { if (!alvo || !l || n(l[1]) === null) return false; alvo.total = n(l[1]); alvo.n1 = n(l[2]); alvo.n2 = n(l[3]); alvo.percentualN1 = n(l[4]); return true; };
    if (por(p8, bk.linha("NCC_8020", mes))) { if (p8.visoes && p8.visoes.com) por(p8.visoes.com, bk.linha("NCC_8020", mes)); feito.push("80x20"); }
    if (p8.visoes && por(p8.visoes.sem, bk.linha("NCC_TT_8020_SemMassiva", mes))) feito.push("80x20 sem massivas");
  }

  // Gestão de Alertas
  var ga = dados.obterDadosAlertas, lGa = bk.linha("NCC_GA", mes);
  if (ga && ga.sucesso !== false && lGa && n(lGa[1]) !== null) {
    ga.total = n(lGa[1]); ga.totalGestao = n(lGa[2]);
    ga.assertividade = ga.assertividade || {};
    ga.assertividade.alertas = ga.total; ga.assertividade.gestao = ga.totalGestao;
    ga.assertividade.percentual = n(lGa[4]) !== null ? n(lGa[4]) : (ga.total ? ga.totalGestao / ga.total * 100 : null);
    var dGa = _diasBook_(bk.linhas("NCC_GA_Diario", mes));
    if (dGa.length) ga.evolucao = [["Data", "Alertas", "Gestão"]].concat(dGa.map(function (l) { return [_ddmm_(l[1]) + "/" + ano, n(l[2]) || 0, n(l[3]) || 0]; }));
    if (n(lGa[3]) !== null && ga.cenariosWarRoom && ga.cenariosWarRoom.impactos && ga.cenariosWarRoom.impactos[0]) ga.cenariosWarRoom.impactos[0].valor = n(lGa[3]);
    var lIe = bk.linha("NCC_GA_Alerta_IE", mes);
    if (lIe && n(lIe[4]) !== null && ga.promovidosIC) ga.promovidosIC.total = n(lIe[4]);
    feito.push("Gestão de Alertas");
  }

  // Changes
  var chg = dados.obterDadosChange, lChg2 = bk.linha("NCC_Changes", mes);
  if (chg && chg.sucesso !== false && lChg2 && n(lChg2[1]) !== null) {
    chg.total = n(lChg2[1]);
    var pChg = n(lChg2[2]);
    if (pChg !== null) chg.f = Math.round(chg.total * (100 - pChg) / 100);
    feito.push("Changes");
  }

  // Requisições (volume = aprovadas, como no Book)
  var req = dados.obterDadosRequisicoes, lReq = bk.linha("NCC_TT_REQ", mes);
  if (req && req.sucesso !== false && lReq && n(lReq[1]) !== null) {
    req.total = n(lReq[1]);
    var pReq = n(lReq[2]);
    req.dentro = pReq === null ? req.total : Math.round(req.total * pReq / 100);
    req.fora = req.total - req.dentro;
    feito.push("Requisições");
  }

  // ECABs
  var ecab = dados.obterDadosEcab, lEc = bk.linha("NCC_IC_ECAB", mes);
  if (ecab && ecab.sucesso !== false && lEc && n(lEc[5]) !== null) {
    ecab.correcao = n(lEc[2]) || 0; ecab.melhoria = n(lEc[4]) || 0; ecab.totalRegistros = n(lEc[5]);
    ecab.grafico = [["Tipo", "Quantidade"], ["Correção", ecab.correcao], ["Melhoria", ecab.melhoria]];
    feito.push("ECABs");
  }

  // Resolução e Resposta P1–P5 (NCC_Indicadores: B–F resolução, G–K resposta)
  var sr = dados.obterDadosSlaResolucaoResposta, lInd = bk.linha("NCC_Indicadores", mes);
  if (sr && lInd) {
    var montar = function (lista, col0, prazoP1) {
      var porP = {}; (lista || []).forEach(function (r) { porP[r.prioridade] = r; });
      return ["P1", "P2", "P3", "P4", "P5"].map(function (p, i) {
        var r = porP[p] || { prioridade: p, prazo: p === "P1" ? prazoP1 : "Prazo fixo", dentro: 0, fora: 0, total: 0 };
        var v = n(lInd[col0 + i]);
        if (v === null) { r.semOcorrencias = true; r.percentual = 0; }
        else { r.semOcorrencias = false; r.percentual = v; if (!r.total) { r.total = 1; r.dentro = v >= 100 ? 1 : 0; r.fora = 1 - r.dentro; } }
        return r;
      });
    };
    sr.resolucao = montar(sr.resolucao, 1, "45 min");
    if (lInd.slice(6, 11).some(function (v) { return n(v) !== null; })) {
      sr.resposta = montar(sr.resposta, 6, "15 min"); sr.respostaDisponivel = true; sr.aviso = "";
    }
    sr.sucesso = true;
    feito.push("Resolução/Resposta");
  }

  // C-SAT (NCC_CSAT_3Meses + notas da NCC_CSAT_Nota)
  var cs = dados.obterDadosCsat, lCs = bk.linha("NCC_CSAT_3Meses", mes);
  if (cs && lCs && n(lCs[2]) !== null) {
    cs.sucesso = true;
    cs.enviadas = n(lCs[2]) || 0; cs.respondidas = n(lCs[3]) || 0;
    cs.csat = n(lCs[1]); cs.responseRate = n(lCs[4]) !== null ? n(lCs[4]) : (cs.enviadas ? cs.respondidas / cs.enviadas * 100 : null);
    var NOTA_ = { "TOTALMENTE SATISFEITO": 5, "SATISFEITO": 4, "NEUTRO": 3, "INSATISFEITO": 2, "TOTALMENTE INSATISFEITO": 1 }, vol = {};
    bk.linhas("NCC_CSAT_Nota", mes, 2).forEach(function (l) { var k = NOTA_[_normalizarTextoInc(l[0])]; if (k) vol[k] = n(l[1]) || 0; });
    if (Object.keys(vol).length) {
      cs.notas = [5, 4, 3, 2, 1].map(function (k) { return { nota: k, nome: (typeof CSAT_NOMES_NOTA_ !== "undefined" && CSAT_NOMES_NOTA_[k]) || String(k), valor: vol[k] || 0 }; });
      cs.promotores = (vol[5] || 0) + (vol[4] || 0); cs.neutros = vol[3] || 0; cs.detratores = (vol[2] || 0) + (vol[1] || 0);
    } else if (cs.csat !== null) {
      cs.promotores = Math.round(cs.respondidas * cs.csat / 100); cs.neutros = 0; cs.detratores = cs.respondidas - cs.promotores;
    }
    feito.push("C-SAT");
  }

  // Tempo de acionamento (NCC_Tempo_Acionamento: SEV 0 e 1 | SEV 3 | Geral) — o painel mostra o Geral e o SEV 3
  var at = dados.obterDadosAnaliseTempo, lAt = bk.linha("NCC_Tempo_Acionamento", mes);
  if (at && at.sucesso !== false && lAt) {
    var tempo = function (item, txt) {
      var m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(txt || "").trim());
      if (!item || !m) return;
      item.texto = String(txt).trim(); item.minutos = Number(m[1]) * 60 + Number(m[2]) + (Number(m[3]) || 0) / 60;
    };
    if (at.geral && at.geral[0]) tempo(at.geral[0], lAt[3]);
    (at.sev || []).forEach(function (it) { if (it.nome === "SEV 3") tempo(it, lAt[2]); });
    feito.push("Tempo de acionamento");
  }

  // Priorizações (NCC_Priorizacoes_Cards: Indicador | Quantidade | Mês)
  var pri = dados.obterDadosPriorizacoes;
  if (pri && pri.sucesso !== false) {
    bk.linhas("NCC_Priorizacoes_Cards", mes, 2).forEach(function (l) {
      if (_normalizarTextoInc(l[0]).indexOf("TOTAL DE PRIORIZ") === 0 && n(l[1]) !== null) { pri.total = n(l[1]); feito.push("Priorizações"); }
    });
  }

  dados._book = { mes: mes, aplicado: feito, em: new Date().getTime() };
  return feito;
}

// Aplica o Book nos pacotes que já estão na Matriz (sem reler as planilhas de origem), regrava o cache e a Matriz e
// refaz o "Todos os dados". Rodar pelo editor depois de lançar ou corrigir um mês no Book.
function aplicarBookNosPacotes() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(240000)) throw new Error("O ETL está rodando; tente de novo em alguns minutos.");
  try {
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = abrirMatriz_(), pacotes = _lerPacotesMatriz_(ss), porMes = {}, aplicados = [], agora = Date.now();
    mesesDisponiveis().forEach(function (mes) {
      if (!pacotes[mes]) return;
      var p = _descomprimirPacote_(pacotes[mes].b64);
      if (!p || !p.dados) return;
      var feito = _aplicarBook_(mes, p.dados);
      if (feito && feito.length) { aplicados.push(mes + " (" + feito.join(", ") + ")"); p.execucao = "book-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss"); }
      porMes[mes] = p;
    });
    _regravarPacotes_(ss, porMes, "book");
    Logger.log("Book aplicado em " + aplicados.length + " mês(es):\n   " + aplicados.join("\n   "));
    return aplicados;
  } finally {
    lock.releaseLock();
  }
}

// Conferência pelo editor: regras candidatas para o card "Total de Massivas" (80x20) na BASE 80X20 do mês.
// Só lê; escreve no registro a contagem de cada regra por nível. Mês em TESTE_MASSIVAS_MES_.
var TESTE_MASSIVAS_MES_ = "2026-11";
function testarRegrasMassivas() {
  definirMesPainel_(TESTE_MASSIVAS_MES_);
  var aba = obterAbaFlexivel(abrirFonte_("ID_PLANILHA_8020"), obterConfig().ABA_8020_BASE);
  var v = aba.getDataRange().getValues(), cab = v[0].map(function (c) { return _normalizarTextoInc(c).replace(/\s+/g, " "); });
  var col = function (nome, padrao) { var i = cab.indexOf(nome); return i === -1 ? padrao : i; };
  var cFilhos = col("INC_CHILD_INCIDENTS", 17), cPai = col("INC_PARENT_INCIDENT", 16), cNivel = col("NIVEL", 18);
  Logger.log("Aba " + aba.getName() + " · linhas " + (v.length - 1) + " · colunas: filhos " + cFilhos + " (" + v[0][cFilhos] + "), pai " + cPai + " (" + v[0][cPai] + "), nível " + cNivel + " (" + v[0][cNivel] + ")");
  var r = {}, add = function (regra, nivel, campo, qtd) {
    var k = r[regra] || (r[regra] = { N1: { qtd: 0, rel: 0 }, N2: { qtd: 0, rel: 0 }, outro: { qtd: 0, rel: 0 } });
    k[nivel === "N1" || nivel === "N2" ? nivel : "outro"][campo] += qtd;
  };
  var paisPorNivel = {}, numeroNivel = {};
  for (var i = 1; i < v.length; i++) {
    var num = String(v[i][0] || "").trim(); if (!num) continue;
    var nivel = _normalizarTextoInc(v[i][cNivel]), f = Number(String(v[i][cFilhos]).replace(",", ".")) || 0, pai = String(v[i][cPai] || "").trim();
    numeroNivel[num] = nivel;
    if (f >= 1) { add("A filhos>=1", nivel, "qtd", 1); add("A filhos>=1", nivel, "rel", f); }
    if (f >= 2) { add("B filhos>=2", nivel, "qtd", 1); add("B filhos>=2", nivel, "rel", f); }
    if (pai) { add("C filho (pai preenchido), nível do filho", nivel, "rel", 1); (paisPorNivel[pai] = paisPorNivel[pai] || []).push(nivel); }
    if (f >= 2 || pai) add("D linhas massivas (filhos>=2 ou pai)", nivel, "rel", 1);
  }
  Object.keys(paisPorNivel).forEach(function (pai) { add("E pais distintos citados, nível do filho", paisPorNivel[pai][0], "qtd", 1); });
  Object.keys(r).forEach(function (regra) {
    var k = r[regra];
    Logger.log(regra + " → N1 " + k.N1.qtd + " / " + k.N1.rel + " · N2 " + k.N2.qtd + " / " + k.N2.rel + " · sem nível " + k.outro.qtd + " / " + k.outro.rel);
  });
}

// ---------- Histórico 2026: os números de cada mês para a seção no fim das páginas (27/11/2026) ----------
// Montado dos pacotes de todos os meses (meses do Book já com os números do Book) e guardado em cada pacote
// (pacote.historico), para o painel desenhar sem nova chamada ao servidor. Mesmas regras dos cards.
function _montarHistorico_(porMes) {
  var meses = Object.keys(porMes).filter(function (m) { return /^\d{4}-\d{2}$/.test(m) && porMes[m] && porMes[m].dados; }).sort();
  var pct = function (a, b) { return b ? a / b * 100 : null; };
  var num = function (v) { if (v === null || v === undefined || v === "") return null; var n = Number(v); return isNaN(n) ? null : n; };
  var saida = { geradoEm: Date.now(), meses: meses, porMes: {} };
  meses.forEach(function (mes) {
    var d = porMes[mes].dados, r = {};
    try {
      var ic = d.obterDadosGraficoDiario || {}, sla = ic.sla || {}, s3 = ic.slaSev3 || {};
      var s0 = 0, s1 = 0;
      (ic.diario || []).slice(1).forEach(function (l) { s0 += Number(l[1]) || 0; s1 += Number(l[2]) || 0; });
      if (ic.totais && typeof ic.totais.total === "number") { s0 = Number(ic.totais.sev0) || 0; s1 = Number(ic.totais.total) - s0; }
      r.ic = { sev0: s0, sev1: s1, total: s0 + s1, sla: typeof sla.percentual === "number" ? sla.percentual : pct(sla.dentroSla, sla.totalSla) };
      var k3 = (d.obterDadosSEV3 || {}).kpis || {};
      r.sev3 = { total: num(k3.total), sla: typeof s3.percentual === "number" ? s3.percentual : pct(s3.dentroSla, s3.totalSla) };
      var ga = d.obterDadosAlertas || {};
      r.alertas = { alertas: num(ga.total), gestao: num(ga.totalGestao), pct: ga.assertividade ? num(ga.assertividade.percentual) : null };
      var ec = d.obterDadosEcab || {};
      r.ecab = { correcao: num(ec.correcao), melhoria: num(ec.melhoria), total: num(ec.totalRegistros) };
      var rq = d.obterDadosRequisicoes || {};
      r.req = { total: num(rq.total), sla: pct(rq.dentro, rq.total) };
      var ch = d.obterDadosChange || {};
      r.chg = { total: num(ch.total), sla: ch.total ? pct(ch.total - (ch.f || 0), ch.total) : null };
      var p8 = d.obterDados8020 || {}, sem = (p8.visoes && p8.visoes.sem) || {};
      r.p8020 = { n1: num(p8.n1), n2: num(p8.n2), total: num(p8.total), ret: num(p8.percentualN1),
                  semN1: num(sem.n1), semN2: num(sem.n2), semRet: num(sem.percentualN1) };
      var sr = d.obterDadosSlaResolucaoResposta || {};
      var porPrioridade = function (lista) { var o = {}; (lista || []).forEach(function (x) { o[x.prioridade] = x.semOcorrencias ? null : num(x.percentual); }); return o; };
      r.slaPrioridade = { resolucao: porPrioridade(sr.resolucao), resposta: sr.respostaDisponivel === false ? null : porPrioridade(sr.resposta) };
      var at = d.obterDadosAnaliseTempo || {}, g = at.geral && at.geral[0];
      r.tempo = g && g.minutos !== null && g.minutos !== undefined ? { texto: g.texto, minutos: num(g.minutos) } : null;
      r.prior = { total: num((d.obterDadosPriorizacoes || {}).total) };
      var cs = d.obterDadosCsat || {};
      r.csat = { csat: typeof cs.csat === "number" ? cs.csat : pct(cs.promotores, cs.respondidas), enviadas: num(cs.enviadas), respondidas: num(cs.respondidas) };
    } catch (e) { r.erro = e.message || String(e); }
    saida.porMes[mes] = r;
  });
  return saida;
}

// Regrava os pacotes de porMes (meses) no cache e na Matriz, refazendo o "Todos os dados" e o histórico.
function _regravarPacotes_(ss, porMes, execucao) {
  var agora = Date.now(), dadosTodos = {}, errosTodos = {};
  delete porMes.todos;
  FUNCOES_PAINEL_.forEach(function (nome) {
    try {
      dadosTodos[nome] = calcularTodosOsMeses_(nome, function (m) {
        var r = porMes[m] && porMes[m].dados && porMes[m].dados[nome];
        if (r === undefined) throw new Error("sem dados");
        return JSON.parse(JSON.stringify(r));
      });
    } catch (e) { errosTodos[nome] = e.message || String(e); }
  });
  porMes.todos = { mes: "todos", geradoEm: agora, calculadoEm: agora, periodo: rotuloMes_("todos"), duracoesMs: {}, duracaoTotalMs: 0,
                   erros: errosTodos, dados: dadosTodos, assinatura: "", versaoRegras: ETL_VERSAO_REGRAS, execucao: execucao };
  var historico = _montarHistorico_(porMes);
  Object.keys(porMes).forEach(function (m) { porMes[m].historico = historico; porMes[m].geradoEm = agora; gravarCachePainel_(m, porMes[m]); });
  var todos = Object.keys(porMes).map(function (m) { return porMes[m]; });
  _gravarPacotesMatriz_(ss, todos);
  _gravarIndicadoresMatriz_(ss, todos);
}

// Preenche os quadros de distribuição da Gestão de Alertas (fornecedor, aplicações, prioridade e grupo) nos meses já
// gravados, sem recalcular os outros números do mês. Rodar pelo editor depois de exportar meses antigos do ServiceNow.
function preencherDistribuicoesAlertasHistorico() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(240000)) throw new Error("O ETL está rodando; tente de novo em alguns minutos.");
  try {
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = abrirMatriz_(), pacotes = _lerPacotesMatriz_(ss), porMes = {}, feitos = [];
    mesesDisponiveis().forEach(function (mes) {
      if (!pacotes[mes]) return;
      var p = _descomprimirPacote_(pacotes[mes].b64);
      if (!p || !p.dados) return;
      porMes[mes] = p;
      var ga = p.dados.obterDadosAlertas;
      if (!ga || ga.sucesso === false) { feitos.push(mes + ": sem dados de alertas no pacote"); return; }
      try {
        definirMesPainel_(mes);
        var d = obterDistribuicoesAlertas_();
        if (d.sucesso !== true) { feitos.push(mes + ": " + d.mensagem); return; }
        ga.distribuicoes = d;
        feitos.push(mes + ": " + d.chamadosComSnow + " de " + d.chamados + " chamados com ServiceNow");
      } catch (e) { feitos.push(mes + ": ERRO " + (e.message || e)); }
    });
    _regravarPacotes_(ss, porMes, "servicenow");
    Logger.log("Distribuições de alertas:\n   " + feitos.join("\n   "));
    return feitos;
  } finally {
    lock.releaseLock();
  }
}

// Preenche a lista de detratores (com comentário) nos meses já gravados, sem recalcular o resto (pedido de 14/12/2026).
function preencherComentariosCsatHistorico() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(240000)) throw new Error("O ETL está rodando; tente de novo em alguns minutos.");
  try {
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = abrirMatriz_(), pacotes = _lerPacotesMatriz_(ss), porMes = {}, feitos = [];
    mesesDisponiveis().forEach(function (mes) {
      if (!pacotes[mes]) return;
      var p = _descomprimirPacote_(pacotes[mes].b64);
      if (!p || !p.dados) return;
      porMes[mes] = p;
      var cs = p.dados.obterDadosCsat;
      if (!cs || cs.sucesso === false) return;
      try {
        definirMesPainel_(mes);
        var r = obterDadosCsat();
        if (r.sucesso !== true) { feitos.push(mes + ": " + r.mensagem); return; }
        cs.comentariosDetratores = r.comentariosDetratores || [];
        feitos.push(mes + ": " + cs.comentariosDetratores.length + " detratores, " +
          cs.comentariosDetratores.filter(function (x) { return x.comentario; }).length + " com comentário");
      } catch (e) { feitos.push(mes + ": ERRO " + (e.message || e)); }
    });
    _regravarPacotes_(ss, porMes, "csat-comentarios");
    Logger.log("C-SAT, comentários dos detratores:\n   " + feitos.join("\n   "));
    return feitos;
  } finally {
    lock.releaseLock();
  }
}

// Tira a coluna "Responsável" da lista do C-SAT nos meses já gravados, sem recalcular nada (pedido de 11/12/2026).
function removerResponsavelCsatHistorico() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(240000)) throw new Error("O ETL está rodando; tente de novo em alguns minutos.");
  try {
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = abrirMatriz_(), pacotes = _lerPacotesMatriz_(ss), porMes = {}, feitos = [];
    mesesDisponiveis().forEach(function (mes) {
      if (!pacotes[mes]) return;
      var p = _descomprimirPacote_(pacotes[mes].b64);
      if (!p || !p.dados) return;
      porMes[mes] = p;
      var cs = p.dados.obterDadosCsat, i = cs && cs.cabecalhos ? cs.cabecalhos.indexOf("Responsável") : -1;
      if (i === -1) return;
      cs.cabecalhos.splice(i, 1);
      (cs.linhas || []).forEach(function (l) { l.splice(i, 1); });
      feitos.push(mes + ": " + (cs.linhas || []).length + " linhas");
    });
    _regravarPacotes_(ss, porMes, "csat-sem-responsavel");
    Logger.log("C-SAT sem a coluna Responsável:\n   " + feitos.join("\n   "));
    return feitos;
  } finally {
    lock.releaseLock();
  }
}

// Reaplica a regra das massivas (chamado com 2+ filhos, 26/11/2026) nos meses já gravados, relendo só a BASE 80X20
// de cada mês. Mês com massivas lançadas à mão na CFG_FONTES (ex.: out/2026) fica como está. Rodar pelo editor.
function recalcularMassivasHistorico() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(240000)) throw new Error("O ETL está rodando; tente de novo em alguns minutos.");
  try {
    CacheService.getScriptCache().remove(MATRIZ_CACHE_FONTES_);
    _fontesMemo_ = null; _matrizMemo_ = null; _bookMemo_ = null;
    var ss = abrirMatriz_(), pacotes = _lerPacotesMatriz_(ss), porMes = {}, feitos = [];
    mesesDisponiveis().forEach(function (mes) {
      if (!pacotes[mes]) return;
      var p = _descomprimirPacote_(pacotes[mes].b64);
      if (!p || !p.dados) return;
      porMes[mes] = p;
      var p8 = p.dados.obterDados8020;
      if (!p8 || p8.sucesso === false) return;
      if ((fontesPorMes_()[mes] || {}).MASSIVAS_8020_MANUAL) { feitos.push(mes + ": lançado à mão na CFG_FONTES — mantido"); return; }
      try {
        definirMesPainel_(mes);
        var base = _lerBase8020_(abrirFonte_("ID_PLANILHA_8020"), obterConfig().ABA_8020_BASE);
        var impacto = p8.massivas && p8.massivas.impacto;
        p8.massivas = base.massivas;
        if (impacto) p8.massivas.impacto = impacto;
        feitos.push(mes + ": N1 " + base.massivas.n1.qtd + " / " + base.massivas.n1.relacionados + " · N2 " + base.massivas.n2.qtd + " / " + base.massivas.n2.relacionados);
      } catch (e) { feitos.push(mes + ": ERRO " + (e.message || e)); }
    });
    _regravarPacotes_(ss, porMes, "massivas");
    Logger.log("Massivas (2+ filhos):\n   " + feitos.join("\n   "));
    return feitos;
  } finally {
    lock.releaseLock();
  }
}
