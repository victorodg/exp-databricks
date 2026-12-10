// ===================================================================================
// C-SAT — CONVERSÃO DIÁRIA DAS BASES .xlsx PARA PLANILHA GOOGLE
//
// As 3 bases do C-SAT são arquivos .xlsx no Drive, e o Apps Script não lê .xlsx direto. Um gatilho diário
// (6h) copia cada .xlsx convertendo para Planilha Google (Drive API v3 — mesmo método do Daily UC4) e guarda
// o ID da cópia numa Propriedade do script (CSAT_CONVERTIDO_<chave>). O painel sempre lê a cópia.
//   - Só converte de novo se o .xlsx mudou desde a última conversão (data de modificação do arquivo).
//   - A cópia anterior vai para a lixeira depois que a nova foi criada.
//   - As cópias ficam na pasta "Daily NCC - Bases C-SAT (convertidas)" do dono do gatilho. Compartilhe ESSA
//     PASTA (leitura) com quem usa o painel: as cópias novas herdam o compartilhamento da pasta.
//
// Uso (uma vez, no editor):  configurarGatilhoBasesCsat()   → cria o gatilho diário e já converte
// Manual:                    converterBasesCsat()            → converte agora (forcar: converterBasesCsat(true))
// Diagnóstico (só leitura):  diagnosticarBasesCsat()         → cabeçalhos (com letra) e 3 linhas de cada base
// Requer o serviço avançado "Drive" (v3) — já declarado no appsscript.json.
// ===================================================================================

// chave → [config do ID do .xlsx, config da aba, nome amigável]
var CSAT_BASES_ = {
  ENQUETES:  ["ID_XLSX_CSAT_ENQUETES",  "ABA_CSAT_ENQUETES",  "Enquete Malasia"],
  MALASIA:   ["ID_XLSX_CSAT_MALASIA",   "ABA_CSAT_MALASIA",   "BASE MALASIA"],
  ANALISTAS: ["ID_XLSX_CSAT_ANALISTAS", "ABA_CSAT_ANALISTAS", "Analistas Enquetes"]
};
var CSAT_PASTA_NOME_ = "Daily NCC - Bases C-SAT (convertidas)";
var CSAT_HORA_GATILHO_ = 6;

function configurarGatilhoBasesCsat() {
  ScriptApp.getProjectTriggers().forEach(function (g) {
    if (g.getHandlerFunction() === "converterBasesCsat") ScriptApp.deleteTrigger(g);
  });
  ScriptApp.newTrigger("converterBasesCsat").timeBased().atHour(CSAT_HORA_GATILHO_).everyDays(1).create();
  Logger.log("[C-SAT] gatilho diário criado (por volta das " + CSAT_HORA_GATILHO_ + "h). Convertendo agora...");
  converterBasesCsat(true);
}

// forcar = true: converte mesmo que o .xlsx não tenha mudado
function converterBasesCsat(forcar) {
  forcar = forcar === true;
  var cfg = obterConfig(), props = PropertiesService.getScriptProperties(), pasta = _pastaBasesCsat_();
  Object.keys(CSAT_BASES_).forEach(function (chave) {
    var def = CSAT_BASES_[chave], idOrigem = cfg[def[0]], nome = def[2];
    if (!idOrigem) { Logger.log("[C-SAT] " + nome + ": ID do .xlsx não configurado (" + def[0] + ")."); return; }
    try {
      var origem = Drive.Files.get(idOrigem, { fields: "id,name,mimeType,modifiedTime", supportsAllDrives: true });
      // Já é Planilha Google: usa direto, sem converter
      if (origem.mimeType === MimeType.GOOGLE_SHEETS) {
        props.setProperty("CSAT_CONVERTIDO_" + chave, JSON.stringify({ id: idOrigem, origemModificada: origem.modifiedTime, convertidoEm: new Date().toISOString(), direto: true }));
        Logger.log("[C-SAT] " + nome + ": já é Planilha Google — lida direto.");
        return;
      }
      var anterior = JSON.parse(props.getProperty("CSAT_CONVERTIDO_" + chave) || "null");
      if (!forcar && anterior && anterior.origemModificada === origem.modifiedTime && _arquivoExiste_(anterior.id)) {
        Logger.log("[C-SAT] " + nome + ": sem mudança desde " + anterior.origemModificada + " — mantida a cópia " + anterior.id);
        return;
      }
      var novo = Drive.Files.copy(
        { name: "[Daily NCC] " + nome + " (convertida)", mimeType: MimeType.GOOGLE_SHEETS, parents: [pasta.getId()] },
        idOrigem, { supportsAllDrives: true });
      props.setProperty("CSAT_CONVERTIDO_" + chave, JSON.stringify({ id: novo.id, origemModificada: origem.modifiedTime, convertidoEm: new Date().toISOString() }));
      if (anterior && anterior.id && !anterior.direto && anterior.id !== novo.id) {
        try { DriveApp.getFileById(anterior.id).setTrashed(true); } catch (e) { /* já não existe */ }
      }
      Logger.log("[C-SAT] " + nome + ": convertida → " + novo.id + " (origem modificada em " + origem.modifiedTime + ")");
    } catch (e) {
      // Falha numa base não apaga a cópia anterior: o painel continua com a última conversão boa
      Logger.log("[C-SAT] " + nome + ": ERRO na conversão — " + (e && e.message ? e.message : e));
    }
  });
}

// Abre a cópia convertida de uma base (ENQUETES, MALASIA, ANALISTAS) e devolve a aba configurada
function abrirAbaBaseCsat_(chave) {
  var def = CSAT_BASES_[chave];
  var info = JSON.parse(PropertiesService.getScriptProperties().getProperty("CSAT_CONVERTIDO_" + chave) || "null");
  if (!info || !info.id) throw new Error("Base " + def[2] + " ainda não convertida — rode configurarGatilhoBasesCsat() no editor.");
  var cfg = obterConfig(), nomeAba = cfg[def[1]];
  var planilha = SpreadsheetApp.openById(info.id);
  var aba = (nomeAba && obterAbaFlexivel(planilha, nomeAba)) || planilha.getSheets()[0];
  return { aba: aba, info: info, nome: def[2] };
}

// Diagnóstico (só leitura): para cada base convertida, a aba usada, cabeçalhos com a letra e 3 linhas
function diagnosticarBasesCsat() {
  var tz = Session.getScriptTimeZone();
  Object.keys(CSAT_BASES_).forEach(function (chave) {
    try {
      var b = abrirAbaBaseCsat_(chave), aba = b.aba;
      var ultLinha = aba.getLastRow(), ultCol = aba.getLastColumn();
      Logger.log("===== " + b.nome + " — aba \"" + aba.getName() + "\" · " + (ultLinha - 1) + " linhas · cópia " + b.info.id +
                 " · convertida em " + Utilities.formatDate(new Date(b.info.convertidoEm), tz, "dd/MM/yyyy HH:mm") + " =====");
      if (ultLinha < 1 || ultCol < 1) { Logger.log("(aba vazia)"); return; }
      var dados = aba.getRange(1, 1, Math.min(ultLinha, 4), ultCol).getDisplayValues();
      Logger.log("Cabeçalhos: " + dados[0].map(function (h, i) { return _letraColunaCsat_(i) + "=" + h; }).join(" | "));
      for (var i = 1; i < dados.length; i++) Logger.log("Linha " + (i + 1) + ": " + dados[i].join(" | "));
    } catch (e) {
      Logger.log(CSAT_BASES_[chave][2] + ": " + (e && e.message ? e.message : e));
    }
  });
}

function _pastaBasesCsat_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("CSAT_PASTA_ID");
  if (id) { try { var p = DriveApp.getFolderById(id); if (!p.isTrashed()) return p; } catch (e) { /* recria */ } }
  var pasta = DriveApp.createFolder(CSAT_PASTA_NOME_);
  props.setProperty("CSAT_PASTA_ID", pasta.getId());
  Logger.log("[C-SAT] pasta criada: " + pasta.getUrl() + " — compartilhe com quem usa o painel (leitura).");
  return pasta;
}
function _arquivoExiste_(id) {
  try { return !DriveApp.getFileById(id).isTrashed(); } catch (e) { return false; }
}
function _letraColunaCsat_(c) {
  var s = "", n = c + 1;
  while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
