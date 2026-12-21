// ===================================================================================
// C-SAT — LEITURA DAS BASES (cópias convertidas por CsatBases.js). Só leitura.
//
// Enquete Malasia (aba Base): A Data do Contato · B Enviado em · C Respondido em · D Protocolo · E Nome ·
//   F Canal · G Contato · H Responsável · I Nota ("4 - Satisfeito" / "Não respondido").
//   Datas no formato americano (M/D/AA). Um protocolo pode aparecer em mais de uma linha → contar DISTINTO.
//   A base tem enquetes de vários times (ex.: Experiência CB Hispana): a regra do NCC é confirmada em
//   diagnosticarRegrasCsat().
// BASE MALASIA: A Protocolo · B Empresa ("Natura - NCC") · AM Setor Fim · AO Status de Classificação ·
//   AP Status de finalização (colunas achadas pelo NOME do cabeçalho).
// Analistas Enquetes (Planilha1): cabeçalho na linha 2 — B Analista · C Time · D Data de Inclusão.
// ===================================================================================

// Texto vindo do .xlsx: desfaz "ê" literal e acento quebrado ("Ã¡") — para EXIBIR
function _corrigirTextoCsat_(s) {
  s = String(s == null ? "" : s);
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
  if (/Ã|Â/.test(s)) { try { s = decodeURIComponent(escape(s)); } catch (e) { /* mantém */ } }
  return s.replace(/\s+/g, " ").trim();
}
// Mesmo texto, sem acentos e em maiúsculas — para COMPARAR
function _normCsat_(s) {
  return _corrigirTextoCsat_(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

// "Enviado em": Date da planilha ou texto americano "M/D/AA H:MM" → Date; senão null
function _dataEnqueteCsat_(valor, exibido) {
  if (valor instanceof Date && !isNaN(valor.getTime())) return valor;
  var m = String(exibido || valor || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;
  var ano = Number(m[3].length === 2 ? "20" + m[3] : m[3]);
  var d = new Date(ano, Number(m[1]) - 1, Number(m[2]), Number(m[4] || 0), Number(m[5] || 0));
  return isNaN(d.getTime()) ? null : d;
}

// Nota "4 - Satisfeito" → 4; "Não respondido"/vazio → null
function _notaCsat_(t) {
  var m = String(t == null ? "" : t).match(/^\s*([1-5])\b/);
  return m ? Number(m[1]) : null;
}

// Enquetes agrupadas por PROTOCOLO: { protocolo: { enviado (1º envio), nota (resposta), responsavel, nome } }
function lerEnquetesCsat_() {
  var b = abrirAbaBaseCsat_("ENQUETES"), aba = b.aba;
  var ult = aba.getLastRow(); if (ult < 2) return {};
  var faixa = aba.getRange(2, 1, ult - 1, 9);
  var vals = faixa.getValues(), exib = faixa.getDisplayValues(), porProt = {};
  for (var i = 0; i < vals.length; i++) {
    var prot = String(exib[i][3] || "").trim(); if (!prot) continue;           // D Protocolo
    var enviado = _dataEnqueteCsat_(vals[i][1], exib[i][1]);                    // B Enviado em
    var nota = _notaCsat_(exib[i][8]);                                          // I Nota
    var p = porProt[prot] || (porProt[prot] = { protocolo: prot, enviado: null, nota: null, notaTexto: "", responsavel: "", responsavelTexto: "", nome: "" });
    if (enviado && (!p.enviado || enviado < p.enviado)) p.enviado = enviado;
    if (nota !== null && p.nota === null) { p.nota = nota; p.notaTexto = _corrigirTextoCsat_(exib[i][8]); }
    if (!p.responsavel) { p.responsavel = _normCsat_(exib[i][7]); p.responsavelTexto = _corrigirTextoCsat_(exib[i][7]); } // H Responsável
    if (!p.nome) p.nome = _normCsat_(exib[i][4]);                               // E Nome
  }
  return porProt;
}

// BASE MALASIA: { protocolo: { empresa, statusFinalizacao, setorFim, statusClassificacao } }
function lerMalasiaCsat_() {
  var aba = abrirAbaBaseCsat_("MALASIA").aba;
  var ult = aba.getLastRow(), ultCol = aba.getLastColumn(); if (ult < 2) return {};
  var dados = aba.getRange(1, 1, ult, ultCol).getDisplayValues();
  var cab = dados[0].map(_normCsat_);
  var col = function (nome) { return cab.indexOf(nome); };
  var cProt = col("PROTOCOLO"), cEmp = col("EMPRESA"), cFin = col("STATUS DE FINALIZACAO"), cSetor = col("SETOR FIM"), cClass = col("STATUS DE CLASSIFICACAO");
  var mapa = {};
  for (var i = 1; i < dados.length; i++) {
    var prot = String(dados[i][cProt] || "").trim(); if (!prot) continue;
    mapa[prot] = { empresa: _normCsat_(dados[i][cEmp]), statusFinalizacao: cFin !== -1 ? _normCsat_(dados[i][cFin]) : "",
                   setorFim: cSetor !== -1 ? _normCsat_(dados[i][cSetor]) : "", statusClassificacao: cClass !== -1 ? _normCsat_(dados[i][cClass]) : "" };
  }
  return mapa;
}

// Analistas Enquetes: { NOME NORMALIZADO: { time, inclusao } } — cabeçalho procurado nas 5 primeiras linhas
function lerAnalistasCsat_() {
  var aba = abrirAbaBaseCsat_("ANALISTAS").aba;
  var ult = aba.getLastRow(), ultCol = aba.getLastColumn(); if (ult < 2) return {};
  var vals = aba.getRange(1, 1, ult, ultCol).getValues(), exib = aba.getRange(1, 1, ult, ultCol).getDisplayValues();
  var h = -1, cNome = -1, cTime = -1, cInc = -1;
  for (var r = 0; r < Math.min(5, exib.length) && h === -1; r++) {
    var cab = exib[r].map(_normCsat_);
    cNome = cab.findIndex(function (x) { return x.indexOf("ANALISTA") !== -1; });
    if (cNome !== -1) { h = r; cTime = cab.indexOf("TIME"); cInc = cab.findIndex(function (x) { return x.indexOf("INCLUSAO") !== -1; }); }
  }
  if (h === -1) throw new Error("Analistas Enquetes: cabeçalho \"Analista...\" não encontrado nas 5 primeiras linhas.");
  var mapa = {};
  for (var i = h + 1; i < exib.length; i++) {
    var nome = _normCsat_(exib[i][cNome]); if (!nome) continue;
    mapa[nome] = { time: cTime !== -1 ? _normCsat_(exib[i][cTime]) : "", inclusao: cInc !== -1 && vals[i][cInc] instanceof Date ? vals[i][cInc] : null };
  }
  return mapa;
}

// ===================================================================================
// C-SAT — BASES NOVAS (desde 28/10/2026): exportações CSV da plataforma da Central de Experiência TI - NCC
//   pesquisas-<período>.csv: Data do Contato; Enviado em; Respondido em; Protocolo (#C-0179); Nome; Canal; Contato;
//                            Responsável; Nota; Pesquisa; Comentário — datas dd/MM/aaaa HH:mm:ss
//   conversas-<período>.csv: Protocolo (179); …; Setor; …; Motivo Fechamento ("Teste NCC" = teste, fica de fora)
// Ficam numa pasta do Drive (propriedade CSAT_PASTA_EXPORTACOES; criar com configurarPastaCsatExportacoes()).
// Lê TODOS os CSVs da pasta; protocolo repetido em mais de um arquivo → vale o arquivo atualizado por último.
// ===================================================================================
var CSAT_NOVA_BASE_DESDE_ = new Date(2026, 9, 28);
var CSAT_PASTA_EXPORT_NOME_ = "Daily NCC - Exportações C-SAT";

// Uma vez, no editor: cria (ou mostra) a pasta onde ficam as exportações. Compartilhe a pasta (leitura) com quem usa o painel.
function configurarPastaCsatExportacoes() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("CSAT_PASTA_EXPORTACOES"), pasta = null;
  if (id) { try { pasta = DriveApp.getFolderById(id); } catch (e) { pasta = null; } }
  if (!pasta) { pasta = DriveApp.createFolder(CSAT_PASTA_EXPORT_NOME_); props.setProperty("CSAT_PASTA_EXPORTACOES", pasta.getId()); }
  Logger.log("Pasta das exportações de C-SAT: " + pasta.getName() + " → " + pasta.getUrl());
  return pasta.getUrl();
}

// CSVs da pasta cujo nome começa com o prefixo ("pesquisas" / "conversas"), do mais antigo ao mais recente
function _csvsCsat_(prefixo) {
  var id = PropertiesService.getScriptProperties().getProperty("CSAT_PASTA_EXPORTACOES");
  if (!id) return [];
  var it = DriveApp.getFolderById(id).getFiles(), lista = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed() || f.getName().toLowerCase().indexOf(prefixo) !== 0) continue;
    var texto = f.getBlob().getDataAsString("UTF-8").replace(/^\uFEFF/, "");
    lista.push({ nome: f.getName(), atualizado: f.getLastUpdated(), linhas: Utilities.parseCsv(texto, ";") });
  }
  return lista.sort(function (a, b) { return a.atualizado - b.atualizado; });
}

// "25/11/2026 16:06:07" ou "25/11/2026, 16:06:07" → Date; senão null
function _dataBrCsat_(t) {
  var m = String(t == null ? "" : t).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  return isNaN(d.getTime()) ? null : d;
}

// { enquetes: { "#C-0179": { protocolo, enviado, nota, notaTexto, responsavelTexto, nome } }, arquivos: [...] }
// Sem as conversas com Motivo Fechamento "Teste NCC".
// A pasta fica no Meu Drive de quem exporta, e a conta da atualização automática não a abre. Por isso o gatilho de hora
// em hora (sincronizarServiceNow → sincronizarCsat) copia as enquetes para a Matriz, usada quando a pasta não abre.
// A cópia não leva o nome de quem respondeu. Datas gravadas como texto para o fuso da planilha não mexer nelas.
var ABA_COPIA_CSAT_ = "CSAT_EXPORTACOES";
function lerEnquetesNovasCsat_() {
  try { return _lerPastaCsat_(); }
  catch (e) {
    var copia = _lerCopiaCsat_();
    if (copia) return copia;
    throw e;
  }
}

function _lerCopiaCsat_() {
  var ss = abrirMatriz_(), aba = ss && ss.getSheetByName(ABA_COPIA_CSAT_);
  if (!aba || aba.getLastRow() < 2) return null;
  var enquetes = {}, arquivos = [];
  aba.getRange(2, 1, aba.getLastRow() - 1, 7).getDisplayValues().forEach(function (l) {
    if (l[5]) arquivos.push(l[5]);
    if (!l[0]) return;
    var d = l[1].match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
    enquetes[l[0]] = { protocolo: l[0], enviado: d ? new Date(+d[1], d[2] - 1, +d[3], +d[4], +d[5], +d[6]) : null,
                       nota: l[2] === "" ? null : Number(l[2]), notaTexto: l[3], responsavelTexto: l[4], comentario: l[6], nome: "" };
  });
  return { enquetes: enquetes, arquivos: arquivos };
}

function sincronizarCsat() {
  var pasta = _lerPastaCsat_(), tz = Session.getScriptTimeZone();
  var linhas = Object.keys(pasta.enquetes).sort().map(function (k, i) {
    var p = pasta.enquetes[k];
    return [p.protocolo, p.enviado ? Utilities.formatDate(p.enviado, tz, "yyyy-MM-dd HH:mm:ss") : "",
            p.nota === null ? "" : String(p.nota), p.notaTexto, p.responsavelTexto, pasta.arquivos[i] || "", p.comentario || ""];
  });
  if (!linhas.length) throw new Error("nenhuma enquete nos CSVs da pasta; a cópia anterior foi mantida");
  var aba = _garantirAba_(abrirMatriz_(), ABA_COPIA_CSAT_, ["Protocolo", "Enviado em", "Nota", "Nota (texto)", "Responsável", "Arquivos lidos", "Comentário"]);
  var faltam = linhas.length + 1 - aba.getMaxRows();
  if (faltam > 0) aba.insertRowsAfter(aba.getMaxRows(), faltam);
  aba.getRange(2, 1, linhas.length, 7).setNumberFormat("@").setValues(linhas);
  var sobra = aba.getLastRow() - linhas.length - 1;
  if (sobra > 0) aba.getRange(linhas.length + 2, 1, sobra, 7).clearContent();
  var lida = _lerCopiaCsat_();
  var respondidas = Object.keys(lida.enquetes).filter(function (k) { return lida.enquetes[k].nota !== null; }).length;
  Logger.log("[C-SAT] " + linhas.length + " enquetes copiadas para a aba " + ABA_COPIA_CSAT_ + " · lidas de volta: " +
    Object.keys(lida.enquetes).length + " · respondidas: " + respondidas);
}

function _lerPastaCsat_() {
  var pesquisas = _csvsCsat_("pesquisas"), conversas = _csvsCsat_("conversas");
  var arquivos = pesquisas.concat(conversas).map(function (a) { return a.nome; });
  if (!pesquisas.length) return { enquetes: {}, arquivos: arquivos };
  var motivo = {};
  conversas.forEach(function (a) {
    var cab = (a.linhas[0] || []).map(_normCsat_), cP = cab.indexOf("PROTOCOLO"), cM = cab.indexOf("MOTIVO FECHAMENTO");
    if (cP === -1) return;
    a.linhas.slice(1).forEach(function (l) {
      var n = parseInt(String(l[cP] || "").replace(/\D/g, ""), 10);
      if (!isNaN(n)) motivo[n] = cM === -1 ? "" : _normCsat_(l[cM]);
    });
  });
  var porProt = {};
  pesquisas.forEach(function (a) {
    var cab = (a.linhas[0] || []).map(_normCsat_), c = function (nome) { return cab.indexOf(nome); };
    var cEnv = c("ENVIADO EM"), cProt = c("PROTOCOLO"), cNota = c("NOTA"), cResp = c("RESPONSAVEL"), cNome = c("NOME"), cCom = c("COMENTARIO");
    if (cProt === -1 || cEnv === -1 || cNota === -1) throw new Error("Exportação " + a.nome + ": cabeçalho sem Protocolo / Enviado em / Nota.");
    a.linhas.slice(1).forEach(function (l) {
      var prot = String(l[cProt] || "").trim(); if (!prot) return;
      var n = parseInt(prot.replace(/\D/g, ""), 10);
      if (String(motivo[n] || "").indexOf("TESTE") !== -1) { delete porProt[prot]; return; } // Teste NCC
      porProt[prot] = { protocolo: prot, enviado: _dataBrCsat_(l[cEnv]), nota: _notaCsat_(l[cNota]), notaTexto: _corrigirTextoCsat_(l[cNota]),
                        responsavelTexto: cResp === -1 ? "" : _corrigirTextoCsat_(l[cResp]), nome: cNome === -1 ? "" : _normCsat_(l[cNome]),
                        comentario: cCom === -1 ? "" : _corrigirTextoCsat_(l[cCom]) };
    });
  });
  return { enquetes: porProt, arquivos: arquivos };
}

// ===================================================================================
// PÁGINA C-SAT — obterDadosCsat (mês do filtro). Regra combinada em 06/11/2026:
//   NCC = protocolo da enquete existe na BASE MALASIA e o Status de finalização não é "Teste NCC".
//   Mês e semana pela data de ENVIO (col. B). Só a partir de out/2026 (CSAT_INICIO_). Contagem por protocolo distinto.
//   Respondida = nota de 1 a 5. Promotor = 4 e 5 · Neutro = 3 · Detrator = 1 e 2.
//   C-SAT = promotores ÷ respondidas · Response Rate = respondidas ÷ enviadas.
//   Semanas de domingo a sábado, cortadas no mês (semana 1 de out/2026 = 01 a 03). Até 02/12/2026 eram de segunda a domingo.
// ===================================================================================
var CSAT_INICIO_ = new Date(2026, 9, 1);
var CSAT_NOMES_NOTA_ = { 1: "Muito Insatisfeito", 2: "Insatisfeito", 3: "Neutro", 4: "Satisfeito", 5: "Muito Satisfeito" };

function obterDadosCsat() {
  try {
    var periodo = obterPeriodo(), tz = Session.getScriptTimeZone();
    var inicio = periodo.inicio < CSAT_INICIO_ ? CSAT_INICIO_ : periodo.inicio, fim = periodo.fim;
    var enq = lerEnquetesCsat_(), mal = lerMalasiaCsat_();
    var fmt = function (d, f) { return Utilities.formatDate(d, tz, f); };
    var env = 0, resp = 0, prom = 0, neu = 0, det = 0, notas = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    var semanas = {}, linhas = [], dMin = null, dMax = null, listaDetratores = [];

    // Desde 28/10/2026 valem as exportações novas (pasta CSAT_PASTA_EXPORTACOES); antes, Enquete Malasia + BASE MALASIA
    var novas = { enquetes: {}, arquivos: [] };
    try { novas = lerEnquetesNovasCsat_(); } catch (eNovas) { console.warn("C-SAT — exportações novas: " + eNovas.message); }
    var corte = Object.keys(novas.enquetes).length ? CSAT_NOVA_BASE_DESDE_ : null, lista = [];
    Object.keys(enq).forEach(function (k) {
      var p = enq[k], m = mal[p.protocolo];
      if (!m || m.statusFinalizacao.indexOf("TESTE") !== -1) return;          // só NCC, sem Teste NCC
      if (corte && p.enviado && p.enviado >= corte) return;                   // período coberto pela base nova
      lista.push(p);
    });
    if (corte) Object.keys(novas.enquetes).forEach(function (k) { var p = novas.enquetes[k]; if (p.enviado && p.enviado >= corte) lista.push(p); });
    lista.forEach(function (p) {
      if (!p.enviado || p.enviado < inicio || p.enviado >= fim) return;
      env++;
      if (!dMin || p.enviado < dMin) dMin = p.enviado;
      if (!dMax || p.enviado > dMax) dMax = p.enviado;
      var classe = "Não respondido";
      if (p.nota !== null) {
        resp++; notas[p.nota]++;
        if (p.nota >= 4) { prom++; classe = "Promotor"; } else if (p.nota === 3) { neu++; classe = "Neutro"; } else { det++; classe = "Detrator"; }
      }
      // Semana (domingo a sábado) dentro do mês do envio
      var d = new Date(p.enviado.getFullYear(), p.enviado.getMonth(), p.enviado.getDate());
      var dom = new Date(d); dom.setDate(d.getDate() - d.getDay());
      var iniMes = new Date(d.getFullYear(), d.getMonth(), 1), fimMes = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      var de = dom < iniMes ? iniMes : dom, ate = new Date(dom); ate.setDate(dom.getDate() + 6); if (ate > fimMes) ate = fimMes;
      var chave = fmt(de, "yyyy-MM-dd");
      // numero = posição da semana no mês (01–07/11 = 1 ... 29–30/11 = 5), mesmo sem envio nas semanas anteriores
      var s = semanas[chave] || (semanas[chave] = { chave: chave, de: fmt(de, "dd/MM"), ate: fmt(ate, "dd/MM"), mes: fmt(de, "MM/yyyy"),
                                                     numero: Math.floor((de.getDate() + iniMes.getDay() - 1) / 7) + 1, enviadas: 0, respondidas: 0, promotores: 0 });
      s.enviadas++; if (p.nota !== null) { s.respondidas++; if (p.nota >= 4) s.promotores++; }
      linhas.push([p.protocolo, fmt(p.enviado, "dd/MM/yyyy HH:mm"), p.notaTexto || "Não respondido", classe]); // sem o nome do responsável
      if (p.nota !== null && p.nota <= 2) listaDetratores.push({ protocolo: p.protocolo, enviado: fmt(p.enviado, "dd/MM/yyyy HH:mm"), nota: p.notaTexto, comentario: p.comentario || "" });
    });

    var listaSemanas = Object.keys(semanas).sort().map(function (k) { return semanas[k]; });
    listaSemanas.forEach(function (s) {
      s.csat = s.respondidas ? s.promotores / s.respondidas * 100 : null;
      s.responseRate = s.enviadas ? s.respondidas / s.enviadas * 100 : null;
    });
    linhas.sort(function (a, b) { return a[1] < b[1] ? -1 : 1; });

    return {
      sucesso: true, enviadas: env, respondidas: resp, promotores: prom, neutros: neu, detratores: det,
      csat: resp ? prom / resp * 100 : null, responseRate: env ? resp / env * 100 : null,
      notas: [5, 4, 3, 2, 1].map(function (n) { return { nota: n, nome: CSAT_NOMES_NOTA_[n], valor: notas[n] }; }),
      semanas: listaSemanas, comentariosDetratores: listaDetratores.slice(0, 200),
      periodoTexto: dMin ? fmt(dMin, "dd/MM/yyyy") + " a " + fmt(dMax, "dd/MM/yyyy") : "",
      cabecalhos: ["Protocolo", "Enviado em", "Nota", "Classificação"],
      linhas: linhas.slice(0, LIMITE_LINHAS_MODAL), totalLinhas: linhas.length,
      aba: corte ? "Enquete Malasia + BASE MALASIA até 27/10/2026 · exportações da Central desde 28/10 (" + novas.arquivos.join(", ") + ")"
                 : "Enquete Malasia (Base) + BASE MALASIA"
    };
  } catch (erro) {
    return { sucesso: false, enviadas: 0, respondidas: 0, notas: [], semanas: [], cabecalhos: [], linhas: [],
             mensagem: erro && erro.message ? erro.message : String(erro) };
  }
}

// Diagnóstico (só leitura): testa regras para isolar as enquetes do NCC e compara com a conferência do print
// (Ago/26: 122 enviadas · 46 respondidas · 42 promotores | Set/26: 99 · 41 · 36 | Out/26 de 01 a 21: 64 · 17 · 17)
function diagnosticarRegrasCsat() {
  var enq = lerEnquetesCsat_(), mal = lerMalasiaCsat_(), anal = lerAnalistasCsat_();
  var times = {};
  Object.keys(anal).forEach(function (n) { times[anal[n].time] = (times[anal[n].time] || 0) + 1; });
  Logger.log("Protocolos distintos na Enquete Malasia: " + Object.keys(enq).length + " · na BASE MALASIA: " + Object.keys(mal).length +
             " · analistas na lista: " + Object.keys(anal).length + " (times: " + JSON.stringify(times) + ")");

  // Times do NCC na lista: "NCC - TURNO A DIA", "NCC - TURNO B NOITE"... (não "IM")
  var ehNcc = function (p) { return !!anal[p.responsavel] && anal[p.responsavel].time.indexOf("NCC") === 0; };
  var ehOutroTime = function (p) { return !!anal[p.responsavel] && anal[p.responsavel].time.indexOf("NCC") !== 0; };
  var semTeste = function (p) { var m = mal[p.protocolo]; return !m || m.statusFinalizacao.indexOf("TESTE") === -1; };
  var naMalasia = function (p) { return !!mal[p.protocolo]; };
  var depoisInclusao = function (p) { var a = anal[p.responsavel]; return !!a && (!a.inclusao || p.enviado >= a.inclusao); };
  var regras = {
    "R0 todas as enquetes": function () { return true; },
    "R2 protocolo na BASE MALASIA, sem Teste NCC": function (p) { return naMalasia(p) && semTeste(p); },
    "R5 responsável de time NCC (lista de analistas)": function (p) { return ehNcc(p); },
    "R6 R5 sem Teste NCC": function (p) { return ehNcc(p) && semTeste(p); },
    "R7 R5 + protocolo na BASE MALASIA sem Teste NCC": function (p) { return ehNcc(p) && naMalasia(p) && semTeste(p); },
    "R8 tira responsáveis de outros times (EXP BR, HISPANA), sem Teste NCC": function (p) { return !ehOutroTime(p) && semTeste(p); },
    "R9 R8 + protocolo na BASE MALASIA": function (p) { return !ehOutroTime(p) && naMalasia(p) && semTeste(p); },
    "R10 R6 só depois da data de inclusão do analista na lista": function (p) { return ehNcc(p) && semTeste(p) && depoisInclusao(p); }
  };
  var periodos = [
    ["Ago/26", new Date(2026, 7, 1), new Date(2026, 8, 1)],
    ["Set/26", new Date(2026, 8, 1), new Date(2026, 9, 1)],
    ["Out/26 01-21", new Date(2026, 9, 1), new Date(2026, 9, 22)],
    ["Out/26 mês", new Date(2026, 9, 1), new Date(2026, 10, 1)]
  ];
  Object.keys(regras).forEach(function (nomeRegra) {
    var filtro = regras[nomeRegra], partes = [];
    periodos.forEach(function (per) {
      var env = 0, resp = 0, prom = 0;
      Object.keys(enq).forEach(function (k) {
        var p = enq[k];
        if (!p.enviado || p.enviado < per[1] || p.enviado >= per[2] || !filtro(p)) return;
        env++;
        if (p.nota !== null) { resp++; if (p.nota >= 4) prom++; }
      });
      partes.push(per[0] + ": " + env + " env · " + resp + " resp · " + prom + " prom · RR " + (env ? (resp / env * 100).toFixed(2) : "-") +
                  "% · C-SAT " + (resp ? (prom / resp * 100).toFixed(2) : "-") + "%");
    });
    Logger.log(nomeRegra + "\n   " + partes.join("\n   "));
  });
  Logger.log("Esperado (conferência do print/Databricks): Ago/26 122·46·42 | Set/26 99·41·36 | Out/26 01-21 64·17·17");

  // Quem atendeu as enquetes de Set/26 (protocolo na BASE MALASIA, sem Teste NCC): responsável, time na lista e quantidade
  var ini = new Date(2026, 8, 1), fim = new Date(2026, 9, 1), porResp = {};
  Object.keys(enq).forEach(function (k) {
    var p = enq[k];
    if (!p.enviado || p.enviado < ini || p.enviado >= fim || !naMalasia(p) || !semTeste(p)) return;
    var chave = (p.responsavel || "(vazio)") + " — " + (anal[p.responsavel] ? anal[p.responsavel].time : "FORA DA LISTA");
    porResp[chave] = (porResp[chave] || 0) + 1;
  });
  Logger.log("Set/26 por responsável (time):\n   " + Object.keys(porResp).sort(function (a, b) { return porResp[b] - porResp[a]; })
    .map(function (k) { return porResp[k] + " · " + k; }).join("\n   "));
}
