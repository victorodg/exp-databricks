// =====================================================================================
// ANÁLISE DE ICs (página Incidentes › Análise de ICs) — antes um app separado ("Painel de ICs"); desde 21/12/2026 faz parte
// do Daily NCC. Jan–out/2026: Registro de Incidentes legado. Nov em diante: Daily do mês › IC + SEV 3 + Incidentes_Atual_V2.
// Classifica cada IC (regras abaixo) e monta a página (PainelIcs.html). Cache de CONFIG_ICS.CACHE_MIN min.
// Mês novo: nada a fazer — as Dailys vêm do mesmo cadastro de fontes do painel (FONTES_POR_MES / CFG_FONTES).
// Para recalcular na hora: rode atualizarAnaliseIcs() no editor.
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
  DAILY_DESDE: "2026-11",
  ABA_DAILY: "IC + SEV 3",
  ID_BASE: "1RG03SzEB58sBnuW-ZX_nxcUyAUoQc14oidNXHJ0B-Vs",   // Incidentes_Atual_V2 (textos: Impacto, Ofensor, Solução)
  ABA: "RegistroINC",
  CACHE_MIN: 60,
  FUSO: "America/Sao_Paulo",
  TITULO: "Painel de Incidentes Críticos (ICs)"
};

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
// Dailys de nov/2026 em diante: as mesmas do cadastro de fontes do Daily NCC (URL_PLANILHA_DAILY de cada mês);
// se o cadastro não abrir, vale a lista fixa de CONFIG_ICS.DAILY_POR_MES.
function dailyPorMesIcs_() {
  var mapa = {};
  try {
    var fontes = fontesPorMes_();
    Object.keys(fontes).forEach(function (mes) {
      if (mes < CONFIG_ICS.DAILY_DESDE) return;
      var m = String((fontes[mes] || {}).URL_PLANILHA_DAILY || "").match(/\/d\/([\w-]+)/);
      if (m) mapa[mes] = m[1];
    });
  } catch (e) { console.warn("Análise de ICs: cadastro de fontes indisponível (" + e.message + ")"); }
  return Object.keys(mapa).length ? mapa : CONFIG_ICS.DAILY_POR_MES;
}
function lerDailyIcs_() {
  var porInc = {}, ordem = [], dailys = dailyPorMesIcs_();
  Object.keys(dailys).sort().forEach(function (mes) {
    var aba = SpreadsheetApp.openById(dailys[mes]).getSheetByName(CONFIG_ICS.ABA_DAILY);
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

// Rode pelo editor para recalcular na hora (ex.: depois de corrigir um registro na planilha).
function atualizarAnaliseIcs() {
  var p = obterPacoteIcs_(true);
  Logger.log("Análise de ICs atualizada: " + JSON.parse(p.meta).total + " ICs");
}

// Chamado pela página Incidentes › Análise de ICs (JS.html): devolve o HTML pronto, para entrar por srcdoc.
function obterHtmlAnaliseIcs() {
  var pacote = obterPacoteIcs_(false);
  var t = HtmlService.createTemplateFromFile("PainelIcs");
  t.dados = pacote.dados;
  t.meta = pacote.meta;
  return t.evaluate().getContent();
}


// ===== Regras de classificação (cópia do classificar.py; mudar nos dois) =====
// =====================================================================================
// Classificação dos Incidentes Críticos (RegistroINC) — mesmas regras de painel-ics/classificar.py
// Entrada: linhas com as colunas de COLUNAS_ICS. Saída: um objeto por IC com as 7 dimensões do painel.
// =====================================================================================
var COLUNAS_ICS = ["Severidade", "Chamado", "Título do Incidente", "Abrangência", "Origem", "Impacto",
  "Definição do INC", "Hora de Encerramento", "Ofensor", "Solução Aplicada"];
var MESES_ICS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro",
  "Outubro", "Novembro", "Dezembro"];

// ------------------------------------------------------------------------------- texto
function normIc_(t) {
  return String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
}
// Correspondência por início de palavra (evita "ups" dentro de "grupos"); "\\b" no fim exige a palavra inteira.
function temIc_(texto) {
  for (var i = 1; i < arguments.length; i++) {
    if (new RegExp("(?<![a-z0-9])" + arguments[i]).test(texto)) return true;
  }
  return false;
}
function espacosIc_(t) { return String(t || "").replace(/\s+/g, " ").trim(); }

// ------------------------------------------------------------------------------- datas (em UTC, sem fuso)
function dataIc_(txt) {
  var t = String(txt || "").replace(/\[.*?\]/g, "").trim(), m;
  if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)))
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)))
    return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  return null;
}
function comAnoIc_(d, ano) { var n = new Date(d.getTime()); n.setUTCFullYear(ano); return n; }
// Ano digitado errado numa das pontas (06/12/2023 → 2026; 09/12/2029 → 2026), quando a outra ponta deixa claro.
function corrigirAnoIc_(ini, fim) {
  if (!ini || !fim || ini.getUTCFullYear() === fim.getUTCFullYear()) return { ini: ini, fim: fim, corrigido: false };
  var lim = 60 * 86400000, anoRef = 2026;
  var novoIni = comAnoIc_(ini, fim.getUTCFullYear()), d1 = fim - novoIni;
  if (d1 >= 0 && d1 <= lim && Math.abs(fim.getUTCFullYear() - anoRef) <= Math.abs(ini.getUTCFullYear() - anoRef))
    return { ini: novoIni, fim: fim, corrigido: true };
  var novoFim = comAnoIc_(fim, ini.getUTCFullYear()), d2 = novoFim - ini;
  if (d2 >= 0 && d2 <= lim) return { ini: ini, fim: novoFim, corrigido: true };
  return { ini: ini, fim: fim, corrigido: false };
}
function doisIc_(n) { return (n < 10 ? "0" : "") + n; }
function isoDataIc_(d) { return d.getUTCFullYear() + "-" + doisIc_(d.getUTCMonth() + 1) + "-" + doisIc_(d.getUTCDate()); }
function isoDataHoraIc_(d) { return isoDataIc_(d) + " " + doisIc_(d.getUTCHours()) + ":" + doisIc_(d.getUTCMinutes()); }
// Semana ISO: "SNN (DD/MM)" com a segunda-feira da semana de abertura.
function semanaIc_(d) {
  var dia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  var dow = (dia.getUTCDay() + 6) % 7;                       // segunda = 0
  var seg = new Date(dia.getTime() - dow * 86400000);
  var qui = new Date(seg.getTime() + 3 * 86400000);
  var jan1 = new Date(Date.UTC(qui.getUTCFullYear(), 0, 1));
  var num = 1 + Math.floor((qui - jan1) / 86400000 / 7);
  return { rotulo: "S" + doisIc_(num) + " (" + doisIc_(seg.getUTCDate()) + "/" + doisIc_(seg.getUTCMonth() + 1) + ")", ord: isoDataIc_(seg) };
}

// ------------------------------------------------------------------------------- dimensões
function naturezaIc_(origem) { return /^(sim|si)\b/.test(normIc_(origem)) ? "Tecnologia" : "Não Tecnologia"; }

function origemCurtaIc_(origem) {
  var o = String(origem || "").trim().replace(/^\s*(n[aã]o|no)\s*[-–—]\s*/i, "").trim();
  if (/^(sim|s[ií])$/i.test(o)) return "Tecnologia";
  return o ? o.charAt(0).toUpperCase() + o.slice(1) : "Indefinido";
}

function subcategoriaIc_(nat, origem, t) {
  var o = normIc_(origem);
  if (nat === "Tecnologia") {
    if (temIc_(t, "rede", "placa de rede", "enlace", "link de", "cirion", "dns", "fqdn", "dominio", "firewall",
      "certificado", "pods", "hpa", "scaling", "sobrecarga", "memoria", "estouro de memoria",
      "microsoft", "servidor", "saga", "wavelink", "wave link", "jd edwards", "drc", "sefaz",
      "citrix", "oam", "datacenter", "permiso de dominio", "desviacion horaria")) return "Erro de Infraestrutura";
    return "Erro Sistêmico";
  }
  if (temIc_(o, "falha operacional", "erro operacional", "falla operacional", "falla operativa", "falha operativa", "schaefer", "knapp", "engenharia", "manutencion",
    "falha eletrica", "facilities", "payments", "paysafe", "invent", "operaciones")) return "Falha Operacional";
  return "Falha Processual";
}

function operacaoIc_(abr, titulo, impacto) {
  var a = normIc_(abr), tipos = {};
  if (/(^|[\s,-])(cd|pea|pa light|armazem)\b/.test(a)) tipos.CD = 1;
  if (/\bhub\b/.test(a)) tipos.HUB = 1;
  if (a.indexOf("fabrica") >= 0) tipos["Fábrica"] = 1;
  if (!Object.keys(tipos).length) {                          // abrangência só com país: olha o início do impacto
    var i = normIc_(impacto), ini = i.slice(0, 60);
    if (/\bcds?\b|\bpeas?\b/.test(ini)) tipos.CD = 1;
    if (/\bhubs?\b/.test(ini)) tipos.HUB = 1;
    if (/\bfabrica/.test(ini)) tipos["Fábrica"] = 1;
    if (i.indexOf("operacoes logistica") >= 0) { tipos.CD = 1; tipos.HUB = 1; }
  }
  var k = Object.keys(tipos);
  if (k.length > 1) return "Múltiplas (Fábrica/Hub/CD)";
  if (k[0] === "CD") return "Centros de Distribuição (CDs)";
  if (k[0] === "HUB") return "Operações de Hub";
  if (k[0] === "Fábrica") return "Operações de Fábrica";
  if (temIc_(normIc_(titulo), "captac", "vitrine", "revista digital", "mi negocio", "stock de productos", "pedidos vd", "pedidos vol",
    "registro de productos", "integracao de pedidos", "integracion de pedidos", "estoque")) return "Captação";
  return "Corporativo / Outros";
}

function macroprocessoIc_(op) {
  if (op === "Captação") return "Comercial / Captação";
  if (op === "Corporativo / Outros") return "Corporativo / Outros";
  return "Operações Logísticas";
}

function tratativaIc_(sol) {
  var s = normIc_(sol);
  if (!s) return SEM_REGISTRO_ICS;
  if (temIc_(s, "troca d", "substituicao", "nova versao", "expandindo", "expansao", "tvarv", "metricas de scaling",
    "webconfig", "reducao del limite", "ajuste en el registro", "ajuste do registro",
    "inclusion de alcance", "registro de ciclos", "ajuste en la configuracion")) return "Causa Raiz Tratada";
  if (temIc_(s, "rollback", "reinici", "reinicio", "reinicializ", "sem intervenc", "sin intervenc", "via rca",
    "paliativ", "estorno", "extorno", "isolamento", "desligamento", "reautentica", "reativacao",
    "desactivacion", "reenvio", "subida manual", "cancelacion", "restabelec", "restablec",
    "remocao das promocoes", "reprocess", "ejecucion manual", "recebimento manual", "inclusao manual",
    "limpeza da fila", "limpeza manual", "limpeza sistemica", "limpeza e liberacao", "limpieza y liberacion",
    "liberacao dos recursos", "desbloqueio", "reparacao dos recursos", "reduziu", "estimulo manual",
    "conclusao do ciclo de reprocessamento", "normalizacao", "energia restabelecida", "limpeza", "limpieza",
    "remocao", "desvincula", "exclusao do material", "exclusao dos materiais", "download do programa",
    "ajuste manual", "cancelamento")) return "Apenas Sintoma";
  return "Causa Raiz Tratada";
}

function sintomaIc_(titulo, impacto, op) {
  var imp = normIc_(impacto), i = imp + " " + normIc_(titulo);
  // logística: vale o primeiro verbo citado no impacto (separar / receber / faturar-expedir)
  if (op !== "Captação" && op !== "Corporativo / Outros") {
    var grupos = [
      ["Parada/Lentidão na Separação (Picking)", ["separa", "picking", "abastecimento das linhas"]],
      ["Falha no Recebimento de Cargas", ["receb", "recib", "recibir", "receber"]],
      ["Falha no Faturamento / Expedição", ["fatura", "factura", "exped", "bipagem", "minuta"]]
    ], melhor = null, pos = Infinity;
    grupos.forEach(function (g) {
      g[1].forEach(function (p) { var k = imp.search(new RegExp(p)); if (k >= 0 && k < pos) { pos = k; melhor = g[0]; } });
    });
    if (melhor) return melhor;
  }
  var regras = [
    ["Divergência de Estoque Logístico (SAP × WMS)", ["divergencia de status"]],
    ["Falha na Produção / Movimentação de Fábrica", ["pesagem", "materia-prima", "movimentacao de materia"]],
    ["Erro em Vitrine, Estoque e Catálogo", ["vitrine", "estoque", "stock", "inventario", "valor en cero"]],
    ["Erro na Captação de Pedidos (VD/VOL)", ["captar", "captac", "carrito", "carrinho", "cashback"]],
    ["Falha em Pagamentos e Cobranças", ["pix", "pagar", "pagamento", "pago", "cobranc", "cobnet"]],
    ["Erro na Captação de Pedidos (VD/VOL)", ["finalizar pedidos"]],
    ["Erro na Integração de Pedidos", ["integracao", "integracion", "replicacion"]],
    ["Falha em Cadastro / Registro de CBs (GPP)", ["cadastro", "token de registro", "registro unico"]],
    ["Falha em Relatórios e Indicadores", ["relatorio", "indicador"]],
    ["Falha em Atendimento, Dynamics e Acessos", ["atendimento", "atencion", "dynamics", "autentic",
      "acessar", "acceder", "dominio", "zscaler", "pdv"]]
  ];
  for (var r = 0; r < regras.length; r++) if (temIc_.apply(null, [i].concat(regras[r][1]))) return regras[r][0];
  return "Outros Sintomas";
}

function causaRaizIc_(nat, origem, ofensor, sol) {
  var o = normIc_(origem), of = normIc_(ofensor), t = of + " " + normIc_(sol), naoTec = nat === "Não Tecnologia";
  var regras = [
    ["Travamento de Placa de Rede (Servidor Wamas)", function () { return temIc_(of, "placa de rede"); }],
    ["Falha de Comunicação na Rede Profibus", function () { return temIc_(of, "profibus"); }],
    ["Falha Elétrica / Energia / UPS / Gerador", function () {
      return temIc_(t, "energia", "eletric", "electric", "gerador", "nobreak", "ups\\b", "inundacion"); }],
    ["Falha na Interface S/4 ↔ OSGT", function () { return temIc_(t, "osgt"); }],
    ["Comunicação com SEFAZ / SAP DRC", function () { return temIc_(t, "sefaz"); }],
    ["Mudança / Deploy / Release com Efeito Colateral (CHG)", function () {
      return temIc_(of, "chg", "deploy", "release", "upgrade", "add-on", "subida de parametro", "alteracao de parametrizacao"); }],
    ["Capacidade / Estouro de Limite, Memória ou Banco", function () {
      return temIc_(of, "estouro", "alto consumo", "sobrecarga", "sobrecarregou", "memoria", "10 milhoes", "limite"); }],
    ["Configuração Comercial / Promoções / Alcance (PLCOM)", function () {
      return temIc_(o, "plcom", "registro", "implementacion") ||
        (naoTec && temIc_(t, "promoc", "alcance", "pedido minimo", "kit de navidad", "subciclo", "showroom", "ciclo")); }],
    ["Falha de Automação / Picking (Schaefer, Knapp, Invent)", function () {
      return temIc_(o, "schaefer", "knapp", "invent") ||
        temIc_(of, "schaefer", "picking", "wcs\\b", "transportador\\b", "clp\\b", "pcx\\b", "knapp", "ddc\\b"); }],
    ["Falta ou Erro de Cadastro / Expansão (SKU, Lote, Material)", function () {
      return temIc_(o, "cadastro", "qualidade") || (naoTec && temIc_(of, "cadastr", "expansao do lote", "lote cadastrado")); }],
    ["Acesso, Autenticação ou Credenciais (Zscaler / Azure / Chaves)", function () {
      return temIc_(t, "zscaler", "azure", "access key", "secret key", "token", "credenc", "permiso",
        "autenticacao entre", "autenticacion"); }],
    ["Falha de Rede / Link / DNS / Firewall", function () {
      return temIc_(t, "enlace", "cirion", "fqdn", "dns", "firewall", "certificado", "rede da csu", "desviacion horaria"); }],
    ["Indisponibilidade de Fornecedor / Sistema Externo", function () {
      return temIc_(t, "microsoft", "paysafe", "proveedor", "sistema externo", "indisponibilidade do sistema"); }],
    ["Falha de Servidor / Serviço de Infraestrutura", function () {
      return temIc_(t, "servidor", "saga", "wave link", "wavelink", "citrix", "oam", "manhattan", "motor"); }],
    ["Erro Operacional / Fiscal / Regra em Carga ou Ordem", function () { return naoTec; }]
  ];
  for (var r = 0; r < regras.length; r++) if (regras[r][1]()) return regras[r][0];
  return "Falha em Integração / Fila / Inconsistência de Dados";
}

function tecnologiaIc_(r) {
  var t = normIc_([r["Ofensor"], r["Solução Aplicada"], r["Título do Incidente"], r["Impacto"]].join(" "));
  var o = normIc_(r["Origem"]), tit = normIc_(r["Título do Incidente"]);
  var regras = [
    ["WAMAS / SSI Schaefer (Automação CD)", function () {
      return temIc_(o, "schaefer") || temIc_(t, "wamas", "ssi\\b", "pcx\\b", "schaefer", "transportador jpt", "clp\\b", "wcs\\b"); }],
    ["Knapp / DDC (Automação CD)", function () { return temIc_(o, "knapp") || temIc_(t, "knapp", "ddc\\b"); }],
    ["Invent / MFC (Automação CD)", function () { return temIc_(o, "invent") || /\binvent\b/.test(t); }],
    ["Rede Industrial Profibus (Automação CD)", function () { return temIc_(t, "profibus"); }],
    ["Infraestrutura Elétrica / Facilities (CD/Hub)", function () {
      return temIc_(t, "energia", "eletric", "electric", "gerador", "nobreak", "ups\\b", "inundacion"); }],
    ["Manhattan (WMS / MAWM)", function () { return temIc_(t, "manhattan", "mawm"); }],
    ["SAP S/4 ↔ OSGT (Exportação)", function () { return temIc_(t, "osgt"); }],
    ["SAP DRC / SEFAZ", function () { return temIc_(t, "sefaz", "drc"); }],
    ["Infraestrutura de Rede / DNS / Cloud", function () {
      return temIc_(t, "enlace", "cirion", "fqdn", "dns", "firewall", "certificado", "rede da csu", "dominio", "datacenter"); }],
    ["Zscaler / Azure AD", function () { return temIc_(t, "zscaler", "azure"); }],
    ["Microsoft Dynamics (Atendimento)", function () { return temIc_(t, "dynamics", "microsoft", "herramientas de atencion"); }],
    ["GPP / BRM", function () { return temIc_(t, "gpp", "brm"); }],
    ["EmanaPay / Revista Digital", function () { return temIc_(t, "emanapay", "revista digital", "ledger"); }],
    ["Vitrine / Promotion-Core", function () { return temIc_(t, "vitrine", "promotion-core"); }],
    ["GSP / Mi Negocio (Captação LATAM)", function () { return temIc_(t, "gsp", "mi negocio"); }],
    ["OTM", function () { return temIc_(t, "otm\\b"); }],
    ["JD Edwards", function () { return temIc_(t, "jd edwards"); }],
    ["Evolutio", function () { return temIc_(t, "evolutio"); }],
    ["Gera", function () { return temIc_(t, "gera\\b"); }],
    ["GPC / Plugin", function () { return temIc_(t, "gpc\\b"); }],
    ["Wavelink", function () { return temIc_(t, "wavelink", "wave link"); }],
    ["Servidor Saga", function () { return temIc_(t, "saga\\b"); }],
    ["Citrix", function () { return temIc_(t, "citrix"); }],
    ["COBNET", function () { return temIc_(t, "cobnet\\b"); }],
    ["Akamai / Link de Pagamento", function () { return temIc_(t, "akamai"); }],
    ["PaySafe", function () { return temIc_(t, "paysafe"); }],
    ["Cegid (PDV Varejo)", function () { return temIc_(t, "cegid", "pdv\\b"); }],
    ["OAM (Autenticação)", function () { return temIc_(t, "oam\\b"); }],
    ["Servidor EEM", function () { return temIc_(t, "eem\\b"); }],
    ["Relatórios / Indicadores FV", function () { return temIc_(t, "relatorio", "indicador"); }],
    ["Integração Salesforce ↔ SAP (Pedidos)", function () { return temIc_(t, "salesforce"); }],
    ["Plataforma de Captação (App / Web VD-VOL)", function () {
      return temIc_(tit, "captac", "estoque", "stock", "registro de productos", "integracion de pedidos", "pedidos vd", "pedidos vol") ||
        temIc_(t, "pods", "hpa", "cashback"); }]
  ];
  for (var i = 0; i < regras.length; i++) if (regras[i][1]()) return regras[i][0];
  return "SAP / ERP & WMS (Logística / Cadastros)";
}

// ------------------------------------------------------------------------------- pipeline
var SEM_REGISTRO_ICS = "Sem registro";
var CAUSAS_GENERICAS_ICS = ["Erro Operacional / Fiscal / Regra em Carga ou Ordem", "Falha em Integração / Fila / Inconsistência de Dados"];

function enriquecerIcs_(linhas) {
  var saida = linhas.map(function (r) {
    var c = corrigirAnoIc_(dataIc_(r["Definição do INC"]), dataIc_(r["Hora de Encerramento"]));
    var ini = c.ini, fim = c.fim, dur = null;
    if (ini && fim) { var h = (fim - ini) / 3600000; dur = h >= 0 ? Math.round(h * 100) / 100 : null; }
    var sem = ini ? semanaIc_(ini) : { rotulo: "Sem data", ord: "9999" };
    var nat = naturezaIc_(r["Origem"]);
    var texto = normIc_([r["Ofensor"], r["Solução Aplicada"], r["Título do Incidente"]].join(" "));
    var op = operacaoIc_(r["Abrangência"], r["Título do Incidente"], r["Impacto"]);
    // IC da Daily sem linha na RegistroINC: sem ofensor/solução, a causa e a tecnologia só saem de regra
    // apoiada na origem ou no título; o que seria palpite genérico fica "Sem registro".
    var temReg = r._registro !== false;
    var causa = causaRaizIc_(nat, r["Origem"], r["Ofensor"], r["Solução Aplicada"]);
    var tec = tecnologiaIc_(r);
    if (!temReg && CAUSAS_GENERICAS_ICS.indexOf(causa) >= 0) causa = SEM_REGISTRO_ICS;
    if (!temReg && tec === "SAP / ERP & WMS (Logística / Cadastros)") tec = SEM_REGISTRO_ICS;
    return {
      inc: r["Chamado"],
      sev: espacosIc_(r["Severidade"]).toUpperCase(),
      titulo: String(r["Título do Incidente"] || "").trim(),
      local: espacosIc_(r["Abrangência"]),
      origem: espacosIc_(r["Origem"]),
      origemCurta: origemCurtaIc_(r["Origem"]),
      impacto: String(r["Impacto"] || "").replace(/[✅\s]+/g, " ").trim(),
      abertura: ini ? isoDataHoraIc_(ini) : "",
      encerramento: fim ? isoDataHoraIc_(fim) : "",
      anoCorrigido: c.corrigido,
      dur: dur,
      mes: ini ? MESES_ICS[ini.getUTCMonth()] + "/" + ini.getUTCFullYear() : "",
      semana: sem.rotulo,
      semanaOrd: sem.ord,
      ofensor: espacosIc_(r["Ofensor"]),
      solucao: espacosIc_(r["Solução Aplicada"]),
      nat: nat,
      sub: subcategoriaIc_(nat, r["Origem"], texto),
      op: op,
      macro: macroprocessoIc_(op),
      trat: tratativaIc_(r["Solução Aplicada"]),
      sint: sintomaIc_(r["Título do Incidente"], r["Impacto"], op),
      causa: causa,
      tec: tec,
      registro: temReg
    };
  });
  // mesma origem com maiúsculas diferentes ("Falha operacional" / "Falha Operacional"): fica a grafia mais usada
  var formas = {};
  saida.forEach(function (x) { var k = x.origemCurta.toLowerCase(); (formas[k] = formas[k] || []).push(x.origemCurta); });
  saida.forEach(function (x) {
    var f = formas[x.origemCurta.toLowerCase()], unicas = f.filter(function (v, i) { return f.indexOf(v) === i; }).sort();
    var cont = function (v) { return f.filter(function (y) { return y === v; }).length; }, melhor = unicas[0];
    unicas.forEach(function (v) { if (cont(v) > cont(melhor)) melhor = v; });
    x.origemCurta = melhor;
  });
  saida.sort(function (a, b) { return a.abertura < b.abertura ? -1 : a.abertura > b.abertura ? 1 : 0; });
  return saida;
}
