# Daily NCC

Cópia do código do painel Daily NCC (Apps Script). **A fonte de verdade continua no Google:** o projeto
`1afyu8jTteA299Jn1Yac6w3Af9kRJBtFoyprcQfe7BzREX2GMn0xNeERl` (dono: Diego). Esta pasta serve para versionar, comparar e
preparar mudanças; o que for alterado aqui precisa ser colado no editor e publicado como nova versão.

- `apps_script/`: os 31 arquivos do editor, copiados em 25/11/2026 (arquivos `.js` do editor salvos como `.gs`).
- Implantação ativa em 27/11/2026: **versão 46, de 27/11/2026 10:24** ("Histórico 2026 no fim das páginas; massivas
  sem dado até jun/26"). Antes: 45 (26/11 14:35, C-SAT pelas exportações da Central; abre no mês atual), 44 (13:44, Total de Massivas com 2 ou mais filhos), 43 (13:28, painel segue o Book Executivo NCC; Changes pela tabela Violado?), 42 (10:33, sem a faixa Conferência e sem o N do topo), 41 (26/11 09:47, Histórico 2026: ofensor/requisições/serviço pelas planilhas antigas,
  OURO_INDICADORES sem acúmulo), 40 (25/11 15:14, origem Negócio, SLA Resposta
  opcional, teste de mês), 39 (14:53, painel volta a abrir pelo cache), 38 (14:12, gráfico único Alertas por Dia), 37 (13:25, revisão dos modais), 36 (13:00, filtro por coluna nos modais), 35 (12:47, Dia/Semana/Mês), 34 (12:35, lista
  de meses alinhada à esquerda), 33 (12:32, seleção de vários meses) e 32 (17/11/2026). O editor pode ter mudanças ainda não publicadas.
- `atualizar_80x20_e_ServiceNow.ipynb` + `apps_script_80x20/`: atualização automática do 80x20 (seção "80x20 automático" abaixo).

## 80x20 automático (26/11/2026)

Faz a rotina diária da nota do vault `Sustentação/80x20.md` sem copiar e colar:

| Etapa | Quem faz | O quê |
|---|---|---|
| 1. Baixar | notebook | Abre o ServiceNow num Chrome com perfil próprio (`daily-ncc/chrome_profile_8020`) e, dentro da página, lê o filtro atual do relatório "[NOVO] Natura 80x20 Daily mês EXPURGO LISTA" pela API, troca "Resolvido = Este mês" pelo intervalo do mês de referência e baixa o CSV (POST, o filtro tem ~14,5 mil caracteres). Baixa também a lista Dallas pelo mesmo filtro do widget. |
| 2. Preparar | notebook | As regras do `preparar_80x20.py`: tira os resolvidos de hoje em diante, ordena por Aberto(a) decrescente, monta a lista sem massivas (sem filhos e sem pais com 2+ secundários), datas como número de série do Sheets. Tira os Dallas de `DALLAS_NAO_EXPURGAR` (hoje o INC1242929). Mostra os incidentes por dia e avisa se algum dia anterior mudou desde a última execução (`saida_8020/resumo_<mês>.json`). |
| 3. Entregar | notebook | Grava `8020_carga_<mês>_<data-hora>.json` em `G:\Drives compartilhados\Melhoria Contínua NCC\Controle Operacional\80x20 - carga automatica` (o Drive para computador sobe o arquivo). Apaga cargas e resultados com mais de 10 dias. |
| 4. Gravar | Apps Script (`apps_script_80x20/Carga8020.gs`, gatilho de 5 em 5 min) | Na planilha do mês (`PLANILHAS_CALCULOS` no notebook): A:R da `BASE 80X20` e da `SEM MASSIVAS` pela API do Sheets com `RAW` (texto continua texto, nada vira fórmula ou data), limpa as linhas que sobrarem, estende as fórmulas S:AE / S:AA pela linha 2 (R1C1) e lança os Dallas que faltam na `BASE EXPURGOS 80x20`. Não grava nada se a carga tiver 10% menos linhas que a aba ou se a linha 2 não tiver todas as fórmulas. |
| 5. Conferir | notebook | Lê `8020_resultado_<id>.json` (tabelas das duas abas `CALCULOS 80X20 C/ EXPURGOS`) e confere cada dia: total da aba = incidentes do script − Dallas expurgados daquele dia. |

**Alertas do ServiceNow (10/12/2026):** o mesmo *Run All* exporta os incidentes do mês abertos pela "Integração Dynatrace"
(`number`, `opened_at`, `priority`, `assignment_group`, `state`) para `ServiceNow - incidentes\incident_alertas_AAAA-MM.csv`,
de onde a Gestão de Alertas lê Prioridade e Grupo de Atribuição. Um arquivo por mês, regravado a cada execução; com
`SO_PREPARAR = True` ele fica só em `saida_8020`. Teste de 10/12: 744 incidentes, incluindo os 705 da exportação manual.
O notebook chamava-se `atualizar_80x20.ipynb`.

**Rodar (todo dia útil):** abrir `daily-ncc/atualizar_80x20_e_ServiceNow.ipynb` e *Run All*. Leva uns 5 a 10 min, a maior parte esperando o gatilho.

**Instalação do Apps Script (uma vez, com a conta Natura):**
1. https://script.google.com › **Novo projeto** › renomear para "80x20 - carga automática".
2. ⚙️ Configurações do projeto › marcar **Mostrar arquivo de manifesto "appsscript.json"**. No editor, trocar o conteúdo
   do `appsscript.json` pelo de `apps_script_80x20/appsscript.json` (liga o serviço avançado "Google Sheets API").
3. Trocar o conteúdo do `Código.gs` pelo de `apps_script_80x20/Carga8020.gs` e salvar.
4. Escolher a função **`instalar`** › **Executar** › autorizar. O registro mostra a pasta achada e "Gatilho verificarCarga
   criado". Se disser que achou 0 ou 2+ pastas, colar o ID da pasta (fim do link dela no Drive) em `PASTA_CARGA_ID_FIXO`
   e executar de novo.

**1ª execução do notebook:** o Chrome abre na tela de login do ServiceNow; fazer o login (Google, conta Natura) nessa
janela. O notebook espera até 15 min e continua sozinho; nas próximas vezes a sessão já está salva no perfil. Se o Google
recusar o login ("navegador pode não ser seguro"), usar o plano B: exportar os 2 CSVs à mão (nota do vault, passo 2.1) e
preencher `CSV_LISTA` / `CSV_DALLAS` na célula 1.

**Troca de mês:** criar a planilha "Cálculos Book Operacional - <Mês>" como hoje e acrescentar `"AAAA-MM": "<ID>"` em
`PLANILHAS_CALCULOS`. No dia 1, o notebook já fecha o mês anterior sozinho (`MES = None` = mês de ontem).

**Testado em 26/11/2026:** com os CSVs de 25/11 (`SO_PREPARAR = True`), a carga ficou igual célula por célula ao `.xlsx`
do `preparar_80x20.py` (6.342 e 4.457 linhas, 0 diferenças), e "script − Dallas" bateu com a aba de cálculo em todos os
dias de 01 a 24/11. O filtro com o intervalo de datas devolveu as mesmas 6.971 linhas que "Este mês". O Apps Script e o
JavaScript do download passaram na verificação de sintaxe.

**Instalado e rodado de ponta a ponta em 26/11/2026:** projeto Apps Script "80x20 - carga automática"
(`1U9XxF2Cvt3gQK3UwCYutpns7VFrAx3zb_R9Qr8XlfWMpOGRCxANjfOXQ`, conta victorodaguiri.sonda), pasta da carga
`1AGxxaa0CkFwZzBituKaniN4hhkStSpvR`, gatilho `verificarCarga` de 5 em 5 min. 1ª execução: login no Chrome do perfil
`chrome_profile_8020`, download de 6.993 linhas, carga de 7,5 MB gravada às 09:35 e processada pelo gatilho às 09:38.
`BASE 80X20` foi de 6.342 para 6.840 linhas e a `SEM MASSIVAS` de 4.457 para 4.734 (25/11 = 498 / 277), fórmulas até a
última linha, 0 Dallas novos; os 25 dias das duas abas de cálculo bateram com o script. Na planilha: datas como data,
textos longos como texto, vazio continua vazio.
- Correção da 1ª tentativa: a página de login do ServiceNow também tem `g_ck`, então "tem token" não prova login. O
  teste de sessão agora exige a API do relatório responder 200.
## Diagnóstico das demandas de 25/11/2026

| Demanda | Situação no código |
|---|---|
| 1. Histórico de 2026 | O painel lê uma planilha "Daily Operacional" e uma "Cálculos Book Operacional" **por mês** (`Config.gs › FONTES_POR_MES`, hoje só `2026-10` e `2026-11`). Um gatilho guarda um pacote pronto por mês no CacheService (`Cache.gs`); "Todos os dados" é a soma dos pacotes. A planilha "Baseline NCC - Vol. e SLA" (`11srikkNlgOIskwc0X1zrgS0tuBqDDaDYE9oHci-oThs`) tem, na aba Volumetria, os totais mensais de jan/2020 a **mai/2026** (faltam jun–set/2026; a aba SLA não foi conferida). |
| 2. "Book" → "Daily NCC" | Nenhum título de página usa "Book". Aparece em: texto de ajuda do Detalhamento (`DetalhamentoTela.html:160`), comentários e cabeçalhos da aba de configuração (`Etl.gs:35`, `Fontes.gs:17`), que citam o nome real da planilha "Cálculos Book Operacional". |
| 2. Time responsável | Título e subtítulo de cada página ficam no mapa de `JS.html:12-26` (`tituloPagina` / `subtituloPagina`). Falta a lista página → time. |
| 3. Vários meses | Filtro de mês único (`Index.html:219`, `JS.html › trocarMesPainel`). Como "Todos os dados" já soma pacotes por mês, a seleção múltipla pode reaproveitar essa soma para os meses escolhidos. |
| 4. Janelas modais | Um modal genérico (`Index.html:333`, `JS.html › abrirModal`) com cerca de 40 chaves, chamado por ~55 cards e gráficos. Mais da metade fica em Incidentes Críticos, SEV 3 e Análise de Tempo. **Revisado em 25/11/2026** (ver abaixo). |
| 5. Gestão de Alertas | Cards (Total, Gestão, Assertividade) + "Evolução de Alertas" (Alertas × Gestão por dia) + "Gestões por Período" (Dia × Noite) + "Promovidos a IC" + tabela "Impactos Evitados e Gestões" (War Room × Ação Técnica). **Consolidado em 25/11/2026** no gráfico "Alertas por Dia" (ver abaixo). |
| 5. ECAB diário e tabela | **Já publicados na versão 32:** "ECABs por Dia" e a tabela cortada antes da primeira coluna sem cabeçalho (o consolidado Tipo/Quantidade em I:J da aba ECABs não entra mais). |
| 5. ECAB por Oferta de Serviço | A aba ECABs (A:G = Tema, Nº da Change, Solicitante, Tipo, Data, Aprovada?, QA) não tem oferta. A BASE SMs tem (col. N, ligada pela col. J), mas só 1 dos 8 ECABs de nov/2026 está nela: a BASE SMs só traz as changes da Torre Técnica. Precisa de uma coluna nova na aba ECABs ou de uma exportação de changes do ServiceNow. |
| 6. Base filtrável | O campo "Filtrar registros" tinha sido tirado do modal (o FAQ ainda falava dele). O modal mostra no máximo 3.000 linhas (`LIMITE_LINHAS_MODAL`) e só o recorte do card clicado. **Feito em 25/11/2026:** filtro por coluna em todo modal (ver abaixo). |

## Mudanças feitas a partir desta pasta

### Filtros na página Priorizações (22/12/2026)

- Aplicação = col. R (Serviço), Localidade = col. C (Abrangência), Serviço afetado = col. S (Oferta de Serviço) da aba `Registro`.
- O filtro é aplicado no navegador sobre as linhas do mês, e vale para os cards, os gráficos e a janela de detalhe da página. O Total de Interações não muda.
- **Nomes de aplicação unificados (23/12/2026):** o filtro Aplicação junta português e espanhol, maiúsculas e acentos (lista `APLICACOES_EQUIVALENTES` no `JS.html`): Captação de Pedidos VD, Integração de Pedidos VD (inclui "Integração de Pedidos"), Faturamento, Serviços, Abastecimento, Recebimento, Separação e Expedição. A planilha não é alterada; escrita nova que não esteja na lista aparece separada.
- Na Localidade, a opção "Brasil" inclui as linhas de CDs, fábricas e hubs, que também continuam como opções próprias.
- Meses fechados não têm a Oferta de Serviço no pacote; neles o filtro Serviço afetado fica sem opções.

### Aviso de D-1 e filtros da página Incidentes (22/12/2026)

- O cabeçalho de todas as páginas mostra "Dados atualizados em D-1".
- Incidentes Críticos e SEV 3 têm três filtros: **Aplicação** (coluna Título da aba `IC + SEV 3`), **Localidade** (Abrangência) e **Serviço afetado** (Serviço Afetado). Uma Abrangência com vários países ("Argentina, Brasil") entra no filtro de cada um.
- Os filtros valem só para a página Incidentes. Com filtro ativo, as medianas de acionamento mostram "--". A seção Histórico não é filtrada.
- Meses fechados não têm esses campos no pacote; neles os incidentes ficam fora quando há filtro.

### Detalhamento dos incidentes e Análise de ICs no Firefox (16/12/2026, versão 66)

- **Detalhamento "Onde e o que foi afetado"** (Críticos e SEV 3): `obterDetalhamentoIncidentes` passou a estar
  direto na lista `PAINEL_MESES_` do `Meses.gs`. Antes era registrado pelo `Detalhamento.gs`, o que só funcionava
  se ele rodasse depois do `Meses.gs`; o `clasp push` grava os arquivos em ordem alfabética e invertia isso.
- **Análise de ICs:** o servidor do Daily busca o HTML do app de ICs (`obterHtmlAnaliseIcs` no `Meses.gs`,
  `/exec?formato=html` com o token de quem abre o Daily) e a página põe esse HTML no iframe por `srcdoc`. O iframe
  direto no `/exec` não abria no Firefox (o login do Google não aparece dentro de outro site).
- Conferido no `/dev` e no `/exec`: o detalhamento aparece em Críticos e SEV 3; a Análise de ICs abre com 129 ICs e
  filtra pelo clique.

### Análise de ICs na página Incidentes (16/12/2026, versão 65)

- Terceira opção no seletor da página Incidentes ("Incidentes Críticos" · "SEV 3" · "Análise de ICs"), alvo
  `mudarPagina('icsanalise')`. Mostra num iframe o `/exec` do app "Painel de ICs - Google Sites"
  (`logic-local/painel-ics`), carregado só no primeiro clique (`#frame-ics-analise`, `data-src`).
- `JS.html`: `titulos.icsanalise`, `TIMES_PAGINA.icsanalise`, `VISAO_INC` em `mudarPagina` e três visões em
  `mostrarVisaoIncidentes`. `Index.html`: botão e `#visao-inc-analise`.
- Conferido no `/dev` e no `/exec`: a visão abre com 129 ICs; Incidentes Críticos e SEV 3 seguem iguais.
- A versão 65 publicou junto o `CentralIntegracao.gs` que já estava salvo no editor (usa UrlFetchApp: cada pessoa vê
  uma vez a tela de permissão do Google).

### Seleção de vários meses no filtro (25/11/2026)

- **Como funciona:** o filtro do topo virou uma lista de meses com caixas de seleção, com os botões "Aplicar", "Marcar
  todos", "Limpar" e, ao lado de cada mês, "só este". Com mais de um mês, os números são a soma dos meses marcados.
  É a mesma soma do antigo "Todos os dados" (`Meses.gs › calcularTodosOsMeses_`), agora para qualquer conjunto de meses.
  Os tempos (medianas) mostram a média das medianas ponderada pelo número de incidentes, como já acontecia em "Todos os dados".
- **Chave da seleção:** `"2026-10"`, `"todos"` ou os meses separados por vírgula (`"2026-09,2026-11"`). `Config.gs ›
  mesValido_` ordena e limpa a lista: um mês só vira a chave do mês, e todos os meses viram `"todos"`. O mesmo valor serve
  para `obterDadosPainel`, `obterTabelaDetalheMes`, `obterChamadosTorre8020` e o Detalhamento.
- **Cache:** combinações não ficam guardadas. `Cache.gs › _pacoteVariosMeses_` soma na hora os pacotes de cada mês
  (cache ou Matriz), sem abrir as planilhas. Se faltar o pacote de algum mês, o painel busca os dados direto nas planilhas.
  O ETL não mudou.
- **Link:** `.../exec?mes=2026-10,2026-11` abre o painel já nesse período.
- **Modo Apresentação:** a lista de baixo continua simples (meses + "Todos os dados"). Quando há vários meses
  escolhidos, essa seleção aparece como mais uma opção.
- **Arquivos:** `Config.gs`, `Meses.gs`, `Cache.gs`, `Código.gs` (doGet, ECABs por dia, chamados por torre do 80x20),
  `Index.html` (filtro e FAQ) e `JS.html` (filtro, Esc e guia).
- **Situação (25/11/2026):** **publicado na versão 33** (12:32), na mesma implantação, então o link `/exec` não mudou.
  Os gatilhos (ETL a cada 5 min) rodam o código salvo, mas o ETL não mudou ("todos" é o padrão de `calcularTodosOsMeses_`).
  No `/exec` a lista de meses abria cortada à esquerda (`right-0` num botão que fica à esquerda do topo). A correção
  (`left-0` em `#filtroMesPainel`, `Index.html:225`) foi **publicada na versão 34** (12:35) e conferida no `/exec`.
  Para publicar: "Implantar › Gerenciar implantações › editar › Nova versão".
- **Conferido:** sintaxe e testes locais (chaves, rótulos, soma por mês, pacote somado). Depois de salvar, o conteúdo
  no Google foi comparado por hash com esta pasta (os 6 iguais). No painel de teste (`/dev`), o filtro apareceu com o
  estilo; marcar outubro + novembro virou "Todos os dados" com a soma certa (IC 62 + 40 = 102, Changes 131 + 106 = 237),
  e "só este" voltou para novembro. Com só 2 meses configurados, uma seleção parcial de 2 ou mais meses (ex.: set + out
  de 3) ainda não pôde ser vista no painel real; ela foi testada só localmente.
- **Link com `?mes=`:** não funcionava (nem o antigo `?modo=tv`) por causa do bug do `</script>` descrito em "Cache ao
  abrir" abaixo; corrigido no editor em 25/11/2026 e conferido no `/dev` (`?mes=2026-11` abre em novembro).

### Visão Dia / Semana / Mês (25/11/2026)

- **Como funciona:** botões "Dia | Semana | Mês" no topo, ao lado do filtro de meses. Valem para os 7 gráficos diários:
  SEV 0 e SEV 1 por Dia, Volume por Dia (SEV 3), ECABs por Dia, Evolução Diária de Abertura (Requisições), Changes por
  Dia, Evolução de Alertas e N1 x N2 por Dia (80x20). "Semana" soma de domingo a sábado (até 02/12/2026 era de segunda a domingo), e a primeira e a última
  semana ficam recortadas aos dias do período. "Mês" soma cada mês e só fica disponível com mais de um mês escolhido;
  ao voltar para um mês só, o painel volta para "Dia".
- **Só no navegador:** o servidor e o cache continuam mandando um ponto por dia. `JS.html › diasNaGranularidade` (colunas
  em HTML) e `linhasNaGranularidade` (gráficos de linha do Google Charts) agrupam na hora. Rótulo que não for data
  → o gráfico fica por dia (não agrupa no escuro).
- **Títulos:** "por Dia" vira "por Semana"/"por Mês" e "Diária" vira "Semanal"/"Mensal"; "Evolução de Alertas" ganha
  "por Semana"/"por Mês". Os subtítulos e os textos de rodapé dos gráficos ("cada coluna é um dia") não mudam.
- **Caixinha do mouse:** no 80x20, a retenção N1 da semana/mês é recalculada das somas. Em Requisições, o "% dentro do
  SLA" de cada dia não soma, então a caixinha da semana/mês mostra só o volume.
- **Ano:** rótulo "dd/MM" sem ano usa o ano do mês escolhido com esse número (`anoDoMesRotulo`), para uma seleção que
  cruze a virada do ano (dez + jan) cair na semana certa.
- **Arquivos:** `JS.html` e `Index.html` (botões).
- **Situação (25/11/2026):** **publicado na versão 35** (12:47), na mesma implantação. No `/exec`, os botões aparecem e
  outubro por semana soma 62 (7 + 12 + 15 + 10 + 18), o total do mês.
- **Conferido:** sintaxe e teste local (semanas seg–dom, mês, virada do ano, rótulo que não é data). Depois de salvar,
  os 2 arquivos no Google bateram por hash com esta pasta. No `/dev`, com out + nov: SEV 0/1 por Semana soma 102 (= total
  do período, com a semana 26/10 a 01/11 juntando os dois meses); por Mês, Out/2026 = 62 e Nov/2026 = 40; Changes por
  Mês, 131 e 106. Com um mês só, "Mês" aparece desabilitado.

### Filtro por coluna nos modais (25/11/2026)

- **Como funciona:** toda tabela que abre ao clicar num card ou gráfico (todos os indicadores) tem, embaixo do nome de
  cada coluna, um filtro. Com até 40 valores diferentes, é uma lista com os valores e quantos registros têm cada um
  (datas em ordem de data, números em ordem de número, "(vazio)" no fim). Com mais que isso, é uma busca "contém...".
  Coluna com um valor só não ganha filtro. Os filtros se somam; o subtítulo mostra "x de y registro(s)" e aparece
  "Limpar filtros". Os gráficos de "Veja de outras formas" usam só as linhas filtradas. Abrir outro modal zera os filtros.
- **Limite:** o filtro vale sobre as linhas que chegaram ao navegador. Changes e Requisições continuam vindo do servidor
  com no máximo 3.000 linhas (o subtítulo avisa quando corta).
- **Arquivos:** `JS.html` (`montarCabecalhoModal`, `linhasVisiveisModal`, `definirFiltroColunaModal`, `limparFiltrosModal`),
  `Index.html` (botão "Limpar filtros" e FAQ) e `CSS.html` (`.filtro-coluna-modal`).
- **Situação (25/11/2026):** **publicado na versão 36** (13:00), na mesma implantação. No `/exec`, Incidentes Críticos com
  Severidade = SEV 0 deu "40 de 62", o mesmo número do card SEV 0.
- **Conferido:** sintaxe e teste local (ordem das opções, "(vazio)", filtros somados, busca). Depois de salvar, os 3
  arquivos no Google bateram por hash com esta pasta. No `/dev`: Incidentes Críticos (62) com Severidade = SEV 1 → "22 de
  62", e "Por origem" passou a mostrar só esses 22 (Negócio 12, Tecnologia 10); "Limpar filtros" voltou para 62. Changes
  (131, aba BASE SMs) com Número contém "00837" → "2 de 131".

### Revisão dos modais (25/11/2026)

- **Como foi feita:** no código, toda chamada `abrirModal('...')` das páginas tem título em `titulosModal` e rota em
  `abrirModal` (e, para Changes/Requisições, em `Código.js › obterTabelaDetalhe`). No `/dev`, com outubro, foram abertos
  os modais de todas as páginas e a contagem de cada um comparada com o número do card.
- **Bateram com o card:** Resultados Gerais (Incidentes Críticos 62, SEV 3 50, Requisições 75, Changes 131, ECAB 22,
  Origem 112, 80x20 7.934/5.702); Incidentes Críticos (SLA 62, SEV 0 40, SEV 1 22, Retroativo 10, Ofensor 6, MTTR Geral,
  Tecnologia e SEV 0, Mediana SEV 0); SEV 3 (SLA 50, Retroativo 6, Origens 50, Mediana); Changes (Expurgos 4); Requisições
  (Dentro 75, Fora 0, SLA 75); Gestão de Alertas (Total e Assertividade por dia); 80x20 (% Retenção N1); Priorizações (36);
  C-SAT (Enviadas 132, Respondidas 40).
- **Corrigido:**
  - A linha de total da planilha ("CONSOLIDADO", "Total (soma dos dias)") contava como registro: Gestão de Alertas e
    80x20 mostravam "32 registro(s)" para os 31 dias de outubro. Agora a contagem, as opções dos filtros e o resultado
    filtrado deixam essa linha de fora (sem filtro ela continua no fim da tabela).
  - Modal sem linhas numa tabela larga (Changes › Falhas = 0): a mensagem centralizada ficava fora da tela e não havia
    contagem. Agora mostra "0 registro(s)" e "Nenhum registro no período." à esquerda.
  - MTTR Negócio: card 4h 31min x modal 4h 30min. O card usava a média do servidor em horas com 2 casas (passos de 36 s);
    agora calcula no navegador com a mesma lista do modal (`JS.html`, perto de `mttr-geral`). O servidor não mudou.
  - Card "Intervalo de tempo..." de Resultados Gerais mostra a mediana geral e as de SEV 0/1/3, mas o modal só tinha a
    geral. Novo tipo `tempo_geral_sev` com as 4 linhas.
  - Priorizações: os cards "Serviços Priorizados" e "Grupos Resolvedores" e os gráficos Top 5 Serviços / Grupo e por País
    abriam a mesma lista de 36; agora abrem direto no gráfico correspondente (`abrirModalNaVisao`).
  - Filtros por coluna: tabela-resumo com menos de 6 linhas fica sem filtros; coluna em que cada linha tem um valor
    diferente (INC, dia, célula) vira busca em vez de lista.
- **Observado e não mudado (dados ou fora do modal):**
  - SEV 3 › "Origens distintas" (18): a origem vem de um texto livre (col. O) com variações como "Sim", "Si",
    "Não - Falha Operacional"; o card conta essas variações como origens diferentes.
  - Changes › Expurgos (4): 2 das 4 changes na aba EXPURGO SM de outubro têm data de julho e setembro.
  - Gestão de Alertas demora mais de 25 s para carregar ao vivo; até lá o card mostra "--" e o modal "Os dados ainda
    estão carregando".
  - Cliques no painel às vezes gravam algo na área de transferência; não há código de cópia no painel (vem do Google).
- **Arquivos:** `JS.html`, `Page_ResultadosGerais.html` (card de tempo → `tempo_geral_sev`) e `Page_Priorizacoes.html`.
- **Situação (25/11/2026):** **publicado na versão 37** (13:25), na mesma implantação. Os 3 arquivos no Google bateram
  por hash com esta pasta; `Código.gs` e `Meses.gs` continuam iguais. No `/exec`, o card de tempo de Resultados Gerais
  já abre com as 4 medianas.
- **Conferido no `/dev`:** MTTR Negócio 4h 30min no card e no modal; Gestão de Alertas "31 registro(s)"; Changes ›
  Falhas "0 registro(s) · Nenhum registro no período."; card Serviços Priorizados abre em "Por serviço"; card de tempo
  com as 4 medianas.

### Gestão de Alertas: gráfico único "Alertas por Dia" (25/11/2026)

- **Avaliação:** as 2 linhas da "Evolução de Alertas" (Alertas x Gestão) ficavam uma em cima da outra (out/2026: 1.878 x
  1.867, 99,4% de assertividade; a diferença eram 11 alertas em 8 dias). A pizza "Gestões por Período" (Dia x Noite) vinha
  de outra planilha e tinha "Gestões" no título com o total de alertas. Opção escolhida: um gráfico só.
- **Como ficou:** uma coluna por dia (ou semana/mês, pelos botões do topo). Altura = alertas do dia (Daily › aba Gestão de
  Alertas, col. C — o mesmo número dos cards). As cores dividem a coluna em Dia x Noite na proporção do Registro de Gestão
  de Alertas daquele dia (aba Alertas Consolidado, soma da col. F por turno da col. M, data da col. H). Dia sem nada no
  Registro fica cinza ("Sem turno no Registro"). A caixinha do mouse mostra gestão, assertividade, alertas sem gestão e,
  quando o Registro não bate com a Daily, os números do Registro. O subtítulo mostra o % Dia x Noite do mês e quantos
  alertas ficaram sem gestão. A pizza saiu; "Promovidos a IC" passou a ocupar a largura toda. A página ganhou um texto
  "De onde vem cada total" (Daily x Registro x Impactos Evitados).
- **Os dois registros não batem dia a dia:** out/2026 01/10 = 70 na Daily e 69 no Registro; nov/2026 10/11 = 100 na
  Daily e 124 no Registro. Por isso a altura segue a Daily e o Registro só dá a proporção.
- **Arquivos:** `Código.gs` (`obterAlertasPorPeriodo_` devolve `porDia`; `_baseAlertasDoMes_` guarda `indiceData`),
  `Meses.gs` (`mesclarAlertas_` junta o `porDia` dos meses), `Etl.gs` (`ETL_VERSAO_REGRAS` = 2), `JS.html`
  (`desenharGraficoEvolucaoAlertas` reescrita em HTML; `diasNaGranularidade` aceita `soma` para a caixinha da
  semana/mês; guia), `Page_Alertas.html` e `Index.html` (FAQ).
- **Cache:** o pacote do mês guardado antes desta mudança não tem o `porDia` — com ele a coluna aparece toda cinza até
  a carga ao vivo chegar. Com `ETL_VERSAO_REGRAS` = 2, novembro (aberto) é recalculado sozinho na próxima rodada do gatilho.
  **Outubro (fechado) só ganha o `porDia` no cache rodando `reprocessarTudo()` no editor** (regrava a Matriz).
- **Situação (25/11/2026):** **publicado na versão 38** (14:12), na mesma implantação. Os 6 arquivos no Google bateram
  por hash com esta pasta. No `/exec`, outubro com carga ao vivo: "Dia 47,2% · Noite 52,8% · 11 alerta(s) sem gestão em 8
  dia(s)"; caixinha de 04/10 com "Registro: 20 Dia + 30 Noite = 50" (Daily: 46).
- **`reprocessarTudo()` (25/11/2026, 14:15):** rodado no editor com o ok do usuário. Esperou ~4 min o lock do gatilho,
  recalculou outubro (90 s) e novembro (75 s) e gravou o cache às 14:28:09 (`diagnosticarCachePainel()`: outubro,
  novembro e "Todos os dados" gerados nesse horário, nenhuma função "SEM DADO"). A lista de Execuções continuou mostrando
  "Em execução" por mais de 15 min depois disso (o status de execução pelo editor não atualiza direito); não deu para
  confirmar a gravação na Matriz (a planilha não aparece no Drive deste usuário).
- **O painel não usava o cache ao abrir:** resolvido — ver "Cache ao abrir" abaixo.
- **Conferido:** sintaxe dos 3 `.gs` e do `JS.html`; teste local (proporção, caixinha com o Registro, dia sem turno,
  semana). No `/dev`, novembro com carga ao vivo: colunas Dia x Noite, "Dia 54,0% · Noite 46,0% · 1 alerta(s) sem gestão
  em 1 dia(s)", caixinha de 10/11 com "Registro: 92 Dia + 32 Noite = 124"; por semana soma 1.284 (= card).

### Cache ao abrir: o painel abria sempre 100% ao vivo (corrigido em 25/11/2026)

- **Sintoma:** ao abrir, o banner ficava em "Carregando dados...", o total aparecia com "*" e Alertas/80x20 em "--" até a
  carga ao vivo (30–60 s). `?mes=` e `?modo=tv` também não funcionavam.
- **Causa (antiga, já estava na cópia da manhã):** em `Index.html`, a linha
  `var OPCOES_MES = <?!= opcoesMesJson ?>;    // meses do filtro + "Todos os dados"</script>` fechava o `<script>` na mesma
  linha de um comentário `//`. O Apps Script tira os comentários `//` ao servir a página e levou o `</script` junto (sobrou
  um `>`). O bloco virou JavaScript inválido e `MODO_TV_INICIAL`, `MES_INICIAL`, `OPCOES_MES` e `PAINEL_CACHE_INICIAL`
  não existiam no navegador: o painel pedia as opções do filtro ao servidor e carregava tudo ao vivo.
- **Como foi achado:** o pacote do cache ia no HTML (conferido na página e descomprimido: outubro, regras v2, 12 funções,
  alertas com `porDia`). Uma cópia local da página com esse pacote aplicou o cache normalmente. O banner passou a mostrar o
  motivo quando o cache não é usado (`JS.html › motivoSemCache`) e no `/dev` apareceu "sem cache: o pacote não veio na
  página"; o HTML entregue ao iframe mostrava o `>` solto antes do `<script>` do cache.
- **Correção:** `</script>` numa linha própria, com um aviso no `Index.html`. O motivo no banner ficou (útil se o cache
  voltar a falhar: "Carregando ao vivo · sem cache: <motivo>…").
- **Efeito esperado:** o painel abre na hora com a última foto do gatilho ("dados de HH:MM") e só vai ao vivo se o pacote
  tiver mais de 15 min ou faltar algum quadro. `?mes=` e `?modo=tv` voltam a funcionar.
- **Arquivos:** `Index.html` e `JS.html`. **Situação:** publicado na versão 39 (14:53). No `/exec`, em 5 s o total já
  aparece completo (11.710, sem "*").
- **Conferido no `/dev`:** em 5 s, total completo 11.710 (sem "*") e "Alertas por Dia" de outubro já com Dia x Noite;
  `?mes=2026-11` abriu em novembro com "dados de 14:39" e total 7.826.

### Histórico de 2026 — levantamento e proposta (25/11/2026)

- **Fontes por mês existem para jan–set/2026** (Drive compartilhado): Daily Operacional de todos os meses
  (`01_26.Janeiro` … `09_26.Setembro`; agosto tem também uma "Planilha 08_26.Agosto", que parece ser cópia/xlsx) e
  "Cálculos Book Operacional" de jan–set (junho só como "Cópia de Cálculos Book Operacional - Jun/26").
  IDs das Daily: jan `1Dvy9HfGMGJzL9Qu2gXWLX3ND_6A7hZg31MyeaJlar2w`, fev `1ESRluCLb3DPZ9T1Q4MisIElULoG629NrjVPtpAli6lc`,
  mar `1L9YwlksnlNwRk4lCMurSPTJGEplZUyZ6AjBKuNStHnw`, abr `1r8_I_O9AZepMR4_gqi2N4qymPt2dtK-yJDLh_MNr-r8`,
  mai `1oFysinsGJcnYgwMqle3hrfnPpuKA31AQSAeoPA5vkPA`, jun `1635ZDlMuJX_iUo2UFdpI0y_qZrbTuK88CoS-92aXvAk`,
  jul `1MvirecMY2OqDi3Xry2JVMM072z1A4jfSIalfLT9jcGs`, ago `1Gm_v0XupTdwi1HOAPGWBfLIOVZ60qmqB55WLxXi1nd4`,
  set `12rPcU4cggumWK3cSlc6gh4JnaCQ5F4G08cbscVuG9V8`.
- **Baseline NCC - Vol. e SLA:** tem jan–mai/2026 (e desde 2020), mas com outras definições (ex.: "Atv. Mud." 248 em
  jan/26 x Changes 131 do painel em out/26; "80x20 (N1)" = total de incidentes; Solicitações 216). Serve como referência
  de longo prazo, não para misturar com os números do painel. Não tem jun–set.
- **Layout muda ao longo do ano:** as abas que o painel lê existem em jan, jun e set (IC + SEV 3, ECABs, Gestão de Alertas,
  Incidentes SLA Resolução; "SLA Resposta" só em out). Na IC + SEV 3 o código lê por posição: A–O iguais nos 3 meses, mas
  em jan a col. R não é "Ocasionado por Mudança" (está em U — QA, RNC e Ponto de Atenção entraram antes) e a col. D é
  "IM Responsável" em jan e set ("Serviço Afetado" só a partir de out). As outras fontes de célula fixa (CALCULOS SM,
  CÁLCULOS REQ, 80x20, Análise de tempos, Registro de Gestão de Alertas) ainda precisam ser conferidas mês a mês.
- **Proposta de armazenamento:** o mesmo caminho de out/nov. Cada mês de 2026 vira uma linha na aba CFG_FONTES da Matriz
  (links da Daily e da Cálculos do mês); o ETL calcula o mês uma vez (mês FECHADO) e guarda o pacote em OURO_PACOTES e os
  números em OURO_INDICADORES (uma linha por mês x indicador = a base histórica, filtrável e legível por outras
  ferramentas). Mesmas regras do painel, sem planilha nova. A Baseline fica só como referência de anos anteriores.
- **Proposta de exibição:** o filtro de vários meses + "Mês" já compara os gráficos diários; falta uma seção
  "Histórico 2026" no fim de cada página com a evolução mensal dos principais números (lida dos pacotes, sem abrir
  planilhas).
- **Passos:** (1) conferir as fontes de cada mês e trocar as leituras por posição que mudaram por leitura pelo cabeçalho;
  (2) incluir os meses na CFG_FONTES, um por vez, e rodar `reprocessarMes("2026-MM")`; (3) conferir os totais com a
  Baseline onde as definições batem (ICs, SEV 3); (4) seção "Histórico 2026".

### Piloto: setembro/2026 (25/11/2026)

- **Teste sem gravar nada:** `Etl.gs › testarMesHistorico(mes)` / `testarSetembro2026()` calcula o pacote do mês em
  memória (mesmo `_calcularPacoteMes_` do ETL) com as fontes de `FONTES_HISTORICO_2026_` (Daily, Cálculos e aba da
  Análise de tempos de jan–set/2026) e a base de alertas da CFG_FONTES ("Base de Dados - Gestão de Alertas",
  `10B8q4gVFfgOQiT1h_vtVjjosBI99TJNcy5Z53EeIRHg`, de fev/2025 em diante). Escreve no registro o resumo e os erros de cada
  quadro; não mexe em cache, Matriz nem filtro.
- **1ª rodada:** 11 de 12 quadros ok. Achados e correções (`Código.gs`):
  - Origem dos incidentes: até set/2026 a col. O da IC + SEV 3 diz "Negócio"/"Tecnologia" por extenso (desde out é
    "Sim"/"Não - motivo"); "Negócio" caía em "Indefinido" (MTTR Negócio = 0). As 3 regras de origem passaram a aceitar
    "Negócio".
  - Resposta e Resoluções: a aba "SLA Resposta" só existe desde out/2026; sem ela o quadro inteiro dava erro. Agora a
    Resolução continua e a Resposta fica "não disponível" (`respostaDisponivel = false`, `aviso`).
- **Rodada final: 0 erros em 12 quadros.** Setembro: Críticos 62 (SLA 62/62, MTTR Negócio 4,03 h, ofensor 6), SEV 3 23,
  Alertas 1.502 / Gestão 1.496 (a aba da Daily tem 24 dias), Dia x Noite 54,1% / 45,9%, Promovidos 19, ECAB 23,
  Requisições 93 (base 95), Changes 150 (2 EX, 1 F), Análise de tempos ok, 80x20 N1 7.259 / N2 1.731 (80,7%),
  Priorizações 24, C-SAT 0 (a base de C-SAT não cobre setembro).
- **Matriz:** `10esJyMm6V4MLyzH_Au_a9sDOipaJayqI0fokNa6FjXk` (propriedade ID_MATRIZ_DAILY). CFG_FONTES hoje: 2026-10
  (FECHADO) e 2026-11 (ABERTO).
- **Situação:** correções publicadas na versão 40 (15:14). Linha **2026-09** incluída na CFG_FONTES (linha 4: Daily,
  Cálculos Set/26, "Análise Set26 acionamento", base de alertas `10B8q4gV…`, FECHADO, com observação). O gatilho de 15:17
  calculou setembro (~100 s) e o `/exec?mes=2026-09` abriu pelo cache: "Setembro/2026 · dados de 15:18", total 10.867,
  Críticos 62 (SEV 0 40 / SEV 1 22), SEV 3 23. Conferido na planilha: 41 SEV 0, 22 SEV 1, 23 SEV 3 em 86 linhas
  (o painel deixa 1 SEV 0 fora pelas regras de período/descarte, como em outubro).
- **Próximo passo:** testar (`testarMesHistorico("2026-08")` e assim por diante) e incluir ago → jan, um mês por vez;
  depois a seção "Histórico 2026" no fim das páginas.

### Janeiro a agosto/2026 (26/11/2026)

- **Teste em lote:** `Etl.gs › testarHistoricoPendentes()` roda o teste em memória para os meses de
  `FONTES_HISTORICO_2026_` que ainda não estão na CFG_FONTES (≈ 80–110 s por mês, nada gravado) e fecha com um resumo.
- **1ª rodada (25/11):** 0 erros, mas 2 números errados na conferência com a Baseline:
  - **Ofensor (Ocasionado por Mudança):** jan–mai dava igual ao total de Críticos e jun–ago dava 0 — a coluna muda de
    lugar ao longo do ano (QA, RNC e Ponto de Atenção entraram antes dela). `Código.gs › _lerIcSev3ComoRegistroInc_`
    agora acha **Origem** e **Ocasionado por Mudança** pelo cabeçalho da linha 1 (padrão O e R, como em set–nov).
  - **Requisições:** fev e abr davam 0 — a linha do Total da aba CÁLCULOS REQ muda com o número de dias do mês (fev na
    31, mar na 34). `obterDadosRequisicoes` agora procura "Total" na col. B (B3:B45; padrão linha 34).
  - **Detalhamento:** a col. D da IC + SEV 3 é "IM Responsável" até set/2026; `Detalhamento.gs › _detLerDaily_` só usa a
    col. D como serviço quando o cabeçalho é "Serviço…" (senão fica vazio, em vez de mostrar o nome do IM).
- **Rodada final (26/11, 08:58–09:11): 0 erros em jan–ago.**

  | Mês | Críticos | SEV 3 | Ofensor | Requisições | Alertas | Changes |
  |---|---|---|---|---|---|---|
  | ago | 51 | 37 | 6 | 78 | 1.305 | 159 |
  | jul | 43 | 33 | 2 | 57 | 1.185 | 207 |
  | jun | 42 | 12 | 2 | 105 | 914 | 175 |
  | mai | 37 | 21 | 7 | 120 | | |
  | abr | 38 | 26 | 3 | 76 | | |
  | mar | 45 | 28 | 9 | 83 | | |
  | fev | 29 | 24 | 3 | 117 | | |
  | jan | 30 | 13 | 1 | 216 | | |

  Baseline (jan–mai): Críticos 30/29/45/38/37 e SEV 3 13/24/28/26/21 batem (mar: 27 na Baseline); Requisições
  216/117/83/76/120 batem; 80x20 N1/N2 batem.
- **OURO_INDICADORES acumulava linhas (corrigido em 26/11/2026, antes de incluir os meses):** a aba tinha 609.737 linhas
  para só 4 chaves (set, out, nov, todos). O Sheets grava "2026-11" como data (01/11/2026) e
  `_gravarIndicadoresMatriz_` comparava `String(célula)` com "2026-11", então nunca achava o mês antigo: cada recálculo
  de novembro **acrescentava** ~200 linhas em vez de trocar, e cada rodada lia e regravava a aba inteira (rodadas de
  400–1.500 s; a das 03:37 deu ERRO aos 1.505 s). Com mais 8 meses passaria do limite de 10 milhões de células.
  Agora a função reescreve a aba inteira a partir dos pacotes de todos os meses (sem ler o que já está lá), grava o mês
  como texto, limpa a formatação (os números apareciam como data, ex.: 05/07/1901) e apaga as linhas que sobram na
  grade. 1ª rodada com a correção (09:27): 240 s, aba com 883 linhas (~195 por mês + 100 de folga).
- **No máximo 3 meses novos por rodada:** `ETL_MAX_MESES_NOVOS = 3` — mês FECHADO sem pacote além disso fica para a
  rodada seguinte (registrado na mensagem do LOG_EXECUCOES); o "Todos os dados" mostra aviso para o mês pendente.
- **Inclusão:** linhas 5–12 da CFG_FONTES (2026-08 … 2026-01, FECHADO, base de alertas `10B8q4gV…`, observação com a data
  do teste). Como setembro foi gravado antes da correção do Detalhamento, `Etl.gs › reprocessarHistorico2026()` força o
  recálculo dos meses de `FONTES_HISTORICO_2026_` que já têm pacote na Matriz (os novos o gatilho calcula sozinho).
- **Situação (26/11, 09:44):** CFG_FONTES com jan–nov. `reprocessarHistorico2026` (09:34, 490 s, OK): jan, fev, mar
  (novos), set (forçado, Detalhamento) e nov; abr–ago ficaram para as próximas rodadas do gatilho (3 por rodada).
  Gatilho das 09:47: abr, mai e jun (150–210 s cada); jul e ago na rodada seguinte. Correções publicadas na
  **versão 41** (09:47).
- **Segundo gatilho de outra conta:** além do gatilho das :x2:27 / :x7:27, há um `atualizarCachePainel` nos minutos
  :x3:25 / :x8:25 de uma conta **sem acesso à Matriz** ("Você não tem permissão…"). Ele cai no `FONTES_POR_MES` do
  Config (só out/nov), recalcula novembro, grava o cache do painel e termina em "Falha". Precisa ser removido pelo dono
  (Acionadores, conta de quem o criou) ou essa conta precisa de acesso à Matriz.
- O gatilho roda o código **salvo** no editor (não a versão publicada), então as correções acima já valem para o ETL.
  A versão publicada só importa para o que o painel calcula ao vivo (sem cache).

### Ajustes pedidos na validação (26/11/2026)

- **Faixa "Conferência" retirada** do fim das páginas Incidentes Críticos e SEV 3 ("x caso(s) em que a Daily e o
  RegistroINC não batem… · Ver casos · Ver tratados"): `DetalhamentoTela.html` não monta mais essa seção. Os casos
  continuam calculados (`detDados.conferencia`) e aparecem no log de `testarDetalhamento()`.
- **Círculo "N" do topo retirado** (`Index.html`): era um enfeite fixo (avatar com a letra N, sem clique nem função),
  junto com o traço separador antes dele.
- **Situação:** salvo no editor (hashes iguais a esta pasta) e conferido no `/dev` (topo sem o "N"; Incidentes Críticos
  termina no card Histórico, que já mostra jun–nov). **Publicado na versão 42** (26/11 10:33); no `/exec` o topo já
  aparece sem o "N".

### Conferência com o Book Executivo NCC (26/11/2026)

- **`Etl.gs › compararComBook()`** (salvo no editor, roda pelo editor): para cada mês que está no Book e na Matriz,
  compara o número do painel (pacote da OURO_PACOTES) com a planilha Book Executivo NCC
  (`1B5gJzAjjHkjUUOvIvOKFoCaSSs2QomYJigaKReep0vo`) e grava a aba **CONF_BOOK** da Matriz (Mês | Página | Indicador |
  Painel | Book | Situação). Só lê o Book. Abas comparadas: NCC_IC, NCC_SEV3, NCC_8020, NCC_TT_8020_SemMassiva, NCC_GA,
  NCC_GA_Alerta_IE, NCC_Changes, NCC_TT_REQ, NCC_IC_ECAB, NCC_IC_Origem, NCC_SEV3_Origem, NCC_IC_CHG_SLA,
  NCC_Indicadores (Resolução/Resposta P1–P5) e NCC_CSAT_3Meses.
- **1ª rodada (13:06), jan–out/2026:** 80x20 (total, N1, N2, retenção) bate em todos os meses; IC bate em todos menos
  setembro. Diferenças por causa:
  - **Book fechado antes do fim do mês (set):** IC 60 x 62 e SEV 3 20 x 23 — a Daily tem exatamente 1 SEV 0, 1 SEV 1 e
    3 SEV 3 em 30/09. O Book foi lançado com dados até 29/09.
  - **Changes (todo mês, −1 a −3; set 150 x 189):** o painel lê a tabela por dia (A:B) da CALCULOS SM; o Book usa o
    "Total geral" da tabela Violado? (G:H). Em set a tabela por dia parou em 24/09 (150) e a Violado? tem 189.
  - **Gestão de Alertas:** o Book usa fontes diferentes conforme o mês (jan: alertas 1.257 = cenários de War Room do
    painel; set: 2.017, mas a aba da Daily parou em 23/09 = 1.502; jul/ago bem acima da Daily). Out: Gestão 1.768 no
    Book x 1.867 no painel (1.867 ÷ 1.878 = 99,41%, o SLA do próprio Book → provável inversão de dígitos no Book).
  - **C-SAT:** o painel não tem C-SAT antes de out/2026 (base só cobre desde out); o Book tem mar–set.
  - **Diferenças de 1 em origem (Tecnologia/Negócio/Indefinido), ECAB de mai (23 x 24) e Requisições de set (93 x 95,
    o Book usa as aprovadas).**
  - **Arredondamento:** o Book às vezes lança % com 1 casa (89,90% x 89,92%) ou digita (90,60% x 90,65% em set).
- **Decisão (26/11):** o painel **segue o Book**, mesmo onde o Book diverge da planilha de origem.
- **Como ficou (`Etl.gs`):**
  - `_aplicarBook_(mes, dados)` troca, no pacote de cada mês lançado no Book, os totais, as séries diárias (NCC_IC_Diario
    desde mai, NCC_SEV3_Diario, NCC_GA_Diario), as origens, o ofensor, os SLAs (com o % exato do Book), 80x20 com e sem
    massivas, Gestão de Alertas (alertas, gestão, impacto evitado, promovidos), Changes, Requisições (volume = aprovadas),
    ECABs, Resolução/Resposta P1–P5, C-SAT (com as notas da NCC_CSAT_Nota), tempo de acionamento (Geral e SEV 3) e
    Priorizações. Os cards de IC usam `totais` do Book (a série diária do Book nem sempre fecha com o total).
  - O ETL chama `_aplicarBook_` depois de calcular cada mês (mês fora do Book não muda).
  - `aplicarBookNosPacotes()` aplica nos pacotes já gravados, sem reler as planilhas, e refaz o "Todos os dados" —
    rodar depois de lançar ou corrigir um mês no Book.
  - `compararComBookAplicado()` é o ensaio (aplica em memória e compara, sem gravar pacote).
  - `JS.html`: `somarCriticos` e os % de SLA de IC/SEV 3 usam `totais` / `percentual` quando existem; `Meses.gs`
    soma `totais` na seleção de vários meses.
  - `Código.gs › obterDadosChange`: volume = "Total geral" da tabela Violado? (G:H), como no Book (vale para nov).
- **Resultado:** `aplicarBookNosPacotes` (13:25) e `compararComBook` (13:26): **454 de 454 ok** em jan–out. No `/dev`,
  set/2026: IC 60 (39/21), SEV 3 20, Alertas 2.017, Requisições 95, Changes 189.
- **Limite:** as listas dos modais continuam vindo da planilha de origem (ex.: set tem 62 ICs na lista e 60 no card).
- **Publicado na versão 43** (13:28). No `/exec`, jun/2026: IC 42 (26/16), igual ao Book (antes a soma diária dava 41).

### Total de Massivas do 80x20: massiva = 2 ou mais filhos (26/11/2026)

- **Pedido:** nov/2026 deve mostrar N1 139 massivas / 1.368 relacionados e N2 44 / 446. O painel mostrava 240 / 1.466 e
  58 / 459 (contava como massiva qualquer chamado com 1 filho ou mais).
- **Regra informada:** sem massivas = `inc_child_incidents` 0, 1 ou em branco **e** `inc_parent_incident` em branco.
  Com massivas = a BASE 80X20 inteira.
- **Teste (`Etl.gs › testarRegrasMassivas()`, só leitura, BASE 80X20 de nov com 6.840 linhas):**
  - filhos ≥ 1 (regra antiga): N1 240 / 1.466 · N2 58 / 459
  - **filhos ≥ 2: N1 137 / 1.363 · N2 43 / 444** ← a regra
  - filhos (pai preenchido) por nível do filho: N1 1.470 · N2 458
  - A diferença para 139 / 1.368 e 44 / 446 parece ser a data da base (carga até 25/11).
- **Mudança:** `Código.gs › _lerBase8020_` conta massiva só com col. R ≥ 2 (relacionados = soma da col. R, nível do pai
  pela col. S). Subtítulo do card: "Chamados com 2 ou mais incidentes filhos ligados a eles" (`Page_80x20.html`).
- **Situação:** publicado na versão 44 (13:44); `executarEtlAgora` (13:40) recalculou novembro e o painel mostra
  N1 137 / N2 43.
  Out/2026 continua com o valor lançado à mão na CFG_FONTES (158/1918 e 59/813); jan–set guardam a regra antiga até
  serem recalculados.

### MTTR, C-SAT pelas bases novas e mês de abertura (26/11/2026)

- **MTTR:** só SEV 0 e SEV 1 (`Código.gs`, laço dos IC: Definição do INC → Fim do Impacto). Para SEV 3 o campo fica
  `null`. O Book Executivo e o memorial não têm MTTR de nenhuma severidade. Se quiserem SEV 3, dá para calcular: a Daily
  tem "Fim do Impacto" (col. I) também nas linhas de SEV 3.
- **C-SAT — bases novas (Juliana):** exportações CSV da plataforma da Central de Experiência TI - NCC, desde 28/10/2026:
  `pesquisas-<período>.csv` (mesmas colunas da Enquete Malasia, protocolo `#C-0179`, datas dd/MM/aaaa) e
  `conversas-<período>.csv` (Protocolo `179`, Setor, Motivo Fechamento — "Teste NCC" fica de fora).
  - `Csat.gs`: `configurarPastaCsatExportacoes()` cria a pasta "Daily NCC - Exportações C-SAT" (propriedade
    `CSAT_PASTA_EXPORTACOES`); `lerEnquetesNovasCsat_()` lê todos os CSVs da pasta (protocolo repetido → vale o arquivo
    atualizado por último); `obterDadosCsat` usa a base nova desde 28/10 e a antiga (Enquete Malasia + BASE MALASIA) antes.
  - Teste local com os CSVs de 28/10–26/11: **nov/2026 = 27 enviadas, 7 respondidas, 6 promotores → C-SAT 85,71%,
    Response Rate 25,93%** (sem "Teste NCC"; com eles daria 31 / 8 / 7 = 87,50%).
  - Pasta criada em 26/11 (14:26, depois da autorização do Drive):
    https://drive.google.com/drive/folders/1wjIQ0TdHIQdE0naSwjwodrg8PYIf6CCO — compartilhar (leitura) com quem usa o
    painel. CSVs de 28/10–26/11 subidos; `executarEtlAgora` (14:29) recalculou novembro e o `/dev` mostra C-SAT 85,7%
    (6 ÷ 7), Response Rate 25,9%, 27 enviadas, 7 respondidas (período 04/11 a 25/11).
- **Mês de abertura:** `Config.gs › mesPadrao_` agora é o **mês atual** (antes, o último mês fechado). Textos do FAQ e
  do guia ajustados. **Publicado na versão 45** (14:35); no `/exec`, abre em Novembro/2026 e o C-SAT mostra 85,7%.

### Seção "Histórico 2026" e massivas de jan–set (27/11/2026)

- **Massivas (regra confirmada):** com massivas = a BASE 80X20 inteira; sem massivas = `inc_child_incidents` 0, 1 ou
  vazio e `inc_parent_incident` vazio. O card "Total de Massivas" conta os pais com 2+ filhos (v44).
  - `Etl.gs › recalcularMassivasHistorico()` reaplica a regra nos pacotes gravados relendo só a BASE 80X20 de cada mês
    (out/2026 fica com o valor lançado à mão na CFG_FONTES).
  - **Achado:** até jun/2026 a BASE 80X20 não tem as colunas `inc_parent_incident` / `inc_child_incidents`; o código
    caía na col. R ("Oferta de Serviço (R)") e mostrava 3.289 / 13.156 em jan. Agora `_lerBase8020_` marca
    `massivas.semColunas` e o card mostra "--" nesses meses.
  - Resultado (10:20): jan–jun sem dado · jul N1 115 / 7.130, N2 77 / 702 · ago 94 / 1.679 e 94 / 1.469 · set 109 / 1.625
    e 72 / 1.271 · out mantido (158 / 1.918 e 59 / 813) · nov 142 / 1.422 e 45 / 468 (base de 27/11).
- **Histórico 2026 (item 1 do pedido, gráficos mensais no fim das páginas):**
  - `Etl.gs › _montarHistorico_(porMes)` monta a série mensal (mesmas regras dos cards; meses do Book já com os números
    do Book) e o ETL guarda em todos os pacotes (`pacote.historico`); `_regravarPacotes_` faz o mesmo ao regravar
    (usado por `aplicarBookNosPacotes` e `recalcularMassivasHistorico`). `Cache.gs`: a seleção de vários meses leva o
    histórico junto.
  - `JS.html › desenharHistorico2026()` desenha, no fim de cada página (`data-historico` em `Index.html` e
    `Page_ResultadosGerais.html`): Resultados Gerais (incidentes SEV 0/1/3 e 80x20 N1/N2), Incidentes Críticos, SEV 3,
    Alertas, ECABs, Requisições, Changes, 80x20 com e sem massivas, tempo de acionamento, Priorizações, C-SAT (colunas
    por mês, com SLA/retenção/C-SAT na caixinha) e Resposta e Resoluções (tabela P1–P5 por mês).
  - Sem pacote (carga ao vivo) a seção some.
  - Conferido no `/dev`: Resultados Gerais (jan 12.817 … out 9.456 no 80x20) e a tabela de Resposta e Resoluções.
  - **Publicado na versão 46** (27/11 10:24); no `/exec` a seção aparece no fim de Resultados Gerais.

### Segundo gatilho (conta sem acesso à Matriz) neutralizado (27/11/2026)

- **Acionadores do projeto:** 3 gatilhos, todos de "Outro usuário" (nenhum da conta do Victor): `atualizarCachePainel`
  nos minutos :x2/:x7 (o bom, 2% de erro), `atualizarCachePainel` nos minutos :x3/:x8 (35% de erro) e
  `converterBasesCsat` às 6h.
- **O problema:** o de :x3/:x8 é da conta **governancacentralexp@natura.net**, que não abre a Matriz. Ele caía no
  `FONTES_POR_MES` do Config e regravava o cache de nov e do "Todos os dados" sem o Book, sem jan–set e sem o
  histórico — o painel alternava entre a versão certa e a errada a cada 5 min.
- **Correção (`Etl.gs › executarEtl`):** sem acesso à Matriz, a rodada para no início, não calcula nem grava o cache e
  registra a conta do gatilho. Conferido na rodada das 13:48:25: "[ETL] sem acesso à Matriz (conta do gatilho:
  governancacentralexp@natura.net) — rodada ignorada, cache não alterado" (0,4 s; status "Falha" por causa do aviso de
  permissão no fim). Vale sem publicar (o gatilho roda o código salvo).
- **Para remover de vez:** quem usa a conta governancacentralexp@natura.net abre o projeto › Acionadores e apaga o
  `atualizarCachePainel` dela (ou essa conta recebe acesso à Matriz).

### Semanas de domingo a sábado (02/12/2026)

- **Pedido:** as barrinhas dos cards de Resultados Gerais mostravam 6 semanas em nov/2026, porque a semana ia de segunda a
  domingo e o dia 1 (domingo) virava uma semana sozinha. Agora todas as semanas do painel vão de **domingo a sábado**,
  recortadas ao mês: nov/2026 = 01–07, 08–14, 15–21, 22–28 e 29–30 (5 barras); out/2026 = 01–03 ... 25–31.
- **Onde mudou:**
  - `JS.html › agruparSemanas` (barrinhas dos cards Incidentes Críticos, SEV 3, Alertas, Requisições e Changes). A dica
    diz "dom a sáb". "Parcial" agora olha o período recortado ao mês (29–30/11 não fica parcial em dezembro só porque a
    semana de calendário vai até 05/12).
  - `JS.html › diasNaGranularidade` (botão "Semana" do topo, todos os gráficos por dia).
  - `Csat.gs › obterDadosCsat` (Response Rate por Semana do C-SAT, calculado no servidor). O número da semana agora é a
    posição dela no mês (22–28/11 = Semana 4), não a ordem entre as semanas com envio.
  - Textos: botão Semana, ajuda das barrinhas (`Index.html`), guia de Resultados Gerais (`JS.html`), subtítulo do
    gráfico do C-SAT (`Page_Csat.html`). `Etl.gs › ETL_VERSAO_REGRAS` = 3.
- **Editor:** os 6 arquivos estavam iguais (hash) à cópia de 27/11; só os trechos alterados foram aplicados e, depois de
  salvar, os hashes no editor bateram com esta pasta.
- **Conferido no `/dev` (nov/2026):** 5 barras em todos os cards; 1ª barra "Semana 1 · 01/11 a 07/11 · dom a sáb · 12
  incidentes críticos"; botão Semana em Incidentes Críticos: 12 + 16 + 6 + 12 + 1 = 47.
- **C-SAT de out e nov:** vem do pacote gravado no cache (meses fechados não são recalculados sozinhos).
  **Reprocessados em 02/12 16:34–16:38** (`executarEtl(true, ["2026-10", "2026-11"])` por uma função temporária no
  editor, apagada depois; out 81 s, nov 90 s, resultado OK). No `/exec`, out/2026 mostra Sem 1 (01/10 a 03/10) até
  Sem 5 (25/10 a 31/10).

### Clique na barrinha semanal abre só a semana (02/12/2026)

- **Antes:** clicar numa barrinha dos cards de Resultados Gerais abria o modal do card com o mês inteiro (o clique
  subia para o card).
- **Agora:** a coluna da semana (a barra e o espaço acima dela, para semanas pequenas de 2–3 px) abre o mesmo modal só
  com os registros da semana: título "… — Semana 1 (01/11 a 07/11)" e subtítulo "Só a semana clicada, pela coluna X".
  Clicar no resto do card continua abrindo o mês inteiro. A dica da barra ganhou "Clique para ver os registros da semana".
- **Como (`JS.html`):** `MODAL_DO_GRAFICO` (antes `MODAL_DA_SPARKLINE`) liga cada barrinha ao modal e à coluna de data (incidentes = Data,
  alertas = 1ª coluna, requisições = Aberto, changes = Término real, as mesmas datas das séries das barrinhas);
  `abrirModalSemana` guarda a semana e chama `abrirModal`; `exibirModal` → `recortarModalNaSemana` filtra as linhas (vale
  também para Changes e Requisições, que chegam depois do servidor). `fecharModal` e qualquer outro `abrirModal` limpam
  a semana. Sem a coluna de data, o modal avisa e mostra o período todo.
- **Conferido no `/dev`:** nov/2026, semana 1: Incidentes Críticos 12, SEV 3 6, Alertas 7 dias (01–07/11),
  Requisições 16, Changes 34; Changes semana 4 = 23 e semana 5 = 4 (clicando acima da barra); out/2026 Changes semana 1
  (01–03/10) = 18. Todos iguais ao número da dica da barra.
- **Limite (resolvido em 02/12/2026):** a tabela de Changes vinha da BASE SMs inteira, cortada nas 3000 primeiras de
  3964 linhas. Agora o servidor já manda só o mês do filtro (ver "Modal de Changes só com o mês do filtro").

### Clique numa coluna de tempo abre só aquele período, no dash inteiro (02/12/2026)

- **Regra:** todo gráfico com eixo de tempo abre o modal recortado no período da coluna clicada (dia, semana ou mês,
  conforme os botões Dia/Semana/Mês do topo). O título ganha "— Dia 04/11", "— Semana de 15/11 a 21/11" etc., o subtítulo
  diz "Só o dia/a semana/o mês clicado, pela coluna X" e a dica da coluna termina em "Clique para ver os registros …".
  Clicar no card (fora do gráfico) continua abrindo o período todo.
- **Gráficos ligados (`MODAL_DO_GRAFICO` em `JS.html`):** barrinhas dos cards de Resultados Gerais; Incidentes Críticos
  por dia; SEV 3 por dia; ECABs por dia (coluna de data da ECAB configurada em `dadosEcabCache.colunaData`);
  Requisições por dia (Aberto); Changes por dia/semana (gráfico de linha: clique no ponto; Término real); Gestão de
  Alertas por dia (Data); 80x20 N1 x N2 por dia (Dia); C-SAT Response Rate por Semana (Enviado em).
- **Ficaram de fora de propósito:** Histórico 2026 (colunas mensais com números do Book, sem tabela por registro por
  trás) e gráficos por categoria (pizza de origem, severidade, grupo, serviço), que não têm período.
- **Como:** `renderizarColunasDiarias`/`renderizarColunasDiariasEmpilhadas` guardam `periodosGrafico[id]` a partir do
  rótulo da coluna (`periodoDoItem`: "dd/MM", "dd/MM a dd/MM" ou "Nov/2026"); o clique chama `abrirModalPeriodo`, que
  usa o mesmo recorte de `recortarModalNaSemana` das barrinhas. A data de cada linha sai de `dataDaCelulaSemana`
  (aaaa-mm-dd, dd/MM[/aaaa], "1-nov." e dd/MM no meio do texto).
- **Tabela de Alertas (card "Total de Alertas"):** em vez de só Data e Total, uma linha por dia com
  Data (com dia da semana), Alertas, Gestão, Assertividade, Dia, Noite, Sem turno no Registro e Sem gestão, mais a
  linha Total. Alertas e Gestão vêm da aba Gestão de Alertas da Daily; Dia x Noite na proporção do Registro de Gestão de
  Alertas. Colunas que ficam todas vazias somem sozinhas.
- **Conferido no `/dev` (nov/2026, Semana):** Alertas total 1.608 = card (Gestão 1.602, 99,6%, Dia 854, Noite 754,
  6 sem gestão); Incidentes dia 04/11 = 4 e semana 15–21/11 = 6; ECABs semana 01–07/11 = 3; Requisições semana
  08–14/11 = 9; Changes ponto 08–14/11 = 30; Gestão de Alertas semana 15–21/11 = 7 dias somando 319; 80x20 semana
  29–30/11 = 193 + 654 = 847; C-SAT semana 1 = 2 enquetes; card Total Crítico ainda abre os 47 do mês.

### Sem gráfico por pessoa nos modais (02/12/2026)

- **Antes:** os gráficos automáticos do modal ("Veja de outras formas") viravam "Por <coluna>" para qualquer coluna de
  texto com poucos valores, e por isso aparecia, por exemplo, "Por atribuído a" em Requisições (ranking de analistas).
- **Agora:** coluna com nome de pessoa não vira gráfico (`colunaDePessoaModal` em `JS.html`): Atribuído a, Responsável,
  Analista, Solicitante, Aberto/Criado/Resolvido/Fechado/Encerrado por, Usuário, Colaborador, Aprovador, Executor,
  Técnico, Atendente, Operador (e os nomes em inglês). Grupo, fila e equipe continuam valendo ("Grupo de atribuição",
  "Grupo responsável"). A coluna continua na tabela; só o gráfico some.
- **Conferido no `/dev`:** Requisições (nov/2026) ficou com Tabela, Por dia, Distribuição de Tempo Resolução, Por estado
  e Por fluxo.
- **Grupo de atribuição também saiu (02/12/2026):** `colunaSemGraficoModal` = pessoa ou "Grupo de atribuição"/"Assignment
  group". No modal de Changes (nov/2026) ficaram Tabela, Por dia, Por serviço, Por oferta de serviço e, na vaga que abriu,
  Por código de fechamento (escolha automática).

### Modal de Changes só com o mês do filtro (02/12/2026)

- **Antes:** o modal do card Changes lia a aba BASE SMs inteira (histórico desde 2025, cortado em 3000 linhas), e o
  "Por dia" usava a 1ª coluna de data (Data de início planejada), daí o gráfico com o histórico todo.
- **Agora (`Código.gs` → `obterTabelaDetalhe`, tipos `changes` e `changes_falhas`):** só as linhas com **Término real**
  no mês do filtro, a mesma data do card e das barrinhas. Número (col. A) repetido na base conta uma vez, como o card
  (em nov/2026 a CTASK0040244 estava duas vezes). O subtítulo diz quantas linhas de outros meses ficaram fora e quantas
  repetidas. Sem a coluna Término real, lê tudo e avisa.
- **"Por dia" (`JS.html` → `visoesDoModal`):** nos modais de Changes usa a coluna Término real.
- **Todos os dados (`Meses.gs` → `obterTabelaDetalheMes`):** como cada mês agora vem recortado, a mesma planilha entra
  uma vez por mês (antes entrava só uma vez, porque já trazia tudo).
- **Conferido no `/dev` (nov/2026):** 125 registros = card Total de Changes (3838 linhas de outros meses fora, 1 repetida);
  o "Por dia" bate dia a dia com o gráfico "Changes por Dia" da página (ex.: 12/11 = 6, 19/11 = 12).

### Sem a coluna "Célula" nos modais (02/12/2026)

- **Antes:** os modais da Análise de Tempo (Intervalo entre acionamento e marco zero, MTTR por severidade, turnos etc.)
  mostravam a coluna Célula com o endereço na planilha (C20, G4...).
- **Agora:** `removerColunasVaziasModal` (`JS.html`), por onde passam todos os modais, tira qualquer coluna chamada
  "Célula" (`colunaCelulaModal`, com ou sem acento). Os gráficos "Em barras" usam as colunas Item e Valor e não mudam.
- **Conferido no `/dev` (nov/2026):** Intervalo entre acionamento e marco zero com Indicador, Item e Valor; "Em barras"
  igual (Geral 00:19:30, SEV 0 00:17:30, SEV 1 00:20:00, SEV 3 00:24:00).
- **Não mexido:** o modal War Room x Ação Técnica tem a coluna "Regra" com o critério das colunas da planilha
  (ex.: "W Sim · Y Não"). Ela não se chama Célula e ficou como está.

### Publicação das mudanças de 02/12/2026 (versão 47)

- **Publicado na versão 47** (02/12/2026 16:32), na mesma implantação (o link `/exec` não mudou). Entra tudo das seções
  acima desta data: semanas de domingo a sábado, clique por período no dash inteiro, tabela diária de Alertas, sem
  gráfico por pessoa nem por grupo de atribuição, modal de Changes só com o mês do filtro e sem a coluna Célula.
- **Conferido no `/exec`:** nov/2026 com 5 barrinhas por card (ex.: Alertas "Semana 2 · 08/11 a 14/11 · dom a sáb ·
  465 alertas · Clique para ver os registros da semana"); C-SAT de out/2026 já com as semanas novas.
- **Em aberto:** o C-SAT de nov/2026 mostra 3 enquetes enviadas e nenhuma respondida; não foi investigado.

### "Por origem" dos incidentes: Negócio / Tecnologia / Indefinido por SEV (02/12/2026)

- **Base:** Daily do mês › aba **IC + SEV 3** › coluna **O (Origem)**, a mesma para SEV 0, SEV 1 e SEV 3
  (`Código.gs` → `obterDadosSEV3` e leitura dos SEV 0/1; regra em `_categoriaOrigemInc_`).
- **Antes:** o servidor já convertia a origem dos SEV 0/1 (Sim → Tecnologia, Não → Negócio), mas os SEV 3 chegavam ao
  modal com o texto da planilha ("Sim", "Não - Qualidade", "No - PLCOM"...). O gráfico "Por origem" do modal
  "Incidentes SEV 0, SEV 1 e SEV 3" misturava tudo e juntava o excesso em "Outros (3)".
- **Agora (`JS.html` → `categoriaOrigemModal` + construtor `origemPorSeveridade`):** a mesma regra do servidor no
  navegador: Sim/Sí/Si/S/Tecnologia → **Tecnologia**; Não/No (com ou sem motivo)/N/Negócio → **Negócio**; vazio ou
  outro texto → **Indefinido**. São só três grupos, sem "Outros", com uma barra por severidade (SEV 0, SEV 1, SEV 3). O
  resumo traz os totais e **lista os incidentes Indefinido**, que são os que precisam de ajuste na col. O. Vale para o
  "Por origem" das listas de incidentes, para o modal de SEV 3 por origem e para "Violados por origem".
- **Conferido no `/dev` (nov/2026):** Negócio 41 (53,2%: SEV 0 24, SEV 1 2, SEV 3 15), Tecnologia 33 (42,9%: 9, 11, 13)
  e Indefinido 3 (3,9%), iguais à pizza Origem dos Incidentes. "Outros (3)" eram 2 textos de Não e 1 de Sim
  (Negócio subiu de 39 para 41 e Tecnologia de 32 para 33).
- **Para ajustar na base (nov/2026, Origem vazia ou sem Sim/Não):** INC1238422 (SEV 0), INC1244376 (SEV 3) e
  INC1255876 (SEV 3).
- **Situação:** publicado na **versão 48** (02/12/2026 16:49), na mesma implantação. Conferido no `/exec` de nov/2026: Negócio 41 (SEV 0: 24, SEV 1: 2, SEV 3: 15), Tecnologia 33 (9, 11, 13), Indefinido 3 (INC1238422, INC1244376, INC1255876), 77 registros.

### "Por dia" dos incidentes separado por severidade (03/12/2026)

- **Pedido:** no modal "Incidentes SEV 0, SEV 1 e SEV 3", a visão "Por dia" mostrava uma barra única por dia. Agora
  cada barra é dividida em SEV 0, SEV 1 e SEV 3, nas mesmas cores da tag de severidade da "Tabela"
  (`coresSeveridade`: SEV 0 `#3730a3`, SEV 1 `#0284c7`, SEV 3 `#6366f1`).
- **Como (`JS.html` → construtor `porDia`):** quando a visão traz `colSev` (listas de incidentes: "Por dia" e
  "Violados por dia"), as colunas saem empilhadas (`isStacked`) com legenda no topo. O número em cima de cada barra
  continua sendo o total do dia: ele vem de uma série "Total" zerada e invisível no topo da pilha, cujo valor
  formatado é o total, para a caixinha do mouse mostrar "Total: N" e a quantidade de cada SEV. O resumo ganhou o
  total de cada SEV. Para a pilha, `desenharVisaoModal` usa o total do dia (`r.maior`) na folga do topo do eixo, e
  `ajustarRotulosColunas` conta uma barra por dia. Os outros "Por dia" (Changes, Requisições...) não mudam.
- **Conferido no `/dev` (nov/2026, 79 registros):** SEV 0 34, SEV 1 15, SEV 3 30. Pico em 04/11 com 6. Em 12/11 a
  caixinha mostra Total 6 = 2 + 2 + 2.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Histórico 2026 saiu de Resultados Gerais (03/12/2026)

- **Pedido:** a seção "Histórico 2026" do fim de Resultados Gerais (Incidentes por mês + 80x20 por mês) sai de lá e
  cada gráfico fica na página do seu indicador.
- **80x20 por mês:** é o mesmo gráfico que a página 80x20 já mostra como "80x20 com massivas por mês" (N1/N2 com
  massivas, com expurgos), então só saiu de Resultados Gerais. A página 80x20 continua com ele e com o "sem massivas".
- **Incidentes por mês (SEV 0, SEV 1 e SEV 3 empilhados):** foi para o Histórico 2026 da página Incidentes, nas duas
  visões, ao lado do gráfico de cada uma: "Incidentes Críticos por mês" (SEV 0 e SEV 1) e "SEV 3 por mês"
  (`JS.html` → `HIST_INC_TODOS_` dentro de `HIST_DEF_.incidentes` e `HIST_DEF_.sev3`).
- **Como:** saiu `HIST_DEF_.resultados` (`JS.html`) e o `<div data-historico="resultados">` de
  `Page_ResultadosGerais.html`. O ETL e o pacote não mudam: `painelCache.historico` já trazia tudo.
- **Conferido no `/dev` (nov/2026):** Resultados Gerais termina no card 80x20 e no rodapé. Incidentes Críticos mostra
  "Incidentes Críticos por mês" e "Incidentes por mês (SEV 0, SEV 1 e SEV 3)", de 43 em jan/26 a 79 em nov/26, antes do
  "Onde e o que foi afetado". A página 80x20 continua com os dois gráficos dela (com massivas de 12.817 a 8.541).
  A visão SEV 3 usa a mesma definição e não foi aberta.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Número sempre dentro de cada parte das colunas empilhadas (03/12/2026)

- **Regra (pedido do usuário):** todo gráfico de colunas empilhadas mostra o número dentro de cada parte, mesmo
  quando ela é pequena. Antes, as partes baixas ficavam sem número (ex.: SEV 1 = 13 em jan/26 no Histórico).
- **Colunas em HTML (`JS.html`):**
  - `renderizarColunasDiariasEmpilhadas`: usada no Histórico 2026, no SEV 0 e SEV 1 por dia, no 80x20 por dia e em
    Alertas. Saiu a condição `v / max >= 0.14`, e cada parte ganhou altura mínima de `fonte + 5` px (fonte de 8 a 9
    px, nunca zero). A coluna cresce o necessário (`min-height` = partes × mínimo).
  - `renderizarColunasEmpilhadas` (Evolutivo por Torre): saiu o corte `px >= 13`, com altura mínima de 15 px por parte.
  - `renderizarColunasTiposEmpilhadas` (80x20 com x sem massivas) já mostrava sempre o número e não mudou.
- **"Por dia" do modal de incidentes:** o Google Charts esconde o número de parte pequena ou encostada no total, como
  o 4 de SEV 0 em 09/11. Por isso o construtor `porDia` empilhado passou a desenhar em HTML, com
  `renderizarColunasDiariasEmpilhadas` e legenda própria (`r.html`, que `desenharVisaoModal` chama no lugar do Google
  Charts). As cores continuam as da tag da Tabela, o total do dia fica em cima e a caixinha mostra o total e cada SEV.
- **Conferido no `/dev` (nov/2026):** Histórico de Incidentes (13/11/14/12 do SEV 1 agora aparecem), SEV 0 e SEV 1
  por dia (todos os "1"), modal "Por dia" (todos os dias, inclusive 09/11 = 4 e 30/11 = 2), Evolutivo por Torre (2,
  1, 18, 9 do N2) e 80x20 por dia (1, 4, 7 do N2). Em tela estreita (~770 px), número de 3 dígitos encosta na borda
  da coluna diária, mas continua legível. Alertas por dia e a visão SEV 3 não foram abertas.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Dezembro/2026 no filtro de meses (03/12/2026)

- **Pedido:** o filtro de meses do topo tem que mostrar dezembro. O filtro lista só os meses da aba **CFG_FONTES**
  da Matriz (`Config.gs` → `mesesDisponiveis`) que têm Daily e Cálculos preenchidas. Não é código: faltava a linha.
- **Incluída a linha 13 da CFG_FONTES:** `2026-12`, Situação **ABERTO**.
  - Daily: "12_26.Dezembro - Daily Operacional" (`14CicSbsa__P-2gWUvAdYZYUWYgkz8JN1ASN76e_0xlo`, gid da IC + SEV 3).
  - Cálculos: "Cálculos Book Operacional - Dez/26" (`1z3RvRI8DjHAzUczWvXaQ1oB6ojRTqNvYLYB8uX2cee0`).
  - Análise de tempos: aba **"Dez26 acionamento"**. Nesta planilha a aba de dezembro não tem o "Análise" no nome,
    diferente dos outros meses.
  - Alertas: a mesma base dos outros meses (`10B8q4gV…`).
- **Como entra no painel:** a CFG_FONTES fica até 15 min no cache (`lerFontesMatriz_`), e o ETL de 5 min calcula o mês
  ABERTO e grava o pacote em OURO_PACOTES. Com dezembro na lista, o painel abre em dezembro por padrão
  (`mesPadrao_` = mês atual, regra de 26/11). Novembro segue ABERTO e continua sendo recalculado.
- **Não precisa publicar versão:** é configuração, não código.
- **Conferido (03/12, 10:27):** o pacote de 2026-12 foi gravado pela execução 20261203-101230, sem erros. O `/exec` já
  abre em Dezembro/2026, com dezembro no topo do filtro. Números do dia: 657 interações, 65 alertas, 5 requisições e
  4 changes. Incidentes ficam em 0 porque a aba IC + SEV 3 da Daily de dezembro só tem o cabeçalho, sem nenhum
  incidente lançado.

### Histórico com 12 meses e sem duplicata na página de Incidentes (03/12/2026)

- **Pedido:** histórico sempre com 12 meses. Onde a página tiver duas visões de histórico, sai a menos relevante. Onde
  tiver uma só, ela passa a mostrar 12 meses.
- **Mapa das páginas:** só a página **Incidentes** (visões Críticos e SEV 3) tinha duas visões. Uma era a seção
  Histórico (`JS.html` › `HIST_DEF_.incidentes` / `.sev3`), com SEV separado e o SLA na caixinha. A outra era o card
  "Histórico · Meses do painel (até 6)" no Detalhamento. As outras páginas têm só a seção Histórico.
- **Retirado:** o card do Detalhamento (`DetalhamentoTela.html`, `detCard("Histórico", …)` e a função `detHistorico`),
  que repetia a seção com menos meses e sem a separação por SEV.
- **12 meses:** `desenharHistorico2026` usa sempre os 12 últimos meses do `painelCache.historico`. Hoje são jan/26 a
  dez/26; a partir de jan/27 sai o mês mais antigo. O título passou de "Histórico 2026" para
  "Histórico · últimos 12 meses".
- **Conferido no `/dev` (nov/2026):** Incidentes Críticos mostra "Histórico · últimos 12 meses" de Jan/26 a Dez/26.
  Nas visões Críticos e SEV 3, o Detalhamento termina em "MTTR por serviço", sem o card de 6 meses.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Sem o card "Origens distintas" na visão SEV 3 (03/12/2026)

- **Pedido:** tirar o card "Origens distintas" dos cards do topo da visão SEV 3.
- **Feito:** o card foi removido de `Page_SEV3.html`, e no lugar dele ficou um comentário. A pizza "Origem dos
  Incidentes SEV 3" continua na página e ainda abre o modal `sev3_origens`. O JS continua preenchendo o id
  `sev3-origens` e ignora o elemento que não existe, então não há erro. O `kpis.origensDistintas` do pacote continua
  sendo calculado, mas não aparece na tela.
- **Conferido no `/dev` (nov/2026):** a visão SEV 3 mostra só SLA SEV 3, Total SEV 3, Retroativo e Mediana SEV 3.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Histórico dos 12 meses sempre no fim da página (03/12/2026)

- **Pedido:** todas as visões de histórico de 12 meses ficam no fim da página.
- **Causa:** no `Index.html`, o `<div data-historico>` de cada página já vem depois do conteúdo dela. Mas, em
  Incidentes (Críticos e SEV 3), o Detalhamento "Onde e o que foi afetado" é criado pelo JS
  (`DetalhamentoTela.html` › `detMontarConteineres`) com `appendChild` e ficava **depois** do histórico.
- **Feito:** o Detalhamento agora entra antes do `[data-historico]` (`insertBefore`). Se a página não tiver
  histórico, ele vai para o fim, como antes. Nas outras páginas não há bloco acrescentado depois do histórico.
- **Conferido no `/dev` (nov/2026):** nas visões Incidentes Críticos e SEV 3, a ordem ficou: cards, gráficos,
  Detalhamento e, por último, "Histórico · últimos 12 meses".
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### País de cada linha no modal de "Países afetados" (03/12/2026)

- **Pedido:** no modal aberto pelo card "Países afetados" do Detalhamento, cada linha precisa mostrar o país afetado.
- **Causa:** a tabela já tinha a coluna **País**, mas ela era a 6ª (Incidente, Severidade, Data, Título, Serviço,
  País…) e ficava fora da tela, só aparecendo ao rolar a tabela para o lado.
- **Feito:** em `DetalhamentoTela.html` › `detAbrir`, quando o modal vem dos países (card "Países afetados" ou uma
  barra de "Recebidos por país", cujo rótulo é "País: X"), a coluna País vai para logo depois do Incidente. Os
  modais abertos pelos outros cards e barras mantêm a ordem de antes. As visões "Por dia" e "Por severidade"
  procuram a coluna pelo nome, então não mudam. Um incidente com mais de um país mostra todos ("Brasil, Peru").
- **Conferido no `/dev` (nov/2026):** Países afetados mostra 49 registros com Incidente | País | Severidade…, e o
  filtro de País fica no cabeçalho. "Por dia" continua igual (SEV 0: 34 · SEV 1: 15).
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Sem a coluna QA no Detalhamento dos ECABs (03/12/2026)

- **Pedido:** tirar a coluna QA da tabela "Detalhamento dos ECABs" da página ECABs.
- **Feito:** em `JS.html` › `processarRetornoEcab`, a tabela da página é desenhada sem as colunas cujo cabeçalho
  começa com "QA". O modal dos ECABs já fazia isso. `ecabCabecalhos` e `ecabLinhas` continuam completos, porque
  outras partes do JS usam as colunas pela posição.
- **Conferido no `/dev` (nov/2026):** a tabela mostra Tema da ECAB, Nº da Change, Solicitante, Tipo, Data da ECAB e
  Aprovada?. As 9 linhas de novembro aparecem, e o Histórico segue no fim da página.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Filtro flutuante (03/12/2026)

- **Pedido:** um botão de filtro que acompanha a rolagem, como o do Daily UC4, para filtrar a página inteira.
  Os campos foram escolhidos com o usuário (opção "Mês + período nos gráficos").
- **Por que não recalcula os cards:** cada quadro chega pronto por mês. O servidor lê as planilhas do mês e muitos
  números (SLA, medianas, totais do Book) já vêm calculados nelas. Um "Data de / Data até" que recalculasse
  tudo exigiria mudar os 12 quadros do servidor.
- **O que o botão tem** (`JS.html` › seção "FILTRO FLUTUANTE"; o botão e o painel são montados pelo JS, sem mexer
  no `Index.html`):
  - **Mês/Ano:** o mesmo filtro do topo. Uma seleção de vários meses feita no topo aparece como opção própria.
  - **Agrupar gráficos por** Dia / Semana / Mês: os mesmos botões do topo, sincronizados.
  - **Data de / Data até:** recorta, só no navegador:
    - os gráficos por dia: `diasNaGranularidade` / `linhasNaGranularidade`, antes de agrupar;
    - os modais: `exibirModal`, pela mesma coluna de data do clique nas colunas (`MODAL_DO_GRAFICO`), ou pela
      coluna "Data" nas outras listas. O subtítulo do modal diz o período. Tabela sem coluna de data avisa que o
      período não foi aplicado;
    - a tabela "Detalhamento dos ECABs": `desenharTabelaEcab`;
    - o "Onde e o que foi afetado" (`DetalhamentoTela.html` › `detRenderizar`), pela data de abertura.
  - Os **cards e os gráficos do mês** (pizzas, rankings, SLA, medianas) e o **Histórico** continuam com o mês
    inteiro. O próprio filtro avisa isso.
  - Só valem datas dentro dos meses escolhidos. Enquanto o ano é digitado, o campo já muda (ano 0002…) e é
    ignorado; ao sair do campo com data fora, aparece um aviso. O campo em uso não é reescrito.
  - **Limpar filtros:** tira o período e volta para Dia. **Ver mês mais recente:** troca para o último mês do
    filtro.
  - Com o período ativo, aparecem um selo "Período: dd/mm/aaaa a dd/mm/aaaa" ao lado do botão e uma bolinha no
    botão. A bolinha também aparece com Semana ou Mês.
  - Trocar o mês tira o período (`trocarMesPainel`). O botão some no Modo Apresentação (`.modo-tv`).
- **Conferido no `/dev` (nov/2026), período de 10/11 a 16/11:**
  - Incidentes Críticos por dia mostra só 10/11 a 16/11 (11 incidentes).
  - "Onde e o que foi afetado" mostra "período 10/11/2026 a 16/11/2026 · 11 incidente(s)".
  - O modal Países afetados mostra 11 registros, com o período no subtítulo.
  - A tabela de ECABs mostra 2 linhas (11/11 e 12/11).
  - Limpar filtros volta às 9 linhas, e Ver mês mais recente vai para Dezembro/2026.
  - Não foram abertas, com o período ativo: Alertas, Requisições, Changes e 80x20 (usam as mesmas funções de dia)
    nem o C-SAT, cujo gráfico de semanas não é recortado.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Tempo (hh:mm:ss) dentro das barras do Histórico da Análise de Tempo (03/12/2026)

- **Pedido:** no "Tempo de acionamento por mês (geral)", mostrar o tempo dentro da barra, e não os minutos
  (26, 18, 15…).
- **O que mudou (`JS.html`):**
  - `renderizarColunasDiariasEmpilhadas` ganhou um 5º parâmetro opcional, `formatar`. Ele define como escrever o
    número dentro da parte, o total em cima e a caixinha do mouse. Sem ele, continua `formatarNumero`.
  - `HIST_DEF_.analisetempo` passou a usar `formatar: minutosEmHms`. A função nova `minutosEmHms` converte
    minutos em "hh:mm:ss". O valor agora vai sem arredondar (`r.tempo.minutos`), para o texto bater com a
    planilha. A altura continua proporcional ao tempo.
  - `desenharHistorico2026` repassa `d.formatar`. Os outros históricos não mudaram.
- **Conferido no `/dev`:** jan/26 a dez/26 mostram 00:25:30, 00:18:00, 00:14:30, 00:19:16, 00:24:00, 00:23:00,
  00:23:11, 00:22:12, 00:22:00, 00:20:00, 00:19:30 e 00:13:00, dentro e em cima das barras.
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Histórico do 80x20 acompanha o botão Com/Sem massivas (03/12/2026)

- **Antes:** o fim da página 80x20 mostrava os dois históricos lado a lado ("com massivas" e "sem massivas"),
  qualquer que fosse a visão escolhida no topo.
- **Agora (`JS.html`):** cada gráfico de `HIST_DEF_.p8020` tem `visao: "com"` ou `"sem"`. `desenharHistorico2026`
  só desenha o da visão atual (`visao8020`) e o mostra na largura toda. `trocarVisao8020` redesenha o histórico ao
  trocar de visão. Os outros históricos, que não têm `visao`, não mudam.
- **Conferido no `/dev` (nov/2026):**
  - Com massivas: só "80x20 com massivas por mês". Nov/26 = 8.541 (7.107 + 1.434).
  - Sem massivas: só "80x20 sem massivas por mês". Nov/26 = 5.713 (5.095 + 618).
- **Situação:** publicado na **versão 49** (03/12/2026 13:14).

### Publicação das mudanças de 03/12/2026 (versão 49)

- **Publicado na versão 49** (03/12/2026 13:14), na mesma implantação (o link `/exec` não mudou).
- **O que entra:** tudo das seções de 03/12/2026 acima:
  - Histórico com 12 meses, sempre no fim da página e sem duplicata;
  - sem o card "Origens distintas" no SEV 3;
  - país de cada linha no modal Países afetados;
  - sem a coluna QA nos ECABs;
  - filtro flutuante;
  - tempo hh:mm:ss no histórico da Análise de Tempo;
  - histórico do 80x20 pela visão Com/Sem massivas.
- **Conferido no `/exec` (nov/2026):** o botão do filtro flutuante aparece, e o 80x20 com massivas mostra só
  "80x20 com massivas por mês" no histórico.

### Filtro flutuante: Mês/Ano com seleção múltipla (03/12/2026)

- **Antes:** o Mês/Ano do filtro flutuante era uma lista em que só dava para escolher um mês, "Todos os dados" ou a
  seleção que já estava em uso (ex.: "Novembro/2026 a Dezembro/2026 (2 meses)").
- **Agora (`JS.html` › seção FILTRO FLUTUANTE):** caixas de seleção, uma por mês, com o mais recente em cima. É o mesmo
  filtro de meses do topo.
  - **Todos** marca todos os meses (equivale a "Todos os dados"); **Nenhum** desmarca tudo.
  - **Aplicar meses** (`ffAplicarMeses`) troca o painel para os meses marcados (`chaveDaSelecao` → `trocarMesPainel`).
    Sem nenhum mês marcado, aparece "Marque pelo menos um mês.".
  - **só este** (aparece ao passar o mouse na linha, `ffSoEsteMes`) mostra só aquele mês e fecha o painel.
  - As caixas só são refeitas ao abrir o painel ou quando o mês do painel muda. Trocar Dia/Semana no meio não perde
    o que foi marcado e ainda não aplicado.
- **Conferido no `/dev`:**
  - Marcando Outubro, Novembro e Dezembro/2026 e aplicando, o topo mostra "Outubro/2026 a Dezembro/2026 (3 meses)",
    o painel carrega e o botão Mês fica liberado.
  - Com Nenhum + Aplicar, aparece o aviso.
  - "só este" em Novembro/2026 volta para nov (Incidentes Críticos = 49).
- **Situação:** publicado na **versão 50** (03/12/2026 13:28).

### Publicação da seleção múltipla de meses (versão 50)

- **Publicado na versão 50** (03/12/2026 13:28), na mesma implantação (o link `/exec` não mudou). Entra o Mês/Ano
  com seleção múltipla no filtro flutuante.
- **Conferido no `/exec` (nov/2026):** o filtro flutuante abre com as caixas de seleção dos meses (Novembro/2026
  marcado) e os botões Todos, Nenhum e Aplicar meses.

### Pendências do card CDES-3927: ECAB por oferta, time responsável e "Book" (04/12/2026)

- **ECABs por Oferta de Serviço** (nova seção da página ECABs, depois de "ECAB por Tipo"):
  - `Código.gs › _ofertasEcab_`: a oferta de cada linha da aba ECABs vem, nesta ordem, (1) da coluna cujo cabeçalho
    tem "Oferta" (achada pelo nome, em qualquer posição da tabela), (2) da BASE SMs da Cálculos do mês pelo nº da change
    (`_ofertaPorChangeBaseSms_`: coluna com "CHG…" → coluna "Oferta de serviço"; só tem as changes da Torre Técnica) ou
    (3) "Sem oferta". `obterDadosEcab` devolve `ofertaLinhas` (uma por linha, junto com `linhas`) e `ofertaFonte`
    (`coluna`, `daAba`, `daBase`, `sem`).
  - A tabela da aba ECABs agora termina também num cabeçalho repetido: se o time escrever "Oferta de Serviço" na
    coluna H (hoje vazia, separando o consolidado), o "Tipo" do consolidado em I repete o da col. D e fica de fora.
  - `JS.html › desenharEcabOfertas`: conta as ofertas só das linhas do período do filtro flutuante, barras como o
    "Top 5 Ofertas" de Changes (verde; "Sem oferta" por último, em cinza), altura pelo nº de ofertas. Pacote guardado
    antes desta mudança (sem `ofertaLinhas`) mostra "Sem oferta neste pacote".
  - `Meses.gs › mesclarEcab_` junta `ofertaLinhas` (só se todos os meses tiverem) e soma `ofertaFonte`.
  - `ETL_VERSAO_REGRAS` = 4: nov e dez (ABERTOS) são recalculados sozinhos. Jan–out (FECHADOS) só ganham a oferta
    rodando `reprocessarTudo()` — mas a aba ECABs desses meses também não tem a coluna, então sairia quase tudo
    "Sem oferta".
  - **Coluna preenchida (04/12/2026 ~15:45):** criada a coluna H "Oferta de Serviço" na aba ECABs das Dailys de nov e
    dez/2026 (H1 = cabeçalho; o consolidado em I:J não foi mexido). Ofertas tiradas do ServiceNow (`change_request.
    service_offering`, que bate com a BASE SMs nas que ela tem). Nov: SAP Infraestrutura 4, SAP Faturamento 2, PIPF 1,
    Middleware 1, Firewall 1. Dez: SAP Separação 2, PDV 1, SAP Infraestrutura 1, Ferramenta de segurança 1. **Para as
    ECABs novas, quem lança na aba ECABs preenche também a coluna H**; a de jan/2027 precisa nascer com ela.
- **Time responsável no cabeçalho:** `Index.html` ganhou `#timePagina` (linha discreta embaixo do subtítulo) e
  `JS.html` o mapa `TIMES_PAGINA` (página → time) + `TIME_RESPONSAVEL_PADRAO = "Melhoria Contínua NCC"`. O usuário é o
  responsável pelo Daily NCC inteiro (04/12/2026), então todas as páginas mostram "Responsável: Melhoria Contínua NCC";
  para uma página ter outro dono, basta escrever o nome no mapa. `mostrarTimePagina` roda no `mudarPagina` e no
  `iniciar()` (a primeira página também mostra).
- **Sem "Book" nos textos do painel:** rodapé do Histórico ("meses fechados com os números oficiais do fechamento") e
  Detalhamento ("O relatório mensal segue com o top 5."). Os comentários do código e o nome real da planilha
  "Cálculos Book Operacional" continuam.
- **Arquivos:** `Código.gs`, `Meses.gs`, `Etl.gs`, `JS.html`, `Index.html`, `Page_ECABs.html`, `DetalhamentoTela.html`.
- **Situação:** salvo no editor em 04/12/2026 (~15:25); os 7 arquivos no Google bateram por hash com esta pasta.
  O gatilho de 15:27 recalculou nov e dez com as regras v4 (OURO_PACOTES). **Publicado na versão 51** (04/12/2026 15:41),
  na mesma implantação (o link `/exec` não mudou). No `/exec` de nov/2026 o gráfico por oferta aparece igual ao `/dev`.
- **Conferido no `/dev` (nov/2026):** subtítulo "Distribuição dos ECABs por tipo e oferta de serviço"; gráfico por
  oferta com PIPF 1, SAP Faturamento 1 (achadas na BASE SMs) e Sem oferta 7 = as 9 ECABs; subtítulo do gráfico "aba ECABs
  sem coluna de oferta · oferta pela BASE SMs"; a tabela de detalhamento continua com as 9 linhas; o rodapé do Histórico
  diz "números oficiais do fechamento". Antes do recálculo, o pacote antigo mostrou o aviso "Sem oferta neste pacote".
- **Versão 52** (04/12/2026 15:55, mesma implantação): responsável padrão "Melhoria Contínua NCC" (`JS.html`, hash
  ffbcdd46…). Conferido no `/dev` e no `/exec` de nov/2026 depois do gatilho de 15:47, que recalculou nov com a coluna
  H: a linha "Responsável: Melhoria Contínua NCC" aparece na primeira página e nas outras, e o gráfico por oferta mostra
  SAP Infraestrutura 4, SAP Faturamento 2, Firewall 1, Middleware 1 e PIPF 1 (= 9, nenhuma "Sem oferta"), com o subtítulo
  "coluna H da aba ECABs".
- **Quadro oculto (17/12/2026, versão 69):** a coluna H da aba ECABs de dez/2026 estava sem cabeçalho e vazia, e o
  gráfico saiu com 1 oferta pela BASE SMs e 16 "Sem oferta". Foi pedido para tirar o quadro da tela: a base de ofertas
  vai ser montada no ServiceNow (todas as changes, filtradas pelas que tiveram ECAB). `Page_ECABs.html`: a seção ganhou
  `style="display:none"` (o cálculo e o desenho continuam; `desenharEcabOfertas` não desenha em quadro invisível).
  `JS.html`: passo do guia comentado e subtítulo da página "Distribuição dos ECABs por tipo e por dia". Conferido no
  `/dev` e no `/exec` de dez/2026. Para voltar: tirar o `display:none`, descomentar o passo e trocar a fonte da oferta.

### Automação do Baseline NCC - Vol. e SLA (CDES-3926 · 04/12/2026)

- **Planilha:** "Baseline NCC - Vol. e SLA" (`11srikkNlgOIskwc0X1zrgS0tuBqDDaDYE9oHci-oThs`), abas Volumetria (A:AC) e SLA
  (A:W). Até mai/2026 era preenchida à mão.
- **Código:** `apps_script/Baseline.gs`, no projeto do Daily NCC. `atualizarBaselineNcc()` grava uma linha por mês FECHADO
  (CFG_FONTES) a partir de jun/2026, com os números do pacote oficial do mês (Matriz › OURO_PACOTES, já com o Book
  aplicado). A linha nova copia a de cima (formatos e as fórmulas G, M, Z, AB e AC) e troca só os valores. Mês que já
  tem linha não é mexido; `regravarBaselineNcc()` regrava. A data da col. A vai como dia 15 ao meio-dia: no dia 1 à
  meia-noite o mês aparecia um antes ("mai.-26" para junho), por causa do fuso da planilha.
- **Gatilho:** `instalarGatilhoBaseline()` criou um gatilho diário por volta das 7h. A linha do mês entra no primeiro dia
  em que ele estiver FECHADO, antes do Book do 5º dia útil.
- **De → para:**
  - Inc P1–P5 e Resl P1–P5 SN = total de cada prioridade da "Incidentes SLA Resolução".
  - Sol SN = Requisições; 80x20 (N1)/(N2) e 80x20 SN = N1 do 80x20; Atv. Mud. = Changes; SEV3; ICs.
  - **GA** = Qtd. Alertas do Daily (decisão do usuário em 04/12/2026; à mão, fev–mai usavam outra conta).
  - **GA IE / IE** = "Impacto Evitado" da aba NCC_GA do Book Executivo NCC.
  - SLA: Req P4 = % no prazo; Changes = (total − falhas) ÷ total (igual à NCC_Changes do Book); ICs e SEV 3 = % no SLA;
    Resp e Resl P1–P5 = % de cada prioridade (o do Book); 80x20 INCS = N1 ÷ (N1 + N2); sem caso = "-%".
- **Conferência** (`conferirBaselineNcc()`, só lê): jan–mai/2026 à mão x rotina.
  - SLA: fev–abr iguais. Jan e mai diferem só em Changes (a rotina segue o Book: 98,79% e 100%) e Resp P5 de mai
    (97,52% → 98% do Book).
  - Volumetria: diferenças pequenas de Incidentes por prioridade (revisões do Daily depois do preenchimento: ±1 a 3,
    abr −31), SEV3 de mar (27 → 28) e a GA.
- **Gravado em 04/12/2026 16:10:** jun–out/2026 nas duas abas (Volumetria linhas 79–83, SLA 114–118). Datas acertadas
  à mão logo depois (correção do fuso acima). Uma 2ª rodada não duplicou nada ("jaEstavam": jun–out).

### 80x20: sobra de fórmulas e Evolutivo por Torre (10/12/2026)

- **Total inflado (7.872):** a planilha de dezembro veio com fórmulas arrastadas muito abaixo dos dados; linha vazia com
  fórmula contava como "Outros" / N2. `apps_script_80x20/Carga8020.gs › gravarBase_` agora limpa as colunas de fórmula
  até a última linha com conteúdo. Salvo no projeto "80x20 - carga automática".
- **Evolutivo por Torre (`JS.html`):** colunas da maior para a menor, sem a coluna "Outros" (continua no total, no % N1
  e na tabela). Conferido no `/dev` (dez: 1.929 chamados, N1 75,0%). Publicado na versão 53.

### Changes: card de SLA (10/12/2026)

Página Changes ganhou o card "SLA de Changes" = (total − falhas) ÷ total, verde com 98% ou mais e vermelho abaixo (mesma
regra da aba NCC_Changes do Book e da Baseline). Conferido no /dev em dez/26: 97,4% (38 changes, 1 falha).

### Relatório de alertas e botão Exportar (10/12/2026)

- Clicar num dia (ou semana) de "Alertas por Dia" abre o Relatório de Alertas: Data, Chamado, Descrição, Horário de Início
  do Alerta (Davis), Validação do Impacto, Equipes Acionadas, Solução, Houve Intervenção Técnica?, Abertura de WR?, Duração e
  Grupo Resolvedor (Base de Dados - Gestão de Alertas, Alertas Gerais + Autenticacao, linhas do mês; Código.gs →
  `_tabelaRelatorioAlertas_`).
- Os quatro blocos de War Room x Ação Técnica abrem o mesmo relatório filtrado pelo cenário. O número do bloco soma a coluna
  Quantidade de Problems.
- Toda janela de detalhe ganhou "⬇ Exportar": CSV (";" e BOM, para o Excel) das linhas visíveis (JS.html → `exportarModal`).
- Conferido no /dev em dez/26: dia 02/12 com 55 registros; War Room sem Ação Técnica 63 Problems em 33 linhas. O download
  do CSV não foi testado no navegador (só a montagem do texto).

SLA de Changes, relatório de alertas e Exportar publicados na versão 54 (10/12/2026).
### Prioridade e Grupo de Atribuição no relatório de alertas (10/12/2026)

- Fonte: lista de incidentes do ServiceNow (`incident_list`, filtro: abertos desde o 1º dia do mês, solicitante "Integração
  Dynatrace"), botão direito no cabeçalho › Exportar › CSV. O relatório pronto do ServiceNow é restrito e não é usado.
- Os CSVs ficam em `Drives compartilhados/Melhoria Contínua NCC/Controle Operacional/ServiceNow - incidentes`. O painel lê
  todos (colunas number, priority, assignment_group) e cruza pelo(s) INC da coluna Chamado; chamado repetido vale o arquivo
  mais novo (Código.gs → `_incidentesServiceNow_`).
- A janela mostra a data da última exportação. Atualização é manual: exportar de novo e colocar o arquivo na pasta.
- Dez/26 em 10/12: 349 de 365 chamados INC da base cobertos. Publicado na versão 55.
### Quadros novos da Gestão de Alertas (10/12/2026)

- Por Fornecedor, Por Aplicação Sysmap e Por Aplicação Accenture: coluna Equipes Acionadas (Alertas Gerais + Autenticacao),
  equipes separadas por vírgula, cada uma soma a Quantidade de Problems; no fornecedor a linha conta uma vez. Fornecedores
  agrupados: Sysmap, Accenture (inclui ACCT), Compasso, GERA, Observability; as demais equipes aparecem pelo nome.
- Prioridade e Grupo de Atribuição: cada chamado INC do mês uma vez, com o dado dos CSVs do ServiceNow.
- Backend: Código.gs → `obterDistribuicoesAlertas_` (campo `distribuicoes` de `obterDadosAlertas`); front: JS.html →
  `desenharDistribuicoesAlertas`. Mês com pacote antigo no cache mostra "Clique em Atualizar".
- Publicado na versão 56 e conferido no link oficial com dezembro.
- Um CSV novo do ServiceNow não conta como mudança de fonte: entra no recálculo do mês aberto (até 60 min) ou no Atualizar.

### FAQ e ajuda com a fonte atual dos incidentes (10/12/2026)

Textos do FAQ (`Index.html`) e da ajuda do MTTR (`JS.html`) passam a citar a aba IC + SEV 3 da Daily (SLA do SEV 3,
retroativo, MTTR de G até I). Publicado na versão 57 e conferido no link oficial.

### Gestão de Alertas: sem os quadros Prioridade e Grupo de Atribuição (10/12/2026)

A pedido, os dois quadros saíram da página (`Page_Alertas.html` e `JS.html`). As colunas Prioridade e Grupo de Atribuição
continuam no relatório do dia (conferido no `/dev`, 08/12). Publicado na versão 58 e conferido no `/exec`.

### Gestão de Alertas: quadros Prioridade e Grupo de Atribuição de volta (11/12/2026)

A conta do gatilho do painel não enxerga a pasta "ServiceNow - incidentes" (log: "pasta não encontrada no Drive").
`sincronizarServiceNow()` (`Código.gs`), rodada numa conta com acesso à pasta, copia os CSVs para a aba `SNOW_ALERTAS`
da Matriz; sem a pasta, o painel lê essa aba. Primeira cópia: 831 chamados, exportação de 11/12 08:31.

Publicado na versão 59. Continuidade: gatilho de hora em hora de `sincronizarServiceNow` (conta do Victor);
`exportar_alertas_servicenow.py` exporta o mês corrente (ou os meses passados como argumento) e pede login quando a
sessão do ServiceNow expira. Os 12 meses de 2026 foram exportados em 11/12 (32.076 chamados) e os quadros preenchidos
com `preencherDistribuicoesAlertasHistorico()` (`Etl.gs`), sem recalcular os outros números. Outubro conferido no `/exec`.

Exportação diária: tarefa agendada `exportar-alertas-servicenow` no app do Claude, 8h45 (11/12/2026).

### MTTR com data de fim digitada errada (11/12/2026)

A aba IC + SEV 3 é regravada toda manhã a partir do Chat, então corrigir a célula não dura (INC1281004 com fim em 2029
levava o MTTR a mais de mil horas). `_corrigirFimDigitado_` (`Código.gs`): fim antes do início ou mais de 31 dias depois
usa o ano/mês do início; se não couber em 7 dias, o incidente fica fora da média.

Publicado na versão 60 e conferido no `/exec` com o botão Atualizar (MTTR Geral 3h22).

### C-SAT lido pela atualização automática (11/12/2026)

Desde 22/12/2026 a pasta das exportações fica no Drive compartilhado, em `Melhoria Contínua NCC\Controle Operacional\Daily NCC -
Exportações C-SAT` (ID `1phAJzFihC0NGFqOlmvSghVo84LyhJo_N`, propriedade `CSAT_PASTA_EXPORTACOES`). Até então:

A pasta das exportações fica no Meu Drive de quem exporta e a conta do gatilho não a abre. `sincronizarCsat()`
(`Csat.gs`, chamada pelo gatilho de hora em hora de `sincronizarServiceNow`) copia as enquetes, sem o nome de quem
respondeu, para a aba `CSAT_EXPORTACOES` da Matriz; `lerEnquetesNovasCsat_` usa a cópia quando a pasta não abre.
Primeira cópia: 68 enquetes, 29 respondidas.

Publicado na versão 61 (11/12/2026 13:01).

### C-SAT sem o nome do responsável (11/12/2026)

Coluna Responsável retirada da lista do C-SAT (Csat.gs, filtro do modal em JS.html) e dos meses gravados com
`removerResponsavelCsatHistorico()` (Etl.gs). Publicado na versão 62.

### FAQ do Total de Interações (14/12/2026)

O FAQ (`Index.html`) e o guia de Resultados Gerais (`JS.html`) diziam "soma dos 5 cards". Agora listam as 8 bases da
soma do código (Críticos, SEV 3, ECABs, Priorizações, Requisições, Changes, 80x20 com massivas e Gestão de Alertas).
Editor conferido por hash antes e depois. Publicado na versão 63 (14/12/2026 15:30) e conferido no `/exec`.

### C-SAT: comentários dos detratores (14/12/2026)

Nova caixa "Comentários dos Detratores" na página C-SAT (notas 1 e 2, com o texto da coluna Comentário das exportações do yapt). Csat.gs (lista + cópia na aba CSAT_EXPORTACOES, coluna G), Meses.gs (todos os meses), JS.html, Page_Csat.html; meses gravados preenchidos com `preencherComentariosCsatHistorico()` (Etl.gs). Código salvo no editor; publicado na versão 64. Nas exportações de 14/12 a coluna Comentário veio vazia em todas as linhas.

## Análise de ICs dentro do Daily NCC (21/12/2026)

A página Incidentes › Análise de ICs deixou de depender do app separado "Painel de ICs". O código agora está no projeto do Daily NCC: `AnaliseIcs.gs` (leitura, regras de classificação, cache de 60 min, `obterHtmlAnaliseIcs`, `atualizarAnaliseIcs`) e `PainelIcs.html` (a página). Jan–out/2026 vêm do Registro de Incidentes legado; nov em diante, da Daily do mês (cadastro de fontes do Daily NCC, sem lista fixa para mexer todo mês) + Incidentes_Atual_V2. 848 ICs em 21/12. O link "Abrir em tela cheia" foi retirado. Falta publicar a nova versão.

### Análise de ICs: fonte única = Registro de Incidentes (21/12/2026, tarde)

A lista passou a vir só do Registro de Incidentes: jan–out/2026 do arquivo legado e nov/2026 em diante do Incidentes_Atual_V2 (severidade, datas, origem, impacto, ofensor e solução da própria linha). A Daily saiu da conta. Conferido com a página do Rodolfo (Sites "ics-nov-dez-2026-atual", 90 ICs de 03/11 a 06/12: SEV 0 = 42, SEV 1 = 16, SEV 3 = 32): são exatamente as 90 primeiras linhas do V2. Total no painel: 840 ICs (706 legado + 134 V2). Falta publicar a nova versão.

### Análise de ICs: gráficos semanais (22/12/2026, versão 73)

Os dois gráficos de volume semanal abrem nas últimas 12 semanas. Os botões Jan–Dez mostram as semanas do mês (contando só os ICs abertos nele). Com o filtro Semana marcado, ele prevalece.

### Análise de Tempo: mediana por turno (22/12/2026, versão 74)

Quando a aba de análise do mês não tem a tabela "Turno" (caso de Dez26), a mediana é calculada pela coluna Turno da aba de lançamentos do mês ("Análise Dez26 acionamento" → "Dez26").

Versão 75: no quadro "Mediana por Severidade — Negócio", se a tabela tiver as colunas "Não" e "No" (digitado na origem), o painel lê "Não".

Depois de publicar uma mudança de regra, rode `executarEtlAgora` (Etl.gs): o botão Atualizar do painel recalcula só para quem clicou, e o pacote que todos abrem continua o anterior até o ETL rodar.
