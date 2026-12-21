// ===================================================================================
// COMENTÁRIOS NOS QUADROS DO PAINEL (MVP: página 80x20) — parecido com os comentários do Excel.
// Planilha: Config.js → ID_PLANILHA_COMENTARIOS (aba ABA_COMENTARIOS; vazio = 1ª aba)
//   A = Comentário · B = Nome do usuário · C = Data · D = Campo de inclusão ("80x20 › Evolutivo por Torre")
// O front (JS.html, seção COMENTÁRIOS) chama listarComentarios(pagina), adicionarComentario(campo, texto),
// editarComentario(ref, texto) e apagarComentario(ref). Editar/apagar: só o autor (e-mail gravado na col. B).
// O painel roda como quem acessa (USER_ACCESSING): para COMENTAR, a pessoa precisa de permissão de
// EDIÇÃO nesta planilha; para só ver os comentários, basta leitura.
// ===================================================================================

var COMENTARIOS_CABECALHO_ = ["Comentário", "Nome do usuário", "Data", "Campo de inclusão"];
var COMENTARIOS_PAGINAS_ = ["80x20", "C-SAT"]; // páginas que aceitam comentário · C-SAT: avaliação de cada detrator ("C-SAT › Detrator #C-0227"), desde 17/12/2026
var COMENTARIOS_MAX_CARACTERES_ = 1000;

function _abaComentarios_() {
  var cfg = obterConfig();
  var planilha = SpreadsheetApp.openById(cfg.ID_PLANILHA_COMENTARIOS);
  var aba = cfg.ABA_COMENTARIOS ? obterAbaFlexivel(planilha, cfg.ABA_COMENTARIOS) : planilha.getSheets()[0];
  if (!aba) throw new Error("A aba de comentários '" + cfg.ABA_COMENTARIOS + "' não foi encontrada.");
  return aba;
}

function _emailUsuario_() {
  try { return String(Session.getActiveUser().getEmail() || "").trim().toLowerCase(); } catch (e) { return ""; }
}

// O autor fica gravado na col. B como "Nome (email)": é por esse e-mail que só o autor edita/apaga
function _ehAutorComentario_(nomeGravado, email) {
  return !!email && String(nomeGravado || "").toLowerCase().indexOf("(" + email + ")") !== -1;
}

// "diego.cruz@natura.net" → "Diego Cruz (diego.cruz@natura.net)". Sem e-mail (conta fora do domínio) → "Usuário".
function _nomeUsuarioComentario_() {
  var email = _emailUsuario_();
  if (!email) return "Usuário";
  var nome = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\d+/g, " ").trim()
    .replace(/\s+/g, " ").toLowerCase().replace(/(^|\s)(\S)/g, function (_, s, l) { return s + l.toUpperCase(); });
  return (nome || email) + " (" + email + ")";
}

// Texto que começa com = + - @ viraria fórmula na planilha: grava com apóstrofo na frente (fica como texto)
function _textoSeguroPlanilha_(texto) {
  return /^[=+\-@]/.test(texto) ? "'" + texto : texto;
}

// Linha da planilha → comentário para o front. "linha" é só uma dica (muda quando alguém apaga uma linha acima);
// editar/apagar confirmam o comentário pela data (C), autor (B) e campo (D) — ver _localizarComentario_.
function _comentarioDaLinha_(l, linha, tz, email) {
  var data = l[2] instanceof Date ? l[2] : null, nome = String(l[1] || "").trim() || "Usuário";
  return { linha: linha, texto: String(l[0] || "").trim(), nome: nome, campo: String(l[3] || "").trim(),
           data: data ? Utilities.formatDate(data, tz, "dd/MM/yyyy HH:mm") : String(l[2] || ""), ms: data ? data.getTime() : 0,
           meu: _ehAutorComentario_(nome, email) };
}

// Acha a linha do comentário: tenta a linha informada; se mudou, procura na aba toda por data + autor + campo
function _localizarComentario_(aba, ref) {
  var bate = function (l) {
    var data = l[2] instanceof Date ? l[2].getTime() : 0;
    return data === Number(ref.ms) && String(l[1] || "").trim() === String(ref.nome || "") && String(l[3] || "").trim() === String(ref.campo || "");
  };
  var ultima = aba.getLastRow(), linha = Number(ref.linha);
  if (linha >= 2 && linha <= ultima && bate(aba.getRange(linha, 1, 1, 4).getValues()[0])) return linha;
  if (ultima < 2) return -1;
  var valores = aba.getRange(2, 1, ultima - 1, 4).getValues();
  for (var i = 0; i < valores.length; i++) if (bate(valores[i])) return i + 2;
  return -1;
}

// Edita o texto (col. A) de um comentário — só o autor. Data, autor e campo não mudam.
function editarComentario(ref, novoTexto) {
  return _alterarComentario_(ref, function (aba, linha) {
    var texto = String(novoTexto || "").replace(/\r\n?/g, "\n").trim();
    if (!texto) throw new Error("O comentário não pode ficar vazio. Para tirar, use Apagar.");
    if (texto.length > COMENTARIOS_MAX_CARACTERES_) throw new Error("O comentário passa de " + COMENTARIOS_MAX_CARACTERES_ + " caracteres.");
    aba.getRange(linha, 1).setValue(_textoSeguroPlanilha_(texto));
    var l = aba.getRange(linha, 1, 1, 4).getValues()[0];
    l[0] = texto; // o valor gravado pode ter o apóstrofo de proteção; o front mostra o texto como foi escrito
    return { sucesso: true, comentario: _comentarioDaLinha_(l, linha, Session.getScriptTimeZone(), _emailUsuario_()) };
  });
}

// Apaga a linha do comentário na planilha — só o autor.
function apagarComentario(ref) {
  return _alterarComentario_(ref, function (aba, linha) {
    aba.deleteRow(linha);
    return { sucesso: true };
  });
}

// Trava + localiza + confere o autor; depois aplica a alteração
function _alterarComentario_(ref, alterar) {
  try {
    if (!ref || !ref.ms || !ref.campo) throw new Error("Comentário inválido.");
    var email = _emailUsuario_();
    if (!email) throw new Error("Não foi possível identificar o seu usuário.");
    var aba = _abaComentarios_();
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error("Muitas alterações ao mesmo tempo. Tente de novo em alguns segundos.");
    try {
      var linha = _localizarComentario_(aba, ref);
      if (linha === -1) throw new Error("Este comentário não existe mais (pode ter sido apagado). Atualize a página.");
      var nomeGravado = aba.getRange(linha, 2).getValue();
      if (!_ehAutorComentario_(nomeGravado, email)) throw new Error("Só quem escreveu o comentário pode editar ou apagar.");
      var r = alterar(aba, linha);
      SpreadsheetApp.flush();
      return r;
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    var msg = e && e.message ? e.message : String(e);
    if (/permiss|permission|access/i.test(msg)) msg = "Você não tem permissão de edição na planilha de comentários. Peça acesso à equipe NCC.";
    return { sucesso: false, mensagem: msg };
  }
}

// Comentários de uma página: linhas cujo campo (col. D) começa com "<pagina> ›". Do mais antigo para o mais novo.
function listarComentarios(pagina) {
  try {
    var aba = _abaComentarios_();
    var ultima = aba.getLastRow();
    if (ultima < 2) return { sucesso: true, comentarios: [] };
    var tz = Session.getScriptTimeZone(), email = _emailUsuario_();
    var prefixo = String(pagina || "") + " ›";
    var valores = aba.getRange(2, 1, ultima - 1, 4).getValues();
    var lista = [];
    valores.forEach(function (l, i) {
      var campo = String(l[3] || "").trim();
      var texto = String(l[0] || "").trim();
      if (!texto || campo.indexOf(prefixo) !== 0) return;
      lista.push(_comentarioDaLinha_(l, i + 2, tz, email));
    });
    lista.sort(function (a, b) { return a.ms - b.ms; });
    return { sucesso: true, comentarios: lista };
  } catch (e) {
    return { sucesso: false, comentarios: [], mensagem: e && e.message ? e.message : String(e) };
  }
}

// Grava um comentário: A texto · B nome do usuário · C data/hora · D campo de inclusão
function adicionarComentario(campo, texto) {
  try {
    campo = String(campo || "").trim();
    texto = String(texto || "").replace(/\r\n?/g, "\n").trim();
    if (!texto) throw new Error("Escreva o comentário antes de enviar.");
    if (texto.length > COMENTARIOS_MAX_CARACTERES_) throw new Error("O comentário passa de " + COMENTARIOS_MAX_CARACTERES_ + " caracteres.");
    var pagina = campo.split(" ›")[0];
    if (COMENTARIOS_PAGINAS_.indexOf(pagina) === -1) throw new Error("Esta página ainda não aceita comentários.");

    var aba = _abaComentarios_();
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error("Muitos comentários ao mesmo tempo. Tente de novo em alguns segundos.");
    try {
      if (aba.getLastRow() === 0) aba.appendRow(COMENTARIOS_CABECALHO_); // planilha nova: cria o cabeçalho
      var agora = new Date(), nome = _nomeUsuarioComentario_();
      aba.appendRow([_textoSeguroPlanilha_(texto), nome, agora, campo]);
      SpreadsheetApp.flush();
      // ms lido de volta da planilha (a célula guarda a data com precisão de segundo) para editar/apagar acharem a linha
      var linha = aba.getLastRow(), gravada = aba.getRange(linha, 3).getValue();
      return { sucesso: true, comentario: { linha: linha, texto: texto, nome: nome, campo: campo, meu: true,
               data: Utilities.formatDate(agora, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm"),
               ms: gravada instanceof Date ? gravada.getTime() : agora.getTime() } };
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    var msg = e && e.message ? e.message : String(e);
    if (/permiss|permission|access/i.test(msg)) msg = "Você não tem permissão de edição na planilha de comentários. Peça acesso à equipe NCC.";
    return { sucesso: false, mensagem: msg };
  }
}

// Conferência pelo editor: mostra a aba usada e os comentários da página 80x20
function testarComentarios() {
  var aba = _abaComentarios_();
  Logger.log("Planilha: " + aba.getParent().getName() + " · aba: " + aba.getName() + " · linhas: " + aba.getLastRow());
  Logger.log("Usuário que gravaria: " + _nomeUsuarioComentario_());
  var r = listarComentarios("80x20");
  if (!r.sucesso) { Logger.log("Erro: " + r.mensagem); return; }
  Logger.log(r.comentarios.length + " comentário(s) da 80x20:");
  r.comentarios.forEach(function (c) { Logger.log("- [" + c.data + "] " + c.nome + " em \"" + c.campo + "\": " + c.texto); });
}
