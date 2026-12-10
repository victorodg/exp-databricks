// ===================================================================================
// DETALHAMENTO DE INCIDENTES — "Onde e o que foi afetado" (páginas Incidentes Críticos e SEV 3)
// Proposta aprovada em 17/11/2026 (artifact "Detalhamento de Incidentes Críticos", versão 3).
//
// Base: os mesmos incidentes da página (Daily do mês › IC + SEV 3, filtrados pela Definição do INC).
// Cada incidente é completado pelo Registro de Incidentes (aba RegistroINC), ligado pelo número do INC.
// O registro está em DOIS arquivos (DET_REGISTROS_INC_): o legado vai até outubro/2026 e o atual vale de
// novembro em diante. Os dois são lidos e o mais novo prevalece quando o mesmo INC aparece nos dois.
//
// Regras (na ordem):
//   1. INC na Daily e ainda não no RegistroINC → Título, Abrangência e Serviço da Daily (B, C, D);
//      processo, alerta e grupo ficam "Não informado".
//   2. Abrangência sem país, mas com localidade conhecida → país deduzido pela localidade
//      (tabela localidade → país montada com os próprios registros).
//   3. Abrangência ilegível no RegistroINC → usa a da Daily (o registro não tem dado para valer).
//   4. "LATAM" → conta como LATAM, sem abrir por país, e vai para a lista de conferência.
//   5. Daily e RegistroINC com Abrangências diferentes, as duas legíveis → vale o RegistroINC; o caso vai
//      para a lista de conferência.
//   Severidade diferente entre a Daily e o RegistroINC → vai para a conferência (a seção segue a página).
//   6. Grafias diferentes do mesmo nome (acento, espaço, maiúscula, idioma do país) → um nome só.
// Incidente em mais de um país conta em cada país (igual ao Book Executivo).
//
// Só leitura: não grava em planilha nenhuma. Usa o CacheService (10 min) só para acelerar.
// O front chama obterDadosPainel("obterDetalhamentoIncidentes", mes) — Meses.gs.
// ===================================================================================

var DET_REGISTROS_INC_ = [
  { nome: "Incidentes_Legado_Ate_Outubro2026", id: "1PlCM6BTdHFso7ZgA48uk60M0_YwA-SIfltHP-N4RIN4", aba: "RegistroINC" },
  { nome: "Incidentes_Atual_V2",               id: "1RG03SzEB58sBnuW-ZX_nxcUyAUoQc14oidNXHJ0B-Vs", aba: "RegistroINC" }
];
var DET_CACHE_PREFIXO_ = "det:v1:";
var DET_CACHE_TTL_S_ = 10 * 60;
var DET_HISTORICO_MESES_ = 6;
var DET_NAO_INFORMADO_ = "Não informado";

var DET_PAISES_ = {
  "BRASIL": "Brasil", "BRAZIL": "Brasil", "MEXICO": "México", "CHILE": "Chile", "ARGENTINA": "Argentina",
  "COLOMBIA": "Colômbia", "PERU": "Peru", "ECUADOR": "Equador", "EQUADOR": "Equador"
};
var DET_LATAM_ = { "LATAM": 1, "HISPANA": 1 };
var DET_TIPOS_LOCAL_ = [
  [/^CDS?$/, "CD"], [/^HUBS?$/, "Hub"], [/^FABRICAS?$/, "Fábrica"], [/^PEAS?$/, "PEA"], [/^ARMAZEM VERTICAL$/, "Armazém vertical"]
];
var DET_APELIDOS_LOCAL_ = { "RS": "Rio Grande do Sul" };

// Registra a função no filtro de mês (Meses.gs). Este arquivo vem depois do Meses.gs no projeto.
if (typeof PAINEL_MESES_ !== "undefined") {
  PAINEL_MESES_.obterDetalhamentoIncidentes = { mesclar: "mesclarDetalhamento_", fontes: ["URL_PLANILHA_DAILY"] };
}

function obterDetalhamentoIncidentes() {
  var cfg = obterConfig(), periodo = obterPeriodo(), mes = cfg.MES_CHAVE;
  var chaveCache = DET_CACHE_PREFIXO_ + mes;
  try {
    var guardado = CacheService.getScriptCache().get(chaveCache);
    if (guardado) return JSON.parse(guardado);
  } catch (e) { /* recalcula */ }

  var registro = _detLerRegistros_();
  var daily = _detLerDaily_(cfg, periodo);
  var mapaLocais = _detMapaLocalPais_(registro.lista.concat(daily));

  var incidentes = [], conferencia = [];
  daily.forEach(function (d) {
    var r = registro.porInc[d.inc] || null, trat = [];
    if (r && r.sev && _detNorm_(r.sev).replace(/\s/g, "") !== d.sev.replace(/\s/g, "")) {
      conferencia.push({ inc: d.inc, sev: d.sev, motivo: "Severidade diferente: Daily " + d.sev + ", RegistroINC " + r.sev, daily: d.abrangencia, registro: r.abrangencia });
    }
    var abrDaily = _detParseAbrangencia_(d.abrangencia, mapaLocais);
    var abrReg = r ? _detParseAbrangencia_(r.abrangencia, mapaLocais) : null;
    var abr, textoAbr, servicos;

    if (!r) {
      trat.push("Sem registro: dados da Daily");
      abr = abrDaily; textoAbr = d.abrangencia; servicos = _detListaServicos_(d.servico);
    } else {
      servicos = _detListaServicos_(r.servicos);
      if (!servicos.length) servicos = _detListaServicos_(d.servico);
      if (abrReg.legivel) {
        abr = abrReg; textoAbr = r.abrangencia;
        if (abrDaily.legivel && _detAssinaturaAbr_(abrDaily) !== _detAssinaturaAbr_(abrReg)) {
          conferencia.push({ inc: d.inc, sev: d.sev, motivo: "Daily e RegistroINC diferentes (vale o registro)", daily: d.abrangencia, registro: r.abrangencia });
        }
      } else if (abrDaily.legivel) {
        abr = abrDaily; textoAbr = d.abrangencia;
        trat.push("Abrangência da Daily (registro ilegível)");
        conferencia.push({ inc: d.inc, sev: d.sev, motivo: "Abrangência ilegível no RegistroINC (usada a da Daily)", daily: d.abrangencia, registro: r.abrangencia });
      } else {
        abr = abrReg; textoAbr = r.abrangencia;
      }
    }
    if (abr.inferido) trat.push("País deduzido pela localidade");
    if (abr.latam) conferencia.push({ inc: d.inc, sev: d.sev, motivo: "Abrangência LATAM (sem país)", daily: d.abrangencia, registro: r ? r.abrangencia : "" });
    if (!abr.paises.length) conferencia.push({ inc: d.inc, sev: d.sev, motivo: "País não identificado", daily: d.abrangencia, registro: r ? r.abrangencia : "" });

    incidentes.push({
      inc: d.inc, sev: d.sev, grupo: d.sev === "SEV 3" ? "sev3" : "ic", data: d.data,
      titulo: (r && r.titulo) || d.titulo || "",
      abrangencia: _detTextoCurto_(textoAbr),
      servicos: servicos.length ? servicos : [DET_NAO_INFORMADO_],
      paises: abr.paises.length ? abr.paises : [DET_NAO_INFORMADO_],
      locais: abr.locais,
      processo: (r && _detLimpo_(r.processo)) || DET_NAO_INFORMADO_,
      alerta: r ? _detSimNao_(r.alerta) : DET_NAO_INFORMADO_,
      resolvedor: (r && _detLimpo_(r.resolvedor)) || DET_NAO_INFORMADO_,
      mttrMin: d.mttrMin,
      fonte: r ? "RegistroINC" : "Daily",
      tratamentos: trat
    });
  });

  var saida = {
    periodo: periodo.rotulo,
    mes: mes,
    fonte: "Daily › " + (cfg.ABA_IC_SEV3 || "IC + SEV 3") + " + RegistroINC (" + DET_REGISTROS_INC_.map(function (x) { return x.nome; }).join(" e ") + ")",
    avisosRegistro: registro.avisos,
    incidentes: incidentes,
    conferencia: conferencia,
    historico: _detHistorico_(),
    avisosHistorico: _detAvisosHistorico_,
    geradoEm: Date.now()
  };
  try {
    var txt = JSON.stringify(saida);
    if (txt.length < 95000) CacheService.getScriptCache().put(chaveCache, txt, DET_CACHE_TTL_S_);
  } catch (e) { /* sem cache */ }
  return saida;
}

// "Todos os dados": junta os incidentes de cada mês (o front recalcula os agrupamentos)
function mesclarDetalhamento_(rs) {
  return {
    periodo: "", mes: "todos", fonte: rs[0].fonte,
    avisosRegistro: rs[0].avisosRegistro || [],
    incidentes: [].concat.apply([], rs.map(function (r) { return r.incidentes || []; })),
    conferencia: [].concat.apply([], rs.map(function (r) { return r.conferencia || []; })),
    historico: rs[rs.length - 1].historico || [],
    geradoEm: Date.now()
  };
}

// ---------- Leitura ----------

// Os dois arquivos do RegistroINC. Colunas: A Severidade · B Chamado · C Título · D Abrangência ·
// U Processo de Negócio · V Serviços Afetados · W Tem Alerta? · Z Grupo Resolvedor (procuradas pelo nome).
function _detLerRegistros_() {
  var porInc = {}, lista = [], avisos = [];
  DET_REGISTROS_INC_.forEach(function (fonte) {
    try {
      var aba = SpreadsheetApp.openById(fonte.id).getSheetByName(fonte.aba);
      if (!aba) { avisos.push(fonte.nome + ": aba " + fonte.aba + " não encontrada"); return; }
      var ult = aba.getLastRow(), ultCol = Math.min(aba.getLastColumn(), 30);
      if (ult < 2) return;
      var v = aba.getRange(1, 1, ult, ultCol).getValues(), cab = v[0].map(function (c) { return _detNorm_(c); });
      var col = function (nome, padrao) { var i = cab.indexOf(_detNorm_(nome)); return i === -1 ? padrao : i; };
      var c = {
        sev: col("Severidade", 0), chamado: col("Chamado", 1), titulo: col("Título do Incidente", 2), abr: col("Abrangência", 3),
        processo: col("Processo de Negócio", 20), servicos: col("Serviços Afetados", 21),
        alerta: col("Tem Alerta? (Sim/Não)", 22), resolvedor: col("Grupo Resolvedor", 25)
      };
      for (var i = 1; i < v.length; i++) {
        var l = v[i], incs = String(l[c.chamado] || "").toUpperCase().match(/INC\d+/g);
        if (!incs) continue;
        var reg = {
          sev: _detLimpo_(l[c.sev]), titulo: _detLimpo_(l[c.titulo]), abrangencia: String(l[c.abr] || ""), processo: l[c.processo],
          servicos: l[c.servicos], alerta: l[c.alerta], resolvedor: l[c.resolvedor]
        };
        lista.push(reg);
        incs.forEach(function (inc) { porInc[inc] = reg; }); // o arquivo mais novo vem depois e prevalece
      }
    } catch (e) {
      avisos.push(fonte.nome + ": " + (e && e.message ? e.message : e));
    }
  });
  return { porInc: porInc, lista: lista, avisos: avisos };
}

// Daily do mês › IC + SEV 3 — mesmos incidentes e mesmo período da página.
// A INC · B Título · C Abrangência · D Serviço Afetado · E Severidade · G Definição do INC · I Fim do Impacto
function _detLerDaily_(cfg, periodo) {
  var planilha = obterPlanilhaAlvo();
  var nomeAba = cfg.ABA_IC_SEV3 || "IC + SEV 3";
  var aba = obterAbaFlexivel(planilha, nomeAba);
  if (!aba) throw new Error("Aba '" + nomeAba + "' não encontrada na planilha Daily do mês.");
  var ult = aba.getLastRow();
  var brutos = ult >= 2 ? aba.getRange(2, 1, ult - 1, 18).getValues() : [];
  // A col. D só é "Serviço Afetado" a partir de out/2026 (antes era "IM Responsável"): sem esse cabeçalho, o serviço
  // da Daily fica vazio ("Não informado") em vez de mostrar o nome do IM.
  var temServico = /^SERVICO/.test(_normalizarTextoInc(aba.getRange(1, 4).getDisplayValue()));
  var fuso = planilha.getSpreadsheetTimeZone(), saida = [];
  brutos.forEach(function (l) {
    var inc = (String(l[0] || "").toUpperCase().match(/INC\d+/) || [""])[0];
    if (!inc) return;
    var sev = _normalizarSeveridadeInc(l[4]) || (_ehSev3Inc(l[4]) ? "SEV 3" : "");
    if (!sev) return;
    var abertura = _converterDataInc(_horarioDaPlanilhaInc_(l[6], fuso));
    if (!abertura || abertura < periodo.inicio || abertura >= periodo.fim) return;
    saida.push({
      inc: inc, sev: sev, data: formatarDataSimples(abertura),
      titulo: _detLimpo_(l[1]), abrangencia: String(l[2] || ""), servico: temServico ? l[3] : "",
      mttrMin: _calcularMttrMinutos(abertura, _horarioDaPlanilhaInc_(l[8], fuso))
    });
  });
  return saida;
}

// Pacotes que o ETL já guarda (cache / Matriz) → total, SEV 0, SEV 1, SLA e SEV 3 de cada mês
var _detAvisosHistorico_ = [];
function _detHistorico_() {
  var meses = mesesDisponiveis().slice(-DET_HISTORICO_MESES_), saida = [];
  _detAvisosHistorico_ = [];
  meses.forEach(function (m) {
    try {
      var b64 = lerCachePainelComprimido_(m) || _detPacoteMatriz_(m), p = b64 ? _descomprimirPacote_(b64) : null;
      var d = p && p.dados && p.dados.obterDadosGraficoDiario, s3 = p && p.dados && p.dados.obterDadosSEV3;
      if (!d || d.erro) { _detAvisosHistorico_.push(m + ": " + (!b64 ? "sem pacote" : !p ? "pacote ilegível" : !d ? "pacote sem incidentes" : d.erro)); return; }
      var sev0 = 0, sev1 = 0;
      (d.listaBruta || []).forEach(function (i) { if (i.severidade === "SEV 0") sev0++; else if (i.severidade === "SEV 1") sev1++; });
      var sla = d.sla || {};
      saida.push({
        mes: m, rotulo: rotuloMes_(m), sev0: sev0, sev1: sev1, total: sev0 + sev1,
        slaPct: sla.totalSla ? sla.dentroSla / sla.totalSla * 100 : null,
        sev3: s3 && s3.kpis ? s3.kpis.total : null
      });
    } catch (e) { _detAvisosHistorico_.push(m + ": " + (e && e.message ? e.message : e)); }
  });
  return saida;
}

// Pacote do mês na Matriz (OURO_PACOTES), lido uma vez por execução (Etl.gs → _lerPacotesMatriz_). Só leitura.
var _detPacotesMemo_ = null;
function _detPacoteMatriz_(mes) {
  if (!_detPacotesMemo_) { var ss = abrirMatriz_(); _detPacotesMemo_ = ss ? _lerPacotesMatriz_(ss) : {}; }
  var p = _detPacotesMemo_[mes];
  return p && p.b64 ? p.b64 : null;
}

// ---------- Abrangência ----------

// Texto → { paises:[], locais:[{tipo,nome}], legivel, latam, inferido }
function _detParseAbrangencia_(texto, mapaLocais) {
  var a = String(texto || "").replace(/[✅❌✔•]/g, ",").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
  var res = { paises: [], locais: [], legivel: false, latam: false, inferido: false };
  if (!a) return res;
  if (DET_LATAM_[_detNorm_(a)]) { res.paises = ["LATAM"]; res.latam = true; res.legivel = true; return res; }

  var m = a.match(/^([^,\-–]+?)\s*[-–]\s*(.+)$/), pais = m ? DET_PAISES_[_detNorm_(m[1])] : null;
  if (pais) {
    res.paises = [pais];
    res.locais = _detLocais_(m[2]);
  } else {
    var partes = a.split(/\s*,\s*|\s+e\s+|\s+y\s+/i).filter(Boolean);
    var paises = partes.map(function (p) { return DET_PAISES_[_detNorm_(p)]; });
    if (partes.length && paises.every(Boolean)) res.paises = _detUnicos_(paises);
    else res.locais = _detLocais_(a);
  }
  if (res.locais === null) { res.locais = []; return res; } // texto que não é localidade (ex.: o impacto)
  if (!res.paises.length && res.locais.length && mapaLocais) {
    var deduzidos = _detUnicos_(res.locais.map(function (l) { return mapaLocais[_detChaveLocal_(l)]; }).filter(Boolean));
    if (deduzidos.length) { res.paises = deduzidos; res.inferido = true; }
  }
  res.legivel = res.paises.length > 0;
  return res;
}

// "CD Murici e CD Cabreúva", "CDs Uberlândia, Simões Filho e Matias Barbosa", "CD e HUB Cabreúva",
// "Fábrica Cajamar e Armazém Vertical" → [{tipo,nome}]. null se algum pedaço não parece uma localidade.
function _detLocais_(texto) {
  var partes = String(texto || "").split(/\s*,\s*|\s+e\s+|\s+y\s+/i).map(function (p) { return p.trim(); }).filter(Boolean);
  var saida = [], tipo = "";
  for (var i = 0; i < partes.length; i++) {
    var p = partes[i], n = _detNorm_(p), achou = null;
    for (var t = 0; t < DET_TIPOS_LOCAL_.length && !achou; t++) {
      var palavras = n.split(" ");
      for (var k = Math.min(2, palavras.length); k >= 1 && !achou; k--) {
        if (DET_TIPOS_LOCAL_[t][0].test(palavras.slice(0, k).join(" "))) achou = { tipo: DET_TIPOS_LOCAL_[t][1], resto: p.split(/\s+/).slice(k).join(" ") };
      }
    }
    if (achou) { tipo = achou.tipo; p = achou.resto; }
    else if (!tipo) return null;
    p = DET_APELIDOS_LOCAL_[_detNorm_(p)] || p;
    if (p.split(/\s+/).length > 4) return null;
    saida.push({ tipo: tipo, nome: p });
  }
  // "CD e HUB Cabreúva": o CD sem nome herda o nome seguinte (o Armazém vertical não tem nome próprio)
  for (var j = saida.length - 2; j >= 0; j--) {
    if (!saida[j].nome && saida[j].tipo !== "Armazém vertical" && saida[j + 1].nome) saida[j].nome = saida[j + 1].nome;
  }
  return saida;
}

// Localidade → país, a partir dos registros com um país só ("Brasil - CD Matias Barbosa")
function _detMapaLocalPais_(registros) {
  var mapa = {};
  registros.forEach(function (r) {
    var a = _detParseAbrangencia_(r.abrangencia, null);
    if (a.paises.length === 1 && !a.latam) a.locais.forEach(function (l) { if (l.nome) mapa[_detChaveLocal_(l)] = a.paises[0]; });
  });
  return mapa;
}

function _detAssinaturaAbr_(a) {
  return a.paises.slice().sort().join("|") + "#" + a.locais.map(_detChaveLocal_).sort().join("|");
}
function _detChaveLocal_(l) { return _detNorm_(l.tipo + " " + l.nome); }

// ---------- Utilitários ----------

function _detListaServicos_(v) {
  return String(v || "").split(",").map(_detLimpo_).filter(function (s) {
    var n = _detNorm_(s);
    return n && n !== "N/A" && n !== "NA" && n !== "-";
  });
}
function _detNorm_(v) {
  return String(v == null ? "" : v).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}
function _detLimpo_(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); }
function _detSimNao_(v) {
  var n = _detNorm_(v);
  if (!n) return DET_NAO_INFORMADO_;
  return n.charAt(0) === "S" ? "Sim" : (n.charAt(0) === "N" ? "Não" : DET_NAO_INFORMADO_);
}
function _detUnicos_(lista) { var v = {}; return lista.filter(function (x) { if (v[x]) return false; v[x] = 1; return true; }); }
function _detTextoCurto_(v) { var t = _detLimpo_(String(v || "").replace(/[✅❌]/g, " ")); return t.length > 120 ? t.substring(0, 117) + "..." : t; }

// Conferência no editor: rode e veja o log (mês em DET_MES_TESTE_)
var DET_MES_TESTE_ = "2026-10";
function testarDetalhamento() {
  definirMesPainel_(DET_MES_TESTE_);
  CacheService.getScriptCache().remove(DET_CACHE_PREFIXO_ + DET_MES_TESTE_);
  var r = obterDetalhamentoIncidentes();
  var conta = function (lista, campo) {
    var m = {};
    lista.forEach(function (i) { [].concat(i[campo]).forEach(function (k) { m[k] = (m[k] || 0) + 1; }); });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).map(function (k) { return k + " " + m[k]; }).join(" · ");
  };
  ["ic", "sev3"].forEach(function (g) {
    var l = r.incidentes.filter(function (i) { return i.grupo === g; });
    Logger.log("== " + g + " (" + l.length + ") ==");
    Logger.log("Serviços: " + conta(l, "servicos"));
    Logger.log("Países: " + conta(l, "paises"));
    Logger.log("Sem registro: " + l.filter(function (i) { return i.fonte === "Daily"; }).map(function (i) { return i.inc; }).join(", "));
  });
  Logger.log("Conferência: " + JSON.stringify(r.conferencia));
  Logger.log("Histórico: " + JSON.stringify(r.historico) + " · avisos: " + JSON.stringify(r.avisosHistorico));
  Logger.log("Avisos: " + JSON.stringify(r.avisosRegistro));
}

// Diagnóstico do Histórico (só leitura): mostra no log cada passo da leitura do pacote de cada mês
function diagnosticarHistoricoDetalhamento() {
  Logger.log("ID_MATRIZ_DAILY: " + idMatriz_());
  var ss = abrirMatriz_();
  Logger.log("Matriz aberta: " + (ss ? ss.getName() : "não"));
  var pacs = ss ? _lerPacotesMatriz_(ss) : {};
  mesesDisponiveis().forEach(function (m) {
    var p = pacs[m], cache = lerCachePainelComprimido_(m);
    var b64 = p && p.b64, pac = b64 ? _descomprimirPacote_(b64) : null;
    Logger.log(m + ": cache " + (cache ? cache.length : 0) + " · matriz b64 " + (b64 ? b64.length : 0) + " · pacote " +
               (pac ? Object.keys(pac.dados || {}).join(",") : "ilegível/vazio"));
  });
}
