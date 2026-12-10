// ===================================================================================
// CACHE PRÉ-CALCULADO DO PAINEL — um pacote por mês do filtro (FONTES_POR_MES) + um de "Todos os dados"
// Um gatilho (a cada 5 min) roda as funções de dados de cada mês e guarda o resultado pronto no
// CacheService. O doGet embute o pacote do mês inicial no HTML; ao trocar o mês no filtro, o front
// pede o pacote daquele mês (obterPainelCache). "Todos os dados" é somado a partir dos pacotes dos
// meses (sem ler as planilhas de novo).
//
// OTIMIZAÇÕES (09/11/2026):
//  1. COMPRIMIDO: o pacote é gravado em gzip + base64 (fica ~10x menor). O HTML sai mais leve, o doGet
//     lê menos partes e o CacheService tem menos motivo para descartar. Quem descomprime é o navegador
//     (DecompressionStream). Navegador sem esse recurso = carrega ao vivo, como antes.
//  2. MESES ANTIGOS: meses anteriores ao último mês fechado quase não mudam — são recalculados no
//     máximo a cada CACHE_PAINEL_ANTIGO_MIN_ min (antes: a cada 5 min). Cada rodada do gatilho fica mais
//     curta, o cache do mês que importa fica mais fresco e sobra cota diária de gatilhos.
//  3. MADRUGADA: fora da janela 6h–22h o gatilho não recalcula a cada 5 min, mas renova o cache quando
//     ele passa de CACHE_PAINEL_NOITE_MAX_H_ horas — antes o cache (6 h de validade) expirava de
//     madrugada e quem abria antes das 6h (NOC 24h) carregava tudo ao vivo.
//
// Uso (uma vez, no editor do Apps Script):  configurarGatilhoCachePainel()
// Diagnóstico:                               diagnosticarCachePainel()
//
// 11/11/2026 — MATRIZ ÚNICA COM ETL (Etl.js): o gatilho continua sendo atualizarCachePainel, a cada 5 min,
// mas agora ele roda o ETL (executarEtl): só recalcula o mês cujas planilhas mudaram, grava na Matriz
// (OURO_PACOTES / OURO_INDICADORES / logs) e no CacheService. Mês FECHADO na CFG_FONTES não é recalculado.
// Cache vazio → o painel lê o pacote da Matriz (lerPacoteMatrizComprimido_) antes de ir às planilhas.
// Sem a Matriz configurada, funciona como antes (só cache).
// ===================================================================================

// Funções que alimentam o painel (as mesmas que o front chama em carregarTodosOsDados)
var FUNCOES_PAINEL_ = [
  "obterDadosGraficoDiario",
  "obterDadosSEV3",
  "obterDadosAlertas",
  "obterDadosEcab",
  "obterDadosRequisicoes",
  "obterDadosBaseRequisicoes",
  "obterDadosChange",
  "obterDadosSlaResolucaoResposta",
  "obterDadosAnaliseTempo",
  "obterDados8020",
  "obterDadosPriorizacoes",
  "obterDadosCsat"
];

var CACHE_PAINEL_PREFIXO_ = "painel:v4:";    // v4 = alertas filtrados por mês (as entradas v3, com outubro + novembro somados, são ignoradas)
var CACHE_PAINEL_TTL_S_ = 6 * 60 * 60;       // máximo do CacheService (6 h)
var CACHE_PAINEL_PARTE_CHARS_ = 90000;       // base64 é só ASCII: 90 mil caracteres < 100 KB por chave
var CACHE_PAINEL_MINUTOS_ = 5;               // frequência do gatilho (1, 5, 10, 15 ou 30)

// Chamado pelo gatilho a cada 5 min (24 h por dia: a rodada sem mudança leva segundos). Agora = ETL (Etl.js).
function atualizarCachePainel(forcar) {
  return executarEtl(forcar === true, null, forcar === true ? "manual" : "gatilho");
}

// Cache do mês; se estiver vazio, o pacote gravado na Matriz (OURO_PACOTES)
function _pacoteComprimidoDoMes_(mes) {
  var b64 = lerCachePainelComprimido_(mes);
  if (b64) return b64;
  try { return lerPacoteMatrizComprimido_(mes); } catch (e) { Logger.log("[Cache] Matriz indisponível: " + e.message); return null; }
}

// Pacote COMPRIMIDO (gzip em base64) de um mês para o front (troca de mês no filtro). null = sem cache.
// Vários meses ("2026-10,2026-11"): soma dos pacotes de cada mês, na hora (_pacoteVariosMeses_).
function obterPainelCache(mes) {
  try {
    mes = mesValido_(mes);
    return mes !== "todos" && ehConsolidado_(mes) ? _pacoteVariosMeses_(mes) : _pacoteComprimidoDoMes_(mes);
  } catch (e) { Logger.log("[Cache] obterPainelCache(" + mes + "): " + e.message); return null; }
}

// Seleção de vários meses no filtro (25/11/2026). As combinações não ficam guardadas: cada uma é somada a partir
// dos pacotes dos meses (cache ou Matriz), com as mesmas funções de soma do "Todos os dados" (Meses.js).
// Falta o pacote de algum mês = null: o front busca ao vivo (obterDadosPainel com a mesma lista de meses).
// geradoEm = o do pacote mais antigo, para o "dados de HH:MM" e o "cache recente" do front não exagerarem.
function _pacoteVariosMeses_(chave) {
  var porMes = {}, faltou = false;
  mesesDaChave_(chave).forEach(function (m) {
    var b64 = _pacoteComprimidoDoMes_(m), p = b64 ? _descomprimirPacote_(b64) : null;
    if (p && p.dados) porMes[m] = p; else faltou = true;
  });
  if (faltou) return null;
  var dados = {}, erros = {};
  FUNCOES_PAINEL_.forEach(function (nome) {
    try {
      dados[nome] = calcularTodosOsMeses_(nome, function (m) {
        var r = porMes[m].dados[nome];
        if (r === undefined || r === null) throw new Error("sem dados");
        return JSON.parse(JSON.stringify(r));
      }, chave);
    } catch (e) { erros[nome] = e.message || String(e); }
  });
  var meses = Object.keys(porMes), geradoEm = Math.min.apply(null, meses.map(function (m) { return porMes[m].geradoEm || 0; }));
  return _comprimirPacote_({ mes: chave, geradoEm: geradoEm, calculadoEm: geradoEm, periodo: rotuloMes_(chave),
                             duracoesMs: {}, duracaoTotalMs: 0, erros: erros, dados: dados,
                             historico: (porMes[meses[meses.length - 1]] || {}).historico || null }); // seção Histórico 2026
}

// Texto para o doGet embutir no HTML: o pacote comprimido entre aspas, ou "null".
// base64 só tem letras, números, "+", "/" e "=" — não precisa escapar nada para o <script>.
function obterPainelCacheParaHtml_(mes) {
  try {
    var b64 = obterPainelCache(mes);
    return b64 ? JSON.stringify(b64) : "null";
  } catch (e) {
    Logger.log("[Cache] falha ao ler para o HTML: " + e.message);
    return "null";
  }
}

// Comprime e divide em partes (limite de 100 KB por chave). As partes de cada geração têm um id próprio
// e a chave "meta" do mês só é trocada no fim — quem lê nunca mistura partes de duas gerações.
function gravarCachePainel_(mes, pacote) {
  var cache = CacheService.getScriptCache();
  var json = JSON.stringify(pacote);
  var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json, "application/json")).getBytes());
  var base = CACHE_PAINEL_PREFIXO_ + mes + ":", geracao = String(pacote.geradoEm);
  var partes = {}, n = 0;
  for (var i = 0; i < b64.length; i += CACHE_PAINEL_PARTE_CHARS_) {
    partes[base + geracao + ":p" + n] = b64.substring(i, i + CACHE_PAINEL_PARTE_CHARS_);
    n++;
  }
  cache.putAll(partes, CACHE_PAINEL_TTL_S_);
  cache.put(base + "meta", JSON.stringify({ geracao: geracao, partes: n, geradoEm: pacote.geradoEm, json: json.length, comprimido: b64.length }),
            CACHE_PAINEL_TTL_S_);
  return { json: json.length, comprimido: b64.length };
}

function lerMetaCachePainel_(mes) {
  var txt = CacheService.getScriptCache().get(CACHE_PAINEL_PREFIXO_ + mes + ":meta");
  if (!txt) return null;
  try { return JSON.parse(txt); } catch (e) { return null; }
}

// gzip em base64 do pacote, ou null se não existe ou alguma parte expirou
function lerCachePainelComprimido_(mes) {
  var meta = lerMetaCachePainel_(mes);
  if (!meta) return null;
  var base = CACHE_PAINEL_PREFIXO_ + mes + ":", chaves = [];
  for (var i = 0; i < meta.partes; i++) chaves.push(base + meta.geracao + ":p" + i);
  var valores = CacheService.getScriptCache().getAll(chaves), b64 = "";
  for (var j = 0; j < chaves.length; j++) {
    if (valores[chaves[j]] == null) return null; // alguma parte expirou/foi descartada
    b64 += valores[chaves[j]];
  }
  return b64;
}

// Pacote já descomprimido (uso no servidor: reaproveitar valor anterior, diagnóstico)
function lerCachePainel_(mes) {
  var b64 = lerCachePainelComprimido_(mes);
  if (!b64) return null;
  try {
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), "application/x-gzip");
    return JSON.parse(Utilities.ungzip(blob).getDataAsString("UTF-8"));
  } catch (e) {
    Logger.log("[Cache] pacote ilegível (" + mes + "): " + e.message);
    return null;
  }
}

// Cria (ou recria) o gatilho e já preenche o cache uma vez.
function configurarGatilhoCachePainel() {
  removerGatilhoCachePainel();
  ScriptApp.newTrigger("atualizarCachePainel").timeBased().everyMinutes(CACHE_PAINEL_MINUTOS_).create();
  Logger.log("[Cache] gatilho criado: ETL a cada " + CACHE_PAINEL_MINUTOS_ + " min (24 h; rodada sem mudança leva segundos).");
  atualizarCachePainel(true);
}

function removerGatilhoCachePainel() {
  ScriptApp.getProjectTriggers().forEach(function (g) {
    if (g.getHandlerFunction() === "atualizarCachePainel") ScriptApp.deleteTrigger(g);
  });
}

// Limpa o cache e já recalcula na hora os meses ABERTOS (FECHADO só com reprocessarMes / reprocessarTudo).
// Use depois de um clasp push que muda o formato dos dados.
function limparCachePainel() {
  var cache = CacheService.getScriptCache();
  mesesDisponiveis().concat(["todos"]).forEach(function (m) { cache.remove(CACHE_PAINEL_PREFIXO_ + m + ":meta"); });
  cache.remove(MATRIZ_CACHE_FONTES_);
  Logger.log("[Cache] limpo — recalculando agora...");
  atualizarCachePainel(true);
}

// Mostra no log a situação do cache de cada mês: idade, tamanho, tempo de cada função e erros.
function diagnosticarCachePainel() {
  var gatilhos = ScriptApp.getProjectTriggers().filter(function (g) { return g.getHandlerFunction() === "atualizarCachePainel"; });
  Logger.log("Gatilho: " + (gatilhos.length ? "ativo (a cada " + CACHE_PAINEL_MINUTOS_ + " min)" : "NÃO configurado — rode configurarGatilhoCachePainel()"));
  Logger.log("Mês que abre no painel (último fechado): " + rotuloMes_(mesPadrao_()));
  var tz = Session.getScriptTimeZone();
  mesesDisponiveis().concat(["todos"]).forEach(function (mes) {
    var t0 = Date.now(), meta = lerMetaCachePainel_(mes), pacote = lerCachePainel_(mes), leituraMs = Date.now() - t0;
    Logger.log("===== " + rotuloMes_(mes) + " =====");
    if (!pacote) { Logger.log("Cache: vazio (carrega ao vivo)."); return; }
    Logger.log("Gerado em: " + Utilities.formatDate(new Date(pacote.geradoEm), tz, "dd/MM/yyyy HH:mm:ss") +
               " (há " + Math.round((Date.now() - pacote.geradoEm) / 60000) + " min) · " +
               Math.round((meta.json || 0) / 1024) + " KB → " + Math.round((meta.comprimido || 0) / 1024) + " KB comprimido (" +
               meta.partes + " parte(s)) · leitura " + leituraMs + " ms · cálculo " + pacote.duracaoTotalMs + " ms");
    var faltando = FUNCOES_PAINEL_.filter(function (n) { return pacote.dados[n] === undefined || pacote.dados[n] === null; });
    if (faltando.length) Logger.log("   ⚠ SEM DADO no cache (o navegador busca ao vivo só estes): " + faltando.join(", "));
    Object.keys(pacote.duracoesMs || {}).forEach(function (n) {
      Logger.log("   " + n + ": " + pacote.duracoesMs[n] + " ms" + (pacote.erros && pacote.erros[n] ? "  ⚠ " + pacote.erros[n] : ""));
    });
    if (mes === "todos" && pacote.erros && Object.keys(pacote.erros).length) Logger.log("   ⚠ " + JSON.stringify(pacote.erros));
  });
}
