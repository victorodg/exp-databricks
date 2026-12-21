// ===================================================================================
// FILTRO DE MÊS DO PAINEL
// O front chama obterDadosPainel(nomeDaFuncao, mes) — mes = "yyyy-MM" (um dos FONTES_POR_MES), "todos" ou
// vários meses separados por vírgula ("2026-10,2026-11", seleção múltipla do filtro — 25/11/2026).
//   Um mês  → define o mês (Config.js → definirMesPainel_) e roda a função de sempre, que lê as fontes dele.
//   "todos" ou vários meses → roda a função em cada mês escolhido e soma os resultados (mesclar*_ abaixo).
//             Mês sem fonte configurada (ou com erro) fica de fora da soma e entra em "avisosConsolidacao".
//             Dois meses apontando para a MESMA planilha não são somados duas vezes (assinatura da fonte).
// Medianas (Análise de Tempo) não se somam: em "todos" vira a média das medianas ponderada pelo nº de
// incidentes de cada mês (J3:J5) — é uma aproximação, marcada com "consolidado: true".
// ===================================================================================

// Função do painel → como somar os meses + chaves de fonte (para não somar a mesma planilha duas vezes)
var PAINEL_MESES_ = {
  obterDadosGraficoDiario:        { mesclar: "mesclarGraficoDiario_",   fontes: ["URL_PLANILHA_DAILY"] }, // Daily › IC + SEV 3 (não soma a mesma Daily duas vezes)
  obterDadosSEV3:                 { mesclar: "mesclarSev3_",            fontes: ["URL_PLANILHA_DAILY"] },
  obterDadosAlertas:              { mesclar: "mesclarAlertas_",         fontes: ["URL_PLANILHA_DAILY", "ID_PLANILHA_GESTAO_ALERTAS"] },
  obterDadosEcab:                 { mesclar: "mesclarEcab_",            fontes: ["URL_PLANILHA_DAILY"] },
  obterDadosRequisicoes:          { mesclar: "mesclarRequisicoes_",     fontes: ["ID_PLANILHA_REQUISICOES"] },
  obterDadosBaseRequisicoes:      { mesclar: "mesclarBaseRequisicoes_", fontes: ["ID_PLANILHA_REQUISICOES"] },
  obterDadosChange:               { mesclar: "mesclarChange_",          fontes: ["ID_PLANILHA_CHANGES"] },
  obterDadosSlaResolucaoResposta: { mesclar: "mesclarSlaPrioridade_",   fontes: ["URL_PLANILHA_DAILY"] },
  obterDadosAnaliseTempo:         { mesclar: "mesclarAnaliseTempo_",    fontes: ["ID_PLANILHA_ANALISE_TEMPO", "ABA_ANALISE_TEMPO"] },
  obterDados8020:                 { mesclar: "mesclar8020_",            fontes: ["ID_PLANILHA_8020"] },
  obterDadosPriorizacoes:         { mesclar: "mesclarPriorizacoes_",    fontes: null }, // planilha única filtrada pela data: nunca repete
  obterDadosCsat:                 { mesclar: "mesclarCsat_",            fontes: null }, // idem (bases do C-SAT, filtradas pela data de envio)
  // Detalhamento "Onde e o que foi afetado" (Detalhamento.gs). Fica aqui e não só no Detalhamento.gs: lá o registro
  // dependia da ordem dos arquivos, e o clasp push (ordem alfabética) pôs o Detalhamento antes do Meses (16/12/2026).
  obterDetalhamentoIncidentes:    { mesclar: "mesclarDetalhamento_",    fontes: ["URL_PLANILHA_DAILY"] }
};

// ANÁLISE DE ICs (página Incidentes): obterHtmlAnaliseIcs() está em AnaliseIcs.gs (faz parte do Daily NCC desde 21/12/2026).

// Chamado pelo front (JS.html → chamarBackend)
function obterDadosPainel(nome, mes) {
  if (!PAINEL_MESES_.hasOwnProperty(nome)) throw new Error("Função do painel desconhecida: " + nome);
  mes = mesValido_(mes);
  if (!ehConsolidado_(mes)) { definirMesPainel_(mes); return globalThis[nome](); }
  return calcularTodosOsMeses_(nome, function (m) { definirMesPainel_(m); return globalThis[nome](); }, mes);
}

// Reserva do front: se as opções do filtro não vierem embutidas no HTML, ele pede aqui
function obterOpcoesFiltro() {
  return { mesInicial: mesPadrao_(), opcoes: opcoesFiltroMes_() };
}

// Retorno com falha (o formato de "sem dados" que cada função usa)
function _falhou_(r) { return !r || !!r.erro || r.sucesso === false; }

function _assinaturaFonte_(nome, mes) {
  var chaves = PAINEL_MESES_[nome] && PAINEL_MESES_[nome].fontes;
  if (!chaves) return "";
  definirMesPainel_(mes);
  var cfg = obterConfig(), valores = chaves.map(function (k) { return cfg[k] || ""; });
  return valores.some(function (v) { return !v; }) ? "" : nome + "|" + valores.join("|");
}

// porMes(mes) devolve o resultado da função naquele mês (ao vivo ou já calculado pelo gatilho do cache).
// chave = "todos" (padrão) ou a lista de meses do filtro ("2026-10,2026-11").
function calcularTodosOsMeses_(nome, porMes, chave) {
  chave = chave || "todos";
  var resultados = [], meses = [], avisos = [], vistos = {}, ultimaFalha = null;
  mesesDaChave_(chave).forEach(function (m) {
    var assinatura = _assinaturaFonte_(nome, m), rotulo = rotuloMes_(m);
    if (assinatura && vistos[assinatura]) { avisos.push(rotulo + ": mesma planilha de " + vistos[assinatura] + " (não somada de novo)"); return; }
    var r;
    try { r = porMes(m); } catch (e) { avisos.push(rotulo + ": " + (e && e.message ? e.message : e)); return; }
    if (_falhou_(r)) { ultimaFalha = r; avisos.push(rotulo + ": " + ((r && (r.erro || r.mensagem)) || "sem dados")); return; }
    if (assinatura) vistos[assinatura] = rotulo;
    resultados.push(r); meses.push(m);
  });
  definirMesPainel_(chave);
  if (!resultados.length) {
    var msg = "Nenhum mês com dados para consolidar. " + avisos.join(" · ");
    if (ultimaFalha) { ultimaFalha.mensagem = msg; if (ultimaFalha.erro) ultimaFalha.erro = msg; return ultimaFalha; }
    throw new Error(msg);
  }
  var saida = resultados.length === 1 ? resultados[0] : globalThis[PAINEL_MESES_[nome].mesclar](resultados, meses);
  saida.mesesConsolidados = meses.map(rotuloMes_);
  saida.avisosConsolidacao = avisos;
  if (saida.periodo !== undefined) saida.periodo = rotuloMes_(chave);
  return saida;
}

// ---------- utilitários de soma ----------
function _soma_(lista, fn) { return lista.reduce(function (s, x) { return s + (Number(fn(x)) || 0); }, 0); }
function _unicosTexto_(lista) { var v = {}; return lista.filter(function (x) { x = String(x || ""); if (!x || v[x]) return false; v[x] = true; return true; }); }

// Tabelas [["Título","Qtd"], [nome, n], ...]: soma pelo nome (ordem de chegada); ordenar = maior primeiro
function _somarTabela_(tabelas, ordenar) {
  var cab = null, ordem = [], soma = {};
  tabelas.forEach(function (t) {
    if (!t || !t.length) return;
    if (!cab) cab = t[0];
    t.slice(1).forEach(function (l) {
      var k = String(l[0]);
      if (!(k in soma)) { soma[k] = 0; ordem.push(k); }
      soma[k] += Number(l[1]) || 0;
    });
  });
  if (ordenar) ordem.sort(function (a, b) { return soma[b] - soma[a]; });
  return [cab || ["Nome", "Quantidade"]].concat(ordem.map(function (k) { return [k, soma[k]]; }));
}
// Séries por dia [["Data", ...], [dd/MM, ...]]: junta na ordem dos meses
function _juntarSerie_(series) {
  var cab = null, linhas = [];
  series.forEach(function (s) { if (!s || !s.length) return; if (!cab) cab = s[0]; linhas = linhas.concat(s.slice(1)); });
  return cab ? [cab].concat(linhas) : [];
}
// Listas [{nome, valor}]: soma pelo nome, maior primeiro
function _somarItens_(listas, campos) {
  campos = campos || ["valor"];
  var ordem = [], mapa = {};
  listas.forEach(function (lista) {
    (lista || []).forEach(function (i) {
      if (!mapa[i.nome]) { mapa[i.nome] = { nome: i.nome }; campos.forEach(function (c) { mapa[i.nome][c] = 0; }); ordem.push(i.nome); }
      campos.forEach(function (c) { mapa[i.nome][c] += Number(i[c]) || 0; });
    });
  });
  return ordem.map(function (n) { return mapa[n]; });
}
function _media_(arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : 0; }

// ---------- uma função de soma por quadro ----------
function mesclarGraficoDiario_(rs) {
  var lista = [].concat.apply([], rs.map(function (r) { return r.listaBruta || []; }));
  var mttrDe = function (filtro) { return _media_(lista.filter(function (i) { return i.mttrMinutos !== null && i.mttrMinutos !== undefined && filtro(i); }).map(function (i) { return i.mttrMinutos / 60; })).toFixed(2); };
  var ordemFaixas = (rs[0].duracao || []).slice(1).map(function (l) { return l[0]; });
  var duracao = _somarTabela_(rs.map(function (r) { return r.duracao; }), false);
  duracao = [duracao[0]].concat(ordemFaixas.map(function (f) { var l = duracao.filter(function (x) { return x[0] === f; })[0]; return [f, l ? l[1] : 0]; }));
  var desc = { semData: 0, foraPeriodo: 0, outraSeveridade: 0 };
  rs.forEach(function (r) { var d = r.diagnostico && r.diagnostico.descarte; if (d) Object.keys(desc).forEach(function (k) { desc[k] += d[k] || 0; }); });
  return {
    diario: _juntarSerie_(rs.map(function (r) { return r.diario; })),
    // Totais dos cards: os do Book (r.totais) quando o mês está no Book; senão a soma da série diária do mês
    totais: (function () {
      var t = { sev0: 0, sev1: 0, total: 0 };
      rs.forEach(function (r) {
        var x = r.totais;
        if (!x) { x = { sev0: 0, sev1: 0 }; (r.diario || []).slice(1).forEach(function (l) { x.sev0 += Number(l[1]) || 0; x.sev1 += Number(l[2]) || 0; }); x.total = x.sev0 + x.sev1; }
        t.sev0 += Number(x.sev0) || 0; t.total += Number(x.total) || 0;
      });
      t.sev1 = t.total - t.sev0;
      return t;
    })(),
    origem: _somarTabela_(rs.map(function (r) { return r.origem; }), true),
    sla: {
      totalSla: _soma_(rs, function (r) { return r.sla.totalSla; }), dentroSla: _soma_(rs, function (r) { return r.sla.dentroSla; }),
      sev0: { dentro: _soma_(rs, function (r) { return r.sla.sev0.dentro; }), fora: _soma_(rs, function (r) { return r.sla.sev0.fora; }) },
      sev1: { dentro: _soma_(rs, function (r) { return r.sla.sev1.dentro; }), fora: _soma_(rs, function (r) { return r.sla.sev1.fora; }) }
    },
    slaSev3: {
      totalSla: _soma_(rs, function (r) { return r.slaSev3.totalSla; }), dentroSla: _soma_(rs, function (r) { return r.slaSev3.dentroSla; }),
      lista: [].concat.apply([], rs.map(function (r) { return r.slaSev3.lista || []; }))
    },
    duracao: duracao,
    extras: { retroativoJ: _soma_(rs, function (r) { return r.extras.retroativoJ; }), ofensorChange: _soma_(rs, function (r) { return r.extras.ofensorChange; }) },
    mttr: {
      geral: mttrDe(function () { return true; }),
      tecnologia: mttrDe(function (i) { return i.origem === "Tecnologia"; }),
      negocio: mttrDe(function (i) { return i.origem === "Negócio"; }),
      sev0: mttrDe(function (i) { return i.severidade === "SEV 0"; })
    },
    slaDiario: _juntarSerie_(rs.map(function (r) { return r.slaDiario; })),
    listaBruta: lista,
    periodo: "",
    fonte: rs[0].fonte,
    diagnostico: { linhaInicio: rs[0].diagnostico ? rs[0].diagnostico.linhaInicio : "", totalLidos: _soma_(rs, function (r) { return r.diagnostico ? r.diagnostico.totalLidos : 0; }),
                   processados: _soma_(rs, function (r) { return r.diagnostico ? r.diagnostico.processados : 0; }), descarte: desc },
    idExecucao: "TODOS"
  };
}

function mesclarSev3_(rs) {
  var origem = _somarTabela_(rs.map(function (r) { return r.origem; }), true);
  return {
    kpis: { total: _soma_(rs, function (r) { return r.kpis.total; }), retroativos: _soma_(rs, function (r) { return r.kpis.retroativos; }),
            volumeMes: _soma_(rs, function (r) { return r.kpis.volumeMes; }), origensDistintas: origem.length - 1 },
    diario: _somarTabela_(rs.map(function (r) { return r.diario; }), false),
    origem: origem,
    origemCategoria: _somarTabela_(rs.map(function (r) { return r.origemCategoria; }), true),
    listaBruta: [].concat.apply([], rs.map(function (r) { return r.listaBruta || []; }))
  };
}

function mesclarDistribuicoesAlertas_(ds) {
  if (!ds.length) return { sucesso: false, mensagem: "Sem dados." };
  var res = { sucesso: true, aba: ds[0].aba, chamados: 0, chamadosComSnow: 0, snowEm: "", erroSnow: "" };
  ["fornecedor", "sysmap", "accenture", "prioridade", "grupo"].forEach(function (c) {
    var m = {};
    ds.forEach(function (d) { (d[c] || []).forEach(function (x) { m[x[0]] = (m[x[0]] || 0) + x[1]; }); });
    res[c] = _rankingAlertas_(m);
  });
  ds.forEach(function (d) { res.chamados += d.chamados || 0; res.chamadosComSnow += d.chamadosComSnow || 0; if (d.snowEm) res.snowEm = d.snowEm; });
  return res;
}

function mesclarAlertas_(rs) {
  var ok = function (campo) { return rs.map(function (r) { return r[campo]; }).filter(function (x) { return x && x.sucesso === true; }); };
  var dataDe = function (t) { var m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(t)); return m ? m[3] + m[2] + m[1] : String(t); };
  var evolucao = _juntarSerie_(rs.map(function (r) { return r.evolucao; }));
  if (evolucao.length > 1) evolucao = [evolucao[0]].concat(evolucao.slice(1).sort(function (a, b) { return dataDe(a[0]) < dataDe(b[0]) ? -1 : 1; }));
  var alertas = _soma_(rs, function (r) { return r.assertividade ? r.assertividade.alertas : 0; });
  var gestao = _soma_(rs, function (r) { return r.assertividade ? r.assertividade.gestao : 0; });
  var falhaDe = function (campo) { var f = rs.map(function (r) { return r[campo]; }).filter(Boolean)[0]; return f || { sucesso: false, mensagem: "Sem dados." }; };

  var per = ok("porPeriodo"), porPeriodo = falhaDe("porPeriodo");
  if (per.length) {
    var vd = _soma_(per, function (p) { return p.volumeDia; }), vn = _soma_(per, function (p) { return p.volumeNoite; }), tt = _soma_(per, function (p) { return p.total; });
    porPeriodo = { sucesso: true, volumeDia: vd, volumeNoite: vn, total: tt, dia: tt ? vd / tt * 100 : 0, noite: tt ? vn / tt * 100 : 0, aba: per[0].aba,
                   // Dia x Noite por dia (gráfico único, 25/11/2026): os dias de cada mês em sequência, em ordem de data
                   porDia: [].concat.apply([], per.map(function (p) { return p.porDia || []; })).sort(function (a, b) { return dataDe(a[0]) < dataDe(b[0]) ? -1 : 1; }) };
  }
  var pro = ok("promovidosIC"), promovidosIC = falhaDe("promovidosIC");
  if (pro.length) {
    promovidosIC = { sucesso: true, sev0: _soma_(pro, function (p) { return p.sev0; }), sev1: _soma_(pro, function (p) { return p.sev1; }), sev3: _soma_(pro, function (p) { return p.sev3; }), aba: pro[0].aba };
    promovidosIC.total = promovidosIC.sev0 + promovidosIC.sev1 + promovidosIC.sev3;
  }
  var bas = ok("baseAlertas"), baseAlertas = falhaDe("baseAlertas");
  if (bas.length) baseAlertas = { sucesso: true, aba: bas[0].aba, planilha: bas[0].planilha,
    intervencao: { sim: _soma_(bas, function (b) { return b.intervencao.sim; }), nao: _soma_(bas, function (b) { return b.intervencao.nao; }), coluna: "W", titulo: bas[0].intervencao.titulo } };
  var war = ok("cenariosWarRoom"), cenariosWarRoom = falhaDe("cenariosWarRoom");
  if (war.length) {
    var cen = war[0].cenarios.map(function (c, i) { return { nome: c.nome, celula: c.celula, valor: _soma_(war, function (w) { return w.cenarios[i] ? w.cenarios[i].valor : 0; }) }; });
    var imp = (war[0].impactos || []).map(function (c, i) { return { nome: c.nome, celula: c.celula, valor: _soma_(war, function (w) { return w.impactos && w.impactos[i] ? w.impactos[i].valor : 0; }) }; });
    cenariosWarRoom = { sucesso: true, cenarios: cen, impactos: imp, total: _soma_(cen, function (c) { return c.valor; }), aba: war[0].aba };
  }
  return {
    sucesso: true, total: alertas, totalGestao: gestao, evolucao: evolucao,
    assertividade: { alertas: alertas, gestao: gestao, linhas: _soma_(rs, function (r) { return r.assertividade ? r.assertividade.linhas : 0; }), percentual: alertas > 0 ? gestao / alertas * 100 : null },
    porPeriodo: porPeriodo, promovidosIC: promovidosIC, baseAlertas: baseAlertas, cenariosWarRoom: cenariosWarRoom,
    distribuicoes: mesclarDistribuicoesAlertas_(ok("distribuicoes")),
    cabecalhos: rs[0].cabecalhos || [], linhas: [].concat.apply([], rs.map(function (r) { return r.linhas || []; })),
    aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "), coluna: "C"
  };
}

function mesclarEcab_(rs) {
  var c = _soma_(rs, function (r) { return r.correcao; }), m = _soma_(rs, function (r) { return r.melhoria; });
  return { sucesso: true, correcao: c, melhoria: m, grafico: [["Tipo", "Quantidade"], ["Correção", c], ["Melhoria", m]],
           cabecalhos: rs[0].cabecalhos || [], linhas: [].concat.apply([], rs.map(function (r) { return r.linhas || []; })),
           totalRegistros: _soma_(rs, function (r) { return r.totalRegistros; }), aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "), coluna: "D",
           // Oferta de cada linha (04/12/2026): anda junto com "linhas". Mês guardado antes disso não tem a lista;
           // então a soma também fica sem (o gráfico avisa em vez de mostrar só parte dos meses).
           ofertaLinhas: rs.every(function (r) { return Array.isArray(r.ofertaLinhas); }) ? [].concat.apply([], rs.map(function (r) { return r.ofertaLinhas; })) : undefined,
           ofertaFonte: { coluna: _unicosTexto_(rs.map(function (r) { return r.ofertaFonte && r.ofertaFonte.coluna; })).join(" / "),
                          daAba: _soma_(rs, function (r) { return r.ofertaFonte ? r.ofertaFonte.daAba : 0; }),
                          daBase: _soma_(rs, function (r) { return r.ofertaFonte ? r.ofertaFonte.daBase : 0; }),
                          sem: _soma_(rs, function (r) { return r.ofertaFonte ? r.ofertaFonte.sem : 0; }) },
           // ECABs por dia: os dias de cada mês, em sequência (rótulo dd/MM não repete entre meses)
           diario: [].concat.apply([["Data", "Correção", "Melhoria"]], rs.map(function (r) { return (r.diario || []).slice(1); })),
           colunaData: _unicosTexto_(rs.map(function (r) { return r.colunaData; })).join(" / ") };
}

function mesclarRequisicoes_(rs) {
  return { sucesso: true, dentro: _soma_(rs, function (r) { return r.dentro; }), fora: _soma_(rs, function (r) { return r.fora; }),
           total: _soma_(rs, function (r) { return r.total; }), totalFluxos: _soma_(rs, function (r) { return r.totalFluxos; }),
           fluxos: _somarTabela_(rs.map(function (r) { return r.fluxos; }), true), aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + ") };
}

function mesclarBaseRequisicoes_(rs) {
  var k = function (c) { return _soma_(rs, function (r) { return r.kpis[c]; }); };
  var total = k("total"), dentro = k("dentro"), comDuracao = k("comDuracao"), manuais = k("manuais");
  var somaMttr = _soma_(rs, function (r) { return r.kpis.mttrMinutos === null ? 0 : r.kpis.mttrMinutos * r.kpis.comDuracao; });
  // Analistas: total somado; tempo médio ponderado pelo nº de requisições de cada mês (aproximação)
  var an = {}, ordemAn = [];
  rs.forEach(function (r) {
    (r.analistas || []).slice(1).forEach(function (l) {
      if (!an[l[0]]) { an[l[0]] = { total: 0, soma: 0, peso: 0 }; ordemAn.push(l[0]); }
      an[l[0]].total += Number(l[1]) || 0;
      if (l[2] !== null && l[2] !== undefined) { an[l[0]].soma += Number(l[2]) * (Number(l[1]) || 0); an[l[0]].peso += Number(l[1]) || 0; }
    });
  });
  ordemAn.sort(function (a, b) { return an[b].total - an[a].total; });
  var horas = [["Hora", "Requisições"]];
  for (var h = 0; h < 24; h++) horas.push([(h < 10 ? "0" : "") + h + "h", _soma_(rs, function (r) { return r.horas && r.horas[h + 1] ? r.horas[h + 1][1] : 0; })]);
  // Solicitantes: soma do top de cada mês (a lista de cada mês já vem cortada no top 20)
  var so = {}, ordemSo = [];
  rs.forEach(function (r) {
    (r.solicitantes || []).forEach(function (s) {
      if (!so[s[0]]) { so[s[0]] = { total: 0, fluxos: {} }; ordemSo.push(s[0]); }
      so[s[0]].total += Number(s[1]) || 0;
      so[s[0]].fluxos[s[2]] = (so[s[0]].fluxos[s[2]] || 0) + (Number(s[1]) || 0);
    });
  });
  ordemSo.sort(function (a, b) { return so[b].total - so[a].total; });
  return {
    sucesso: true, aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "),
    kpis: { total: total, dentro: dentro, fora: k("fora"), semSla: k("semSla"), percentualSla: total ? dentro / total * 100 : null,
            mttrMinutos: comDuracao ? somaMttr / comDuracao : null, comDuracao: comDuracao, manuais: manuais, percentualManuais: total ? manuais / total * 100 : null },
    diario: _juntarSerie_(rs.map(function (r) { return r.diario; })),
    fluxos: _somarTabela_(rs.map(function (r) { return r.fluxos; }), true),
    analistas: [["Analista", "Requisições", "Tempo médio (min)"]].concat(ordemAn.map(function (a) { var x = an[a]; return [a, x.total, x.peso ? Math.round(x.soma / x.peso * 10) / 10 : null]; })),
    horas: horas,
    solicitantes: ordemSo.slice(0, REQ_LIMITE_SOLICITANTES).map(function (s) {
      var x = so[s], principal = Object.keys(x.fluxos).sort(function (a, b) { return x.fluxos[b] - x.fluxos[a]; })[0];
      return [s, x.total, principal, total ? Math.round(x.total / total * 1000) / 10 : 0];
    }),
    totalSolicitantes: Math.max(ordemSo.length, Math.max.apply(null, rs.map(function (r) { return r.totalSolicitantes || 0; }))),
    diagnostico: { linhasLidas: _soma_(rs, function (r) { return r.diagnostico ? r.diagnostico.linhasLidas : 0; }), semData: _soma_(rs, function (r) { return r.diagnostico ? r.diagnostico.semData : 0; }) }
  };
}

function mesclarChange_(rs) {
  var servicos = _somarTabela_(rs.map(function (r) { return r.servicos; }), true);
  return { sucesso: true, total: _soma_(rs, function (r) { return r.total; }), ex: _soma_(rs, function (r) { return r.ex; }), f: _soma_(rs, function (r) { return r.f; }),
           diario: _juntarSerie_(rs.map(function (r) { return r.diario; })), servicos: servicos.slice(0, 6),
           planilha: _unicosTexto_(rs.map(function (r) { return r.planilha; })).join(" + "), aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "),
           abaExpurgo: rs[0].abaExpurgo, abaBases: rs[0].abaBases, celula: "soma dos meses", idExecucao: "TODOS" };
}

function mesclarSlaPrioridade_(rs) {
  var somar = function (campo) {
    var base = (rs[0][campo] || []);
    return base.map(function (item, i) {
      var dentro = _soma_(rs, function (r) { return r[campo] && r[campo][i] ? r[campo][i].dentro : 0; });
      var fora = _soma_(rs, function (r) { return r[campo] && r[campo][i] ? r[campo][i].fora : 0; });
      var total = _soma_(rs, function (r) { return r[campo] && r[campo][i] ? r[campo][i].total : 0; });
      return { prioridade: item.prioridade, prazo: item.prazo, dentro: dentro, fora: fora, total: total,
               percentual: total > 0 ? dentro / total * 100 : 0, semOcorrencias: dentro === 0 && fora === 0 };
    });
  };
  var resposta = rs.every(function (r) { return r.respostaDisponivel; });
  return { sucesso: true, resolucao: somar("resolucao"), resposta: resposta ? somar("resposta") : [], respostaDisponivel: resposta };
}

// Minutos → "HH:MM:SS" (mesmo jeito que a planilha mostra as medianas)
function _textoDuracao_(min) {
  if (min === null || min === undefined || isNaN(min)) return "--";
  var neg = min < 0, s = Math.round(Math.abs(min) * 60);
  var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return (neg ? "-" : "") + _doisDigitos_(h) + ":" + _doisDigitos_(m) + ":" + _doisDigitos_(ss);
}

function mesclarAnaliseTempo_(rs) {
  var qtd = function (r, nome) { var c = (r.contagem || []).filter(function (i) { return i.nome === nome; })[0]; return c ? Number(c.valor) || 0 : 0; };
  var totalMes = function (r) { return _soma_(r.contagem || [], function (i) { return i.valor; }); };
  // Média ponderada da mediana de cada mês; peso(r, item) = nº de incidentes que a mediana representa
  var ponderar = function (grupo, peso) {
    return (rs[0][grupo] || []).map(function (item, i) {
      var soma = 0, pesos = 0, simples = [];
      rs.forEach(function (r) {
        var x = r[grupo] && r[grupo][i]; if (!x || x.minutos === null || x.minutos === undefined) return;
        var p = peso(r, x); simples.push(x.minutos);
        if (p > 0) { soma += x.minutos * p; pesos += p; }
      });
      var min = pesos ? soma / pesos : (simples.length ? _media_(simples) : null);
      return { nome: item.nome, celula: "", texto: _textoDuracao_(min), minutos: min };
    });
  };
  var contagem = (rs[0].contagem || []).map(function (item) {
    var v = _soma_(rs, function (r) { return qtd(r, item.nome); });
    return { nome: item.nome, celula: "", texto: String(v), valor: v };
  });
  return {
    sucesso: true, consolidado: true, aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "),
    geral: ponderar("geral", function (r) { return totalMes(r); }),
    sev: ponderar("sev", function (r, x) { return qtd(r, x.nome); }),
    contagem: contagem,
    turnos: ponderar("turnos", function (r) { return totalMes(r); }),
    negocio: ponderar("negocio", function (r, x) { return qtd(r, x.nome); }),
    tecnologia: ponderar("tecnologia", function (r, x) { return qtd(r, x.nome); })
  };
}

function mesclar8020_(rs, meses) {
  var visao = function (k) {
    var vs = rs.map(function (r) { return r.visoes && r.visoes[k]; }).filter(Boolean);
    if (!vs.length) return null;
    var n1 = _soma_(vs, function (v) { return v.n1; }), n2 = _soma_(vs, function (v) { return v.n2; }), total = _soma_(vs, function (v) { return v.total; });
    var servicos = _somarItens_(vs.map(function (v) { return v.servicosN2; })).sort(function (a, b) { return b.valor - a.valor; });
    var torresV = vs.map(function (v) { return v.torres; }).filter(Boolean), torres = null;
    if (torresV.length) {
      var tg = torresV.map(function (t) { return t.totalGeral; }).filter(Boolean);
      torres = { aba: _unicosTexto_(torresV.map(function (t) { return t.aba; })).join(" + "),
                 torres: _somarItens_(torresV.map(function (t) { return t.torres; }), ["n1", "n2", "total"]),
                 totalGeral: tg.length ? { nome: tg[0].nome, n1: _soma_(tg, function (t) { return t.n1; }), n2: _soma_(tg, function (t) { return t.n2; }), total: _soma_(tg, function (t) { return t.total; }) } : null,
                 linhaCabecalho: torresV[0].linhaCabecalho };
    }
    return { aba: _unicosTexto_(vs.map(function (v) { return v.aba; })).join(" + "), cabecalhos: vs[0].cabecalhos, n1: n1, n2: n2, total: total,
             percentualN1: total > 0 ? n1 / total * 100 : null, dias: [].concat.apply([], vs.map(function (v) { return v.dias || []; })),
             linhaTotal: null, ultimaLinhaDia: null, servicosN2: servicos.slice(0, 5), totalServicosN2: _soma_(vs, function (v) { return v.totalServicosN2; }),
             turnos: _somarItens_(vs.map(function (v) { return v.turnos; })), celulaTurno: vs[0].celulaTurno, torres: torres,
             automacao: automacao(vs) };
  };
  // Automação (coluna UC4 do Evolutivo por Torre): soma dos meses
  var automacao = function (vs) {
    var as = vs.map(function (v) { return v.automacao; }).filter(Boolean);
    if (!as.length) return null;
    var s = function (c) { return _soma_(as, function (a) { return a[c]; }); };
    return { total: s("total"), n1: s("n1"), n2: s("n2"), outros: s("outros"), linhas: s("linhas"), coluna: "R", regra: as[0].regra, substituiTorre: !!as[0].substituiTorre,
             aba: _unicosTexto_(as.map(function (a) { return a.aba; })).join(" + ") };
  };
  var com = visao("com"), sem = visao("sem");
  var ms = rs.map(function (r) { return r.massivas; }).filter(Boolean), massivas = null;
  if (ms.length) {
    var g = function (nivel, c) { return _soma_(ms, function (m) { return m[nivel] ? m[nivel][c] : 0; }); };
    massivas = { n1: { qtd: g("n1", "qtd"), relacionados: g("n1", "relacionados") }, n2: { qtd: g("n2", "qtd"), relacionados: g("n2", "relacionados") },
                 outros: { qtd: g("outros", "qtd"), relacionados: g("outros", "relacionados") }, manual: ms.some(function (m) { return m.manual; }) };
  }
  var es = rs.map(function (r) { return r.expurgos; }).filter(Boolean);
  var expurgos = es.length ? { aba: _unicosTexto_(es.map(function (e) { return e.aba; })).join(" + "), motivos: _somarItens_(es.map(function (e) { return e.motivos; })), total: _soma_(es, function (e) { return e.total; }) } : null;
  var avisos = [];
  rs.forEach(function (r, i) { (r.avisos || []).forEach(function (a) { avisos.push(rotuloMes_(meses[i]) + " · " + a); }); });
  return { sucesso: true, aba: com ? com.aba : "", cabecalhos: com ? com.cabecalhos : [], n1: com ? com.n1 : 0, n2: com ? com.n2 : 0, total: com ? com.total : 0,
           percentualN1: com ? com.percentualN1 : null, dias: com ? com.dias : [], linhaTotal: null, ultimaLinhaDia: null,
           visoes: { com: com, sem: sem }, massivas: massivas, expurgos: expurgos, avisos: avisos };
}

function mesclarPriorizacoes_(rs) {
  var ordenar = function (l) { return l.sort(function (a, b) { return b.valor - a.valor; }); };
  var periodos = rs.map(function (r) { return r.periodoTexto; }).filter(Boolean);
  var linhas = [].concat.apply([], rs.map(function (r) { return r.linhas || []; }));
  return { sucesso: true, total: _soma_(rs, function (r) { return r.total; }),
           porPais: ordenar(_somarItens_(rs.map(function (r) { return r.porPais; }))),
           porServico: ordenar(_somarItens_(rs.map(function (r) { return r.porServico; }))),
           porGrupo: ordenar(_somarItens_(rs.map(function (r) { return r.porGrupo; }))),
           periodoTexto: periodos.length ? periodos[0].split(" a ")[0] + " a " + periodos[periodos.length - 1].split(" a ").pop() : "",
           cabecalhos: rs[0].cabecalhos || [], linhas: linhas.slice(0, LIMITE_LINHAS_MODAL), totalLinhas: linhas.length,
           aba: _unicosTexto_(rs.map(function (r) { return r.aba; })).join(" + "), semData: rs[0].semData || 0 };
}

function mesclarCsat_(rs) {
  var s = function (c) { return _soma_(rs, function (r) { return r[c]; }); };
  var env = s("enviadas"), resp = s("respondidas"), prom = s("promotores");
  var notas = [5, 4, 3, 2, 1].map(function (n) {
    return { nota: n, nome: (rs[0].notas.filter(function (x) { return x.nota === n; })[0] || {}).nome || String(n),
             valor: _soma_(rs, function (r) { return (r.notas.filter(function (x) { return x.nota === n; })[0] || {}).valor; }) };
  });
  var periodos = rs.map(function (r) { return r.periodoTexto; }).filter(Boolean);
  var linhas = [].concat.apply([], rs.map(function (r) { return r.linhas || []; }));
  return { sucesso: true, enviadas: env, respondidas: resp, promotores: prom, neutros: s("neutros"), detratores: s("detratores"),
           csat: resp ? prom / resp * 100 : null, responseRate: env ? resp / env * 100 : null, notas: notas,
           semanas: [].concat.apply([], rs.map(function (r) { return r.semanas || []; })),
           comentariosDetratores: [].concat.apply([], rs.map(function (r) { return r.comentariosDetratores || []; })),
           periodoTexto: periodos.length ? periodos[0].split(" a ")[0] + " a " + periodos[periodos.length - 1].split(" a ").pop() : "",
           cabecalhos: rs[0].cabecalhos || [], linhas: linhas.slice(0, LIMITE_LINHAS_MODAL), totalLinhas: linhas.length, aba: rs[0].aba };
}

// ---------- tabelas dos modais (Changes, Requisições, Alertas) ----------
// "todos" ou vários meses: junta as linhas de cada mês numa tabela só, com a coluna "Mês" na frente.
// As colunas dos outros meses são casadas pelo NOME com as do primeiro mês.
// Alertas: a planilha é a mesma em todos os meses, mas cada mês já vem filtrado pela data → não pular pelo ID.
var FONTES_TABELA_DETALHE_ = { changes: "ID_PLANILHA_CHANGES", requisicoes: "ID_PLANILHA_REQUISICOES", alertas: "" };
function obterTabelaDetalheMes(tipo, mes) {
  mes = mesValido_(mes);
  if (!ehConsolidado_(mes)) { definirMesPainel_(mes); return obterTabelaDetalhe(tipo); }
  var chave = FONTES_TABELA_DETALHE_[String(tipo).split("_")[0]] || "";
  var cab = null, linhas = [], total = 0, abas = [], avisos = [], vistos = {};
  mesesDaChave_(mes).forEach(function (m) {
    definirMesPainel_(m);
    var id = chave ? obterConfig()[chave] : "";
    // Changes já vem recortado no mês (Término real): a mesma planilha em vários meses entra uma vez por mês
    if (id && vistos[id] && !/^changes(_falhas)?$/.test(String(tipo))) return;
    var r = obterTabelaDetalhe(tipo);
    if (!r || r.sucesso !== true) { avisos.push(rotuloMes_(m) + ": " + (r && r.mensagem ? r.mensagem : "sem dados")); return; }
    if (id) vistos[id] = true;
    if (!cab) cab = r.cabecalhos;
    var pos = cab.map(function (c) { return r.cabecalhos.indexOf(c); });
    r.linhas.forEach(function (l) { linhas.push([rotuloMes_(m)].concat(pos.map(function (p) { return p === -1 ? "" : l[p]; }))); });
    total += r.totalLinhas; abas.push(r.aba);
  });
  definirMesPainel_(mes);
  if (!cab) return { sucesso: false, cabecalhos: [], linhas: [], mensagem: avisos.join(" · ") || "Sem dados." };
  return { sucesso: true, cabecalhos: ["Mês"].concat(cab), linhas: linhas.slice(0, LIMITE_LINHAS_MODAL), totalLinhas: total,
           aba: _unicosTexto_(abas).join(" + "), aviso: avisos.length ? "Fora da soma: " + avisos.join(" · ") : "" };
}
