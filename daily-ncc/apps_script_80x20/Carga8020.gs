/**
 * Carga automática do 80x20 do Daily NCC.
 *
 * O notebook "daily-ncc/atualizar_80x20.ipynb" baixa as listas do ServiceNow, prepara as bases e grava um arquivo
 * "8020_carga_<mês>_<data e hora>.json" na pasta do Drive compartilhado PASTA_CARGA_NOME. Este script (projeto avulso,
 * executado com a conta de quem instalou) procura a carga mais nova a cada 5 minutos e:
 *   1. grava A:R da "BASE 80X20" e da "BASE 80x20 SEM MASSIVAS" (valores crus, sem conversão de texto);
 *   2. estende as fórmulas (S:AE e S:AA) até a última linha e limpa as linhas que sobrarem;
 *   3. lança na "BASE EXPURGOS 80x20" os expurgos Dallas que ainda não estão lá;
 *   4. lê as abas de cálculo e grava "8020_resultado_<id da carga>.json" na mesma pasta, que o notebook confere.
 *
 * Instalação (uma vez): ver "daily-ncc/README.md", seção "80x20 automático".
 * Precisa do serviço avançado "Google Sheets API" (já declarado no appsscript.json desta pasta).
 */

const PASTA_CARGA_NOME = '80x20 - carga automatica';
// Se a busca pelo nome achar mais de uma pasta (ou nenhuma), cole aqui o ID da pasta (o final do link dela no Drive).
const PASTA_CARGA_ID_FIXO = '';

const ABA_BASE = 'BASE 80X20';
const ABA_SEM_MASSIVAS = 'BASE 80x20 SEM MASSIVAS';
const ABA_EXPURGOS = 'BASE EXPURGOS 80x20';
const ABA_CALCULOS = 'CALCULOS 80X20 C/ EXPURGOS';
const ABA_CALCULOS_SEM = 'CALCULOS 80X20 C/ EXPURGOS S/ MASSIVAS';

const COLUNAS_DADOS = 18;            // A:R
const COLUNAS_FORMULA_BASE = 13;     // S:AE da BASE 80X20
const COLUNAS_FORMULA_SEM = 9;       // S:AA da BASE 80x20 SEM MASSIVAS
const FORMATO_DATA = 'dd/MM/yyyy HH:mm:ss';
const LINHAS_POR_LOTE = 1000;
// Proteção: uma carga com muito menos linhas do que a base atual (do mesmo mês) não é gravada.
const QUEDA_MAXIMA = 0.10;

/** Rode uma vez no editor: acha a pasta, guarda o ID e cria o gatilho de 5 em 5 minutos. */
function instalar() {
  const pasta = pastaCarga_();
  PropertiesService.getScriptProperties().setProperty('PASTA_CARGA_ID', pasta.getId());
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'verificarCarga')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('verificarCarga').timeBased().everyMinutes(5).create();
  Logger.log('Pasta da carga: %s (%s). Gatilho verificarCarga criado (a cada 5 min).', pasta.getName(), pasta.getId());
}

/** Gatilho: processa a carga mais nova, se ainda não foi processada. Também pode ser rodada à mão. */
function verificarCarga() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(1000)) return;   // outra execução está gravando
  try {
    const pasta = pastaCarga_();
    const arquivo = cargaMaisNova_(pasta);
    if (!arquivo) return;
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('ULTIMA_CARGA') === arquivo.getName()) return;

    let carga;
    try {
      carga = JSON.parse(arquivo.getBlob().getDataAsString('UTF-8'));
    } catch (e) {
      // Arquivo ainda subindo pelo Drive para computador (incompleto): tenta de novo no próximo gatilho
      Logger.log('%s ainda não pode ser lido (%s); tento de novo em 5 min.', arquivo.getName(), e);
      return;
    }
    let resultado;
    try {
      resultado = carregar_(carga);
      resultado.status = 'ok';
    } catch (e) {
      resultado = { status: 'erro', erro: String(e && e.stack || e) };
    }
    resultado.arquivo_carga = arquivo.getName();
    resultado.id_carga = carga ? carga.id_carga : null;
    resultado.processado_em = Utilities.formatDate(new Date(), 'America/Sao_Paulo', "yyyy-MM-dd'T'HH:mm:ss");
    const nome = '8020_resultado_' + (carga && carga.id_carga ? carga.id_carga : arquivo.getName().replace(/\.json$/, '')) + '.json';
    pasta.createFile(nome, JSON.stringify(resultado, null, 1), 'application/json');
    props.setProperty('ULTIMA_CARGA', arquivo.getName());
    Logger.log('%s: %s', arquivo.getName(), resultado.status);
  } finally {
    trava.releaseLock();
  }
}

function carregar_(carga) {
  if (!carga || carga.versao !== 1) throw new Error('Arquivo de carga com formato desconhecido.');
  const ss = SpreadsheetApp.openById(carga.planilha_id);
  const aba = nome => {
    const sh = ss.getSheetByName(nome);
    if (!sh) throw new Error('Aba "' + nome + '" não existe na planilha ' + ss.getName());
    return sh;
  };
  const base = aba(ABA_BASE), sem = aba(ABA_SEM_MASSIVAS), exp = aba(ABA_EXPURGOS);

  // Confere tudo antes de gravar qualquer coisa
  conferirQueda_(base, carga.base.length, carga);
  conferirQueda_(sem, carga.sem_massivas.length, carga);
  modeloFormulas_(base, COLUNAS_FORMULA_BASE);
  modeloFormulas_(sem, COLUNAS_FORMULA_SEM);

  const r = {
    planilha: ss.getName(),
    mes: carga.mes,
    ate: carga.ate,
    base: gravarBase_(ss, base, carga.base, COLUNAS_FORMULA_BASE),
    sem_massivas: gravarBase_(ss, sem, carga.sem_massivas, COLUNAS_FORMULA_SEM),
    expurgos: lancarDallas_(ss, exp, carga.dallas),
  };
  SpreadsheetApp.flush();
  Utilities.sleep(15000);   // tempo para as tabelas dinâmicas recalcularem
  r.calculos = lerCalculos_(ss, ABA_CALCULOS);
  r.calculos_sem_massivas = lerCalculos_(ss, ABA_CALCULOS_SEM);
  return r;
}

/** Última linha com valor na coluna A (1 = só o cabeçalho). */
function ultimaLinhaColunaA_(sh) {
  const total = sh.getLastRow();
  if (total < 2) return 1;
  const v = sh.getRange(1, 1, total, 1).getValues();
  let i = v.length;
  while (i > 1 && v[i - 1][0] === '') i--;
  return i;
}

/** Primeira linha vazia da coluna A depois do bloco contínuo que começa na linha 2. */
function primeiraLinhaLivre_(sh) {
  const total = Math.max(sh.getLastRow(), 2);
  const v = sh.getRange(1, 1, total, 1).getValues();
  for (let i = 1; i < v.length; i++) if (v[i][0] === '') return i + 1;
  return v.length + 1;
}

function conferirQueda_(sh, novas, carga) {
  const atuais = ultimaLinhaColunaA_(sh) - 1;
  if (novas === 0) throw new Error(sh.getName() + ': a carga não tem linhas.');
  if (atuais > 50 && novas < atuais * (1 - QUEDA_MAXIMA)) {
    throw new Error(sh.getName() + ': a carga tem ' + novas + ' linhas e a aba tem ' + atuais +
      '. Queda maior que ' + (QUEDA_MAXIMA * 100) + '%: nada foi gravado. Confira o mês (' + carga.mes +
      ') e a planilha antes de tentar de novo.');
  }
}

function gravarValoresCrus_(ss, sh, linhaInicial, colunaInicial, linhas) {
  const nomeAba = "'" + sh.getName().replace(/'/g, "''") + "'";
  for (let i = 0; i < linhas.length; i += LINHAS_POR_LOTE) {
    const lote = linhas.slice(i, i + LINHAS_POR_LOTE);
    const ini = linhaInicial + i;
    const intervalo = nomeAba + '!R' + ini + 'C' + colunaInicial + ':R' + (ini + lote.length - 1) + 'C' + (colunaInicial + lote[0].length - 1);
    Sheets.Spreadsheets.Values.update({ values: lote }, ss.getId(), intervalo, { valueInputOption: 'RAW' });
  }
}

/** Grava A:R (linhas da carga a partir da linha 2), limpa o que sobrar e deixa as fórmulas até a última linha. */
function gravarBase_(ss, sh, linhas, colunasFormula) {
  const n = linhas.length;
  const ultimaAntes = ultimaLinhaColunaA_(sh);
  const ultimaNova = n + 1;

  gravarValoresCrus_(ss, sh, 2, 1, linhas);
  if (ultimaAntes > ultimaNova) {
    sh.getRange(ultimaNova + 1, 1, ultimaAntes - ultimaNova, COLUNAS_DADOS).clearContent();
  }
  // Datas: Aberto(a) (B), Atualizado (I) e Resolvido (K)
  ['B', 'I', 'K'].forEach(c => sh.getRange(c + '2:' + c + ultimaNova).setNumberFormat(FORMATO_DATA));

  // Fórmulas: o modelo é a linha 2 em R1C1 (vale para qualquer linha)
  let formulasEstendidas = 0;
  if (colunasFormula > 0) {
    const modelo = modeloFormulas_(sh, colunasFormula);
    const atuais = sh.getRange(2, COLUNAS_DADOS + 1, ultimaNova - 1, 1).getFormulas();
    let primeiraSem = atuais.findIndex(l => !l[0]);
    if (primeiraSem >= 0) {
      const ini = primeiraSem + 2;
      const qtd = ultimaNova - ini + 1;
      sh.getRange(ini, COLUNAS_DADOS + 1, qtd, colunasFormula).setFormulasR1C1(Array.from({ length: qtd }, () => modelo));
      formulasEstendidas = qtd;
    }
    // Até a última linha com qualquer conteúdo: a planilha de um mês novo pode vir com fórmulas arrastadas muito
    // abaixo dos dados, e linha vazia com fórmula conta como "Outros" / N2 no Solução por Torre
    const ultimaFormula = sh.getLastRow();
    if (ultimaFormula > ultimaNova) {
      sh.getRange(ultimaNova + 1, COLUNAS_DADOS + 1, ultimaFormula - ultimaNova, colunasFormula).clearContent();
    }
  }
  return { linhas: n, ultima_linha: ultimaNova, ultima_linha_antes: ultimaAntes, formulas_estendidas: formulasEstendidas };
}

/** Fórmulas da linha 2 depois de R, em R1C1 (servem para qualquer linha). */
function modeloFormulas_(sh, colunasFormula) {
  const modelo = sh.getRange(2, COLUNAS_DADOS + 1, 1, colunasFormula).getFormulasR1C1()[0];
  if (modelo.some(f => !f)) {
    throw new Error(sh.getName() + ': a linha 2 não tem fórmula em todas as ' + colunasFormula + ' colunas depois de R. Nada foi gravado.');
  }
  return modelo;
}

/** Lança os Dallas que ainda não estão na aba (pelo Número, coluna A). */
function lancarDallas_(ss, sh, linhas) {
  const livre = primeiraLinhaLivre_(sh);
  const existentes = new Set(livre > 2 ? sh.getRange(2, 1, livre - 2, 1).getValues().map(l => String(l[0]).trim()) : []);
  const novos = linhas.filter(l => !existentes.has(String(l[0]).trim()));
  if (novos.length) {
    gravarValoresCrus_(ss, sh, livre, 1, novos);
    ['B', 'G'].forEach(c => sh.getRange(c + livre + ':' + c + (livre + novos.length - 1)).setNumberFormat(FORMATO_DATA));
  }
  return { lancados: novos.map(l => l[0]), primeira_linha: livre, total_na_aba: existentes.size + novos.length };
}

/** Lê a tabela dinâmica (Dia, N1, N2, Total, % Retenção) até a linha "Total geral". */
function lerCalculos_(ss, nome) {
  const sh = ss.getSheetByName(nome);
  if (!sh) return null;
  const v = sh.getRange('A1:F60').getDisplayValues();
  const linhas = [];
  for (let i = 2; i < v.length; i++) {
    if (!v[i][0]) continue;
    linhas.push(v[i].slice(0, 5));
    if (String(v[i][0]).toLowerCase().indexOf('total') === 0) break;
  }
  return linhas;
}

function pastaCarga_() {
  const id = PASTA_CARGA_ID_FIXO || PropertiesService.getScriptProperties().getProperty('PASTA_CARGA_ID');
  if (id) return DriveApp.getFolderById(id);
  const achadas = [];
  const it = DriveApp.getFoldersByName(PASTA_CARGA_NOME);
  while (it.hasNext()) achadas.push(it.next());
  if (achadas.length !== 1) {
    throw new Error('Achei ' + achadas.length + ' pasta(s) "' + PASTA_CARGA_NOME + '". Rode o notebook uma vez (ele cria a ' +
      'pasta) ou cole o ID da pasta em PASTA_CARGA_ID_FIXO.');
  }
  return achadas[0];
}

function cargaMaisNova_(pasta) {
  let melhor = null;
  const it = pasta.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (!/^8020_carga_.*\.json$/.test(f.getName())) continue;
    if (!melhor || f.getName() > melhor.getName()) melhor = f;   // o nome termina com data e hora: ordem alfabética = ordem de geração
  }
  return melhor;
}

/** Para testar à mão no editor: mostra qual carga seria processada, sem gravar nada. */
function verCargaPendente() {
  const pasta = pastaCarga_();
  const f = cargaMaisNova_(pasta);
  const ultima = PropertiesService.getScriptProperties().getProperty('ULTIMA_CARGA');
  Logger.log('Pasta: %s | mais nova: %s | última processada: %s', pasta.getName(), f ? f.getName() : '(nenhuma)', ultima);
}
