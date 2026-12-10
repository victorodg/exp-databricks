// ===================================================================================
// MAPA DAS FONTES — só leitura. Rode mapearFontesPainel() no editor e copie o log.
// Para cada planilha/arquivo usado pelo painel (do mês escolhido + fixos + C-SAT convertido):
// nome, tipo, link, pasta(s), última modificação e dono. Complementa o documento
// "DAILY NCC - ORIGEM DOS DADOS.md" (coluna "Pasta" das tabelas de fontes).
// mes (opcional): "2026-10". Sem mês: o mês que abre no painel.
// ===================================================================================
function mapearFontesPainel(mes) {
  if (mes) definirMesPainel_(mes);
  var cfg = obterConfig(), tz = Session.getScriptTimeZone();
  var props = PropertiesService.getScriptProperties();
  var idDe = function (v) { var m = String(v || "").match(/[-\w]{25,}/); return m ? m[0] : ""; };
  var csat = function (chave) { var i = JSON.parse(props.getProperty("CSAT_CONVERTIDO_" + chave) || "null"); return i ? i.id : ""; };

  var fontes = [
    ["Daily do mês (" + cfg.MES_CHAVE + ")", idDe(cfg.URL_PLANILHA_DAILY)],
    ["Cálculos Book Operacional do mês (Requisições, Changes, 80x20)", idDe(cfg.ID_PLANILHA_CHANGES)],
    ["Registro de Gestão de Alertas do mês", idDe(cfg.ID_PLANILHA_GESTAO_ALERTAS)],
    ["Registro de Incidentes (RegistroINC — reserva; Incidentes Críticos/SEV 3 vêm da Daily › IC + SEV 3)", idDe(cfg.ID_PLANILHA_REGISTRO_INC)],
    ["Análise de tempos", idDe(cfg.ID_PLANILHA_ANALISE_TEMPO)],
    ["Priorizações", idDe(cfg.ID_PLANILHA_PRIORIZACOES)],
    ["Comentários do painel", idDe(cfg.ID_PLANILHA_COMENTARIOS)],
    ["C-SAT — Enquete Malasia.xlsx (original)", idDe(cfg.ID_XLSX_CSAT_ENQUETES)],
    ["C-SAT — BASE MALASIA.xlsx (original)", idDe(cfg.ID_XLSX_CSAT_MALASIA)],
    ["C-SAT — Analistas Enquetes.xlsx (original)", idDe(cfg.ID_XLSX_CSAT_ANALISTAS)],
    ["C-SAT — Enquete Malasia (cópia convertida)", csat("ENQUETES")],
    ["C-SAT — BASE MALASIA (cópia convertida)", csat("MALASIA")],
    ["C-SAT — Analistas Enquetes (cópia convertida)", csat("ANALISTAS")]
  ];
  var pastaCsat = props.getProperty("CSAT_PASTA_ID");
  if (pastaCsat) fontes.push(["C-SAT — pasta das cópias convertidas", pastaCsat]);

  fontes.forEach(function (f) {
    if (!f[1]) { Logger.log(f[0] + ": (não configurado)"); return; }
    try {
      var arq;
      try { arq = DriveApp.getFileById(f[1]); } catch (e) { arq = DriveApp.getFolderById(f[1]); }
      var pastas = [], it = arq.getParents();
      while (it.hasNext()) pastas.push(_caminhoPasta_(it.next()));
      var dono = ""; try { dono = arq.getOwner() ? arq.getOwner().getEmail() : "(drive compartilhado)"; } catch (e) { dono = "(sem acesso ao dono)"; }
      Logger.log(f[0] + "\n   Nome: " + arq.getName() + "\n   ID: " + f[1] + "\n   Link: " + arq.getUrl() +
        "\n   Pasta: " + (pastas.join(" | ") || "(sem pasta visível / Meu Drive de outra pessoa)") +
        "\n   Última modificação: " + Utilities.formatDate(arq.getLastUpdated(), tz, "dd/MM/yyyy HH:mm") + "\n   Dono: " + dono);
    } catch (e) {
      Logger.log(f[0] + " (" + f[1] + "): sem acesso — " + (e && e.message ? e.message : e));
    }
  });
}

// "Meu Drive / Pasta / Subpasta" (sobe até 6 níveis)
function _caminhoPasta_(pasta) {
  var nomes = [pasta.getName()], atual = pasta;
  for (var i = 0; i < 6; i++) {
    var pais = atual.getParents();
    if (!pais.hasNext()) break;
    atual = pais.next();
    nomes.unshift(atual.getName());
  }
  return nomes.join(" / ");
}
