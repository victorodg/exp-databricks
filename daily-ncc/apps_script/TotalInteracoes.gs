// ===================================================================================
// CONFERÊNCIA DO TOTAL DE INTERAÇÕES — só leitura (não grava nada, não mexe no cache)
// Mostra no log quanto vem de cada base, o total (a mesma soma do banner de Resultados Gerais)
// e, à parte, as bases que ficam FORA da soma por repetirem chamados (só para referência).
// Uso: conferirTotalInteracoes()            → último mês fechado
//      conferirTotalInteracoes("2026-10")   → um mês específico · "todos" = todos os meses
// ===================================================================================
function conferirTotalInteracoes(mes) {
  mes = mes || mesPadrao_();
  var numero = function (v) {
    if (typeof v === "number") return v;
    var n = parseInt(String(v == null ? "" : v).replace(/[^\d-]/g, ""), 10);
    return isNaN(n) ? null : n;
  };
  var ler = function (nome, extrair) {
    try {
      var r = obterDadosPainel(nome, mes);
      if (!r || r.erro || r.sucesso === false) return { valor: null, erro: (r && (r.erro || r.mensagem)) || "sem dados" };
      var v = extrair(r);
      return v === null || v === undefined || isNaN(v) ? { valor: null, erro: "valor não encontrado" } : { valor: v };
    } catch (e) {
      return { valor: null, erro: e && e.message ? e.message : String(e) };
    }
  };

  var naSoma = [
    ["Incidentes Críticos (SEV 0 + 1)", "obterDadosGraficoDiario", function (r) {
      return (r.diario || []).slice(1).reduce(function (s, l) { return s + (Number(l[1]) || 0) + (Number(l[2]) || 0); }, 0); }],
    ["SEV 3", "obterDadosSEV3", function (r) { return Number(r.kpis && r.kpis.total) || 0; }],
    ["ECABs", "obterDadosEcab", function (r) { return typeof r.totalRegistros === "number" ? r.totalRegistros : (r.linhas || []).length; }],
    ["Priorizações", "obterDadosPriorizacoes", function (r) { return Number(r.total) || 0; }],
    ["Requisições", "obterDadosRequisicoes", function (r) { return numero(r.total); }],
    ["Changes", "obterDadosChange", function (r) { return numero(r.total); }],
    ["Gestão de Alertas", "obterDadosAlertas", function (r) { return numero(r.total); }],
    // 80x20 na soma a pedido (06/11/2026) — repete parte dos incidentes e requisições acima
    ["80x20 (N1 + N2, com massivas)", "obterDados8020", function (r) {
      var c = r.visoes && r.visoes.com; return c ? (Number(c.n1) || 0) + (Number(c.n2) || 0) : null; }]
  ];
  // Fora da soma a pedido (06/11/2026) — só para referência
  var foraDaSoma = [
    ["C-SAT (enquetes respondidas)", "obterDadosCsat", function (r) { return Number(r.respondidas) || 0; }],
    ["Resposta e Resoluções (P1–P5, resolução)", "obterDadosSlaResolucaoResposta", function (r) {
      return (r.resolucao || []).reduce(function (s, i) { return s + (Number(i.total) || 0); }, 0); }]
  ];

  var total = 0, faltou = [], linhas = [];
  naSoma.forEach(function (p) {
    var x = ler(p[1], p[2]);
    if (x.valor === null) { faltou.push(p[0]); linhas.push("  " + p[0] + ": ERRO — " + x.erro); return; }
    total += x.valor;
    linhas.push("  " + p[0] + ": " + x.valor);
  });
  var fora = foraDaSoma.map(function (p) {
    var x = ler(p[1], p[2]);
    return "  " + p[0] + ": " + (x.valor === null ? "ERRO — " + x.erro : x.valor);
  });

  Logger.log("TOTAL DE INTERAÇÕES — " + rotuloMes_(mesValido_(mes)) + "\n" + linhas.join("\n") +
             "\n  ----------------------------------\n  TOTAL: " + total +
             (faltou.length ? "  (INCOMPLETO — faltou: " + faltou.join(", ") + ")" : ""));
  if (fora.length) Logger.log("Fora da soma — só para referência:\n" + fora.join("\n"));
}
