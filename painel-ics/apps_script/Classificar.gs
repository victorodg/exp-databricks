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
