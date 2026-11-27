# Validação – Dynamics e Resenhas

Comparação das 6 tabelas gold com os extracts publicados no Tableau Cloud (atualizados em 27/10/2026 às 09:15 de
Brasília), usando as planilhas capturadas no mesmo dia. Ferramentas: `ferramentas/comparar_extract.py` (perfil
coluna a coluna) e `ferramentas/consultar_extract.py` (mesma consulta nos dois lados).

## Resultado

| Gold | Extract | Linhas (extract = gold) | Campos calculados |
|---|---|---|---|
| `dexp_gold_dynamics_tarefas` | Dynamics - Termino Real | 131.309 | iguais, exceto Tipo Protocolo em 165 linhas (abaixo) |
| `dexp_gold_dynamics_nivel` | Dynamics Nivel | 55.060 | iguais |
| `dexp_gold_dynamics_rechamada` | Dynamics - Base para Rechamada | 16.431 | iguais |
| `dexp_gold_servicenow_chamados` | EXPBR - Chamados Servicenow | 31.044 | iguais |
| `dexp_gold_resenhas_appsheets` | Resenhas EXP BR AppSheets | 9.229 | iguais |
| `dexp_gold_resenhas_brasil` | Resenhas Brasil | 569.995 | iguais |

## Diferenças que sobraram

- **Tipo Protocolo (165 tarefas):** Salesforce, tipo "Atendimento Franquias", visão "Criado em", set–out/2026. O extract
  traz "Protocolos CB"; a fórmula do `.tfl` local dá "Franquias" (e é o que o próprio extract traz na visão "Encerrado em").
  A fórmula é idêntica nas etapas [63] e [72] do arquivo local, então o fluxo publicado no Tableau Cloud deve ser
  outra versão. **Decisão (27/10/2026): o correto é "Franquias"**, como na gold; a produção está errada nessas linhas.
- **Grafias que só mudam maiúsculas** ("Pós-compra" × "Pós-Compra"): o extract do Tableau guarda uma grafia só para
  textos iguais sem diferenciar maiúsculas. Vai acontecer igual quando o Tableau ler do Databricks.
- **Textos livres** (descrições, comentários, anotações): pequenas diferenças na contagem de distintos e no mínimo/máximo,
  por causa da ordenação da collation do Tableau. Não afetam nenhuma métrica.
- **Colunas sem cabeçalho** (F7, F31 a F34 do ServiceNow): não foram levadas para a gold.

## Comportamentos do Prep reproduzidos

- Texto comparado sem diferenciar maiúsculas (collation LPT_RBR_S2), e espaços do fim dos textos removidos na leitura.
- Filtros de data "a partir de" / "até" / "intervalo" com os limites exatos gravados no fluxo.
## Correções em relação à produção

- **Flag de Rechamada e Tarefa Status (28/10/2026):** no join [84] do Prep o sufixo "-1" vai para o lado da própria
  ocorrência, e a flag testava essa coluna: toda ocorrência com código e tribo saía como "Rechamada" (12.391 de 16.431).
  Agora a flag testa `id_rechamada`, que só é preenchido quando a ocorrência casa com o mês anterior (107).
  O painel "% Rechamada 6 meses" não muda: o numerador do workbook já é
  `{ FIXED [Mes/Ano] : COUNTD(IF [Flag de Rechamada] = 1 THEN [ID Rechamada] END) }` (mai–out/2026: 1,44%, 0,85%,
  0,42%, 0,83%, 0,90%, 0,26%). Muda só a coluna Flag da planilha "Tabela de Tarefas Rechamada", que passa a mostrar 1
  apenas nas rechamadas de fato.
- **Status SLA de Resenhas Brasil (27/10/2026):** o "+ 86399" da fórmula soma 86.399 dias no Tableau, e o ramo
  "última interação do EXP, 1 a 3 estrelas" sempre dava "Dentro do SLA". Corrigido para 86.399 segundos (prazo até
  23:59:59 do dia limite). Efeito com os dados de 27/10: 17.775 das 39.851 avaliações desse ramo passam a "Fora do SLA";
  no Status SLA 2 (só avaliações com texto), "Dentro do SLA" cai de 83,6% para 68,8% em 2026 e de 91,0% para 79,9% em 2025.
- **Tipo Protocolo das Franquias:** ver acima; a gold traz "Franquias", que é o correto.

## Expurgo de SLA por tarefa (29/10/2026)

Antes só existia o expurgo de nível (aba "Página1" da planilha Expurgo: o nível da ocorrência passa a ser o da planilha).
Para tirar tarefas dos indicadores de SLA foi criada a aba **"Expurgo SLA"** na mesma planilha, uma linha por tarefa:
Número da Ocorrência, Tarefa (o "(Não Modificar) Tarefa" do relatório do Dynamics), Etapa, Término Real, Indicador
("Todos os SLAs"), Data Expurgo, Mês de Expurgo, Incidente, Motivo e Aprovado por. A chave é a tarefa e não a
ocorrência, porque uma ocorrência tem tarefas de Fase 1 e de Fase 2 e só algumas são expurgadas.

As tarefas da aba saem de **todos os SLAs**: SLA Experiência, SLA Cliente e SLA 5 Horas passam a ser **"EXPURGADO"**.
Continuam contando nos volumes (encerrados, tops), mas não como dentro nem como fora do prazo. A regra está na gold
(`src/gold/dynamics_e_resenhas.py`) e nas etapas "Expurgo SLA" do fluxo no Prep (`ferramentas/adicionar_expurgo_sla_prep.py`).

No workbook, os percentuais dentro ÷ (dentro + fora) já ignoram o EXPURGADO, e as planilhas de SLA Cliente já filtravam
só DENTRO DO PRAZO / FORA DO PRAZO. As planilhas que mostram a fatia de cada valor sobre o total de registros (SLA EXP do
CB, do CF e do Consolidado, e SLA 5h do Consolidado) ganharam esse mesmo filtro; sem ele o EXPURGADO aparece como uma
fatia e reduz o percentual dentro do prazo (`ferramentas/melhorias_tableau.py`, filtro_sla_expurgado).

Primeiro caso: 94 tarefas do SEV 1 [INC1203571] Captação de Pedidos, pedido da Suelen com aprovação da Valéria em
27/10/2026. Com o cálculo do painel (horas úteis), 76 delas estavam fora do prazo de 24h e 18 dentro; a lista aprovada
foi aplicada inteira.

## Nível do CRM pela planilha Definições N1 N2 (13/11/2026)

A produtividade por analista (painel PRODUTIVIDADE EXP. BRASIL) estava baixa e a regra de nível do CRM não seguia a
planilha "Definições N1 N2" (`1pBL9a3rSSjDc26HEBPHg7GcDvkvdNJff-_xklq4YIpk`, aba Brasil). No WhatsApp e no e-mail as duas
regras já eram iguais. A partir das tarefas **encerradas em 01/11/2026**, vale a planilha; outubro e antes não mudam:

- **Dynamics:** o nível sai da Solução, e não mais da Etapa. N1: Cancelamento realizado, Correção realizada, Reativação
  realizada, Reset de senha realizado, Solicitação não procedente, Solicitação procedente. N2: Correção solicitada,
  Correção solicitada - TD, Correção solicitada TD. NEUTRO: Documento inválido, Documento não anexado, Solicitação não
  procedente - Desvio operacional. Solução fora da lista continua na regra antiga. O expurgo de nível continua valendo.
- **Salesforce:** "Erro operacional" passa a NEUTRO; o resto continua como antes.
- **Retrabalho** (Desvio operacional e Erro operacional): deixa de sair da saída "Dynamics Nivel" e entra como NEUTRO.
  Conta como atendimento na produtividade e fica fora da Retenção, que é N1 / (N1 + N2). Continua fora do Ticket Médio.

Onde está: `REGRA_DEFINICOES_DESDE` e `nivel_definicoes()` em `src/gold/dynamics_e_resenhas.py`, o filtro do Ticket
Médio em `src/gold/mkt.py`, e nos dois fluxos do Prep por `ferramentas/aplicar_regra_definicoes_prep.py` (cálculo
"Nivel de Atendimento" da visão Encerrado em, filtro de "Deixar colunas para MKT" e filtro de "Remoção do Dynamics").
Os fluxos de produção de antes da mudança estão em `validacao/tableau/prep_backup/20261113_1424 - producao - ...`.

Simulação com os dados de 13/11 (nov/2026 até 12/11): atendimentos do CRM de 816 para 1.020; Retenção N1 dos
Protocolos CB de 74,9% para 76,3%. Quem mais ganha na produtividade é quem trata retrabalho (Matheus Vergilio +64).

## Feriados nacionais no SLA das Resenhas Brasil (16/11/2026)

Pedido de 16/11/2026: o feriado nacional passa a ser tratado como o fim de semana no SLA das Resenhas Brasil, a partir de
01/11/2026 (novembro ainda estava aberto). A lista é a base da ANBIMA (`feriados_nacionais.xlsx`, pasta DYNAMICS), copiada
de 2026 a 2040 para a aba **"Feriados"** da planilha Expurgo (`15TkEO9b...`). Ela inclui Carnaval e Corpus Christi.

- **Databricks:** a aba vira `dexp_silver_feriados_nacionais` (fonte opcional `feriados_nacionais`, mesma exportação da
  planilha Expurgo). A gold usa os feriados a partir de `FERIADOS_DESDE = "2026-11-01"`.
- **Prep:** a aba **"Calendário Feriados"** da mesma planilha (uma linha por dia de 2010 a 2040, por fórmula: Feriado,
  Próximo Dia Útil, Feriados Acumulados em dia útil, Segundo Dia Útil, só com os feriados desde 01/11/2026) entra pela
  conexão "Expurgo" dentro dos grupos das Resenhas, por joins à esquerda pela data
  (`ferramentas/aplicar_feriados_resenhas_prep.py`).

Regras:
- **Resenhas AppSheets** (`dexp_gold_resenhas_appsheets`): avaliação em feriado começa a contar no próximo dia útil às
  08:00, como no fim de semana; o prazo é o dia útil seguinte ao início.
- **Resenhas Brasil (Google Play)** (`dexp_gold_resenhas_brasil`): os feriados em dia útil não contam como dias corridos
  (sem resposta, usuário replicou e última interação do EXP), em Status SLA e Status SLA 2. Feriado em sábado ou domingo
  não desconta nada, porque o fim de semana já conta como dia corrido nessa regra.

Sem feriado no caminho, o resultado é o de antes (segunda às 08:00; +1 dia, ou +3 na sexta). Testes das funções no
cluster: 20/11 (sexta, feriado) começa em 23/11 08:00 com prazo 24/11; 24/12/2026 tem prazo 28/12; 31/12/2026, 04/01/2027.

## Chamado aberto no Salesforce sem depender do campo Chamado (27/11/2026)

Origem: e-mail "Análise SLA" (Suelen e Valéria, nov/2026), caso 03517078. No **Atendimento Franquias** (desde set/2026)
a solução de abertura de chamado é **"Chamado aberto"**, e não "Abrir chamado" como no CF, e o campo **Chamado** do caso
vem vazio no relatório: o INC fica no "Registro de Chamado" do Service Cloud. Em out–nov/2026 só 4 de 19 casos de
Franquias com chamado aberto tinham o número no relatório; no CF, 23 de 26. O INC está no ServiceNow, com o número do
caso na descrição (ex.: INC1204953 → "03517078 - Franquia").

Efeito antes da correção: todos os casos de Franquias com chamado aberto saíam como **N1 / Fase 1**: "Chamado aberto" não
estava nas soluções de N2, e a linha "Resolvido" entrava como N1 porque o campo Chamado estava vazio.

Regra nova (Databricks, `src/gold/dynamics_e_resenhas.py`, Salesforce encerrado a partir de 2026):
- "Chamado aberto" vale como "Abrir chamado" (`SOLUCOES_CHAMADO`), nas visões Criado em e Encerrado em.
- `teve_chamado` (por caso): alguma linha do caso tem solução de chamado **ou** o campo Chamado preenchido. A linha
  "Resolvido" só entra como N1 quando o caso não abriu chamado em nenhuma etapa; o campo Chamado deixa de ser necessário.
- O nível e a Fase da visão Encerrado em usam `teve_chamado` além do campo Chamado.

Simulação com os dados de 27/11 (silver Salesforce encerrados):

| Mês | Tipo | N1 antes → depois | N2 antes → depois | Retenção antes → depois |
|---|---|---|---|---|
| out/2026 | Franquias | 50 → 42 | 0 → 10 | 100,0% → 80,8% |
| nov/2026 | Franquias | 44 → 38 | 0 → 9 | 100,0% → 80,9% |
| ago/2026 | CF | 154 → 153 | 4 → 4 | 97,5% → 97,5% |
| set/2026 | CF | 148 → 147 | 5 → 5 | 96,7% → 96,7% |

Pendente: aplicar a mesma regra no fluxo do Prep e pedir a Processos/CRM que o Atendimento Franquias preencha o campo
Chamado do caso (há também um caso CF com o valor de teste "XPTO", 01360639).

## SLA da Experiência para na solução registrada, não no fechamento do caso (27/11/2026)

Origem: mesmo e-mail "Análise SLA". O SLA de 24h (e o de 5h) da Experiência contava da abertura do caso até o
**fechamento** (`Data/Hora de fechamento`). Caso que abre chamado fica aberto até o INC ser resolvido e estourava o prazo
mesmo com a Experiência tratando no mesmo dia (03517078: tratado em 14/10 10:15, fechado em 26/10 09:04).

O relatório do Salesforce já traz uma linha por etapa, com `Data início` e `Data fim`. Regra nova (Salesforce a partir de
2026, visões Criado em e Encerrado em):
- **Fim da contagem** = `Data fim` da **primeira** etapa "Aguardando N3 Experiência" (ou "... - Tecnologia") do caso,
  quando a Experiência registra a primeira solução (resolvido, chamado aberto ou erro operacional). Fica na coluna
  `fim_contagem_sla_experiencia` da gold.
- Caso sem etapa da Experiência, Dynamics e Salesforce antes de 2026: continua o Término Real.
- O início continua sendo a abertura do caso. O SLA Cliente não muda (continua até o fechamento).
- Onde: `marcar_fim_experiencia()` e `fim_sla_experiencia()` em `src/gold/dynamics_e_resenhas.py`, usadas nas horas
  corridas e nas horas úteis (8h–22h, seg–sex).

Casos do e-mail: 03517078 e 03693308 passam a DENTRO DO PRAZO; 03586077 continua FORA (ficou de 16/10 a 27/10 na única
etapa da Experiência).

Rodado no dev em 27/11 (visão Encerrado em, % DENTRO DO PRAZO):

| Mês | Tipo | SLA 24h antes → depois | SLA 5h antes → depois |
|---|---|---|---|
| set/2026 | Franquias | 54,5% → 95,5% | 9,1% → 43,2% |
| set/2026 | CF | 65,1% → 84,1% | 26,2% → 49,2% |
| out/2026 | Franquias | 47,2% → 87,8% | 3,3% → 20,3% |
| out/2026 | CF | 68,9% → 92,0% | 14,3% → 36,6% |
| nov/2026 | Franquias | 45,2% → 77,4% | 10,5% → 28,2% |
| nov/2026 | CF | 76,3% → 93,5% | 22,8% → 58,1% |

Pendente: a mesma regra no fluxo do Prep; validar com o time (Suelen/Valéria) se a primeira etapa é o fim certo para
caso que volta à Experiência (ex.: 03693308 voltou em 21/10 16:49 e saiu em 22/10 12:09).

## Erro operacional no SLA: mesma regra do Dynamics (27/11/2026)

Verificado no workbook "Daily Experiencia BR - Databricks v13": o retrabalho já sai do SLA igual nas duas fontes.
- Planilhas de SLA (SLA EXP, SLA 5h, SLA EXP/5h/Cliente por Fase, N2, Ofensores): o filtro de Solução é uma lista de
  inclusão sem "Erro operacional" (Salesforce) e sem "Solicitação não procedente - Desvio operacional" (Dynamics).
- "Tab. Ind. Dynamics SLA 24h": filtro `Retrabalho = Normal`; a gold marca Retrabalho para as duas soluções.
- Na gold, a coluna `sla_experiencia` continua calculada para o retrabalho; quem tira do indicador é o painel.

Como essas listas só conhecem "Abrir chamado", o "Chamado aberto" do Atendimento Franquias passa a ser gravado como
**"Abrir chamado"** (`CHAMADO_ABERTO_COMO_CF`, na leitura das silvers do Salesforce). Sem isso, a linha N2 dos casos de
Franquias com chamado sumiria das planilhas de SLA e de N2.

SLA 24h com o filtro do painel (Encerrado em, Retrabalho = Normal), rodado no dev em 27/11:

| Mês | Tipo | Antes (fim = fechamento) | Depois (fim = etapa da Experiência) |
|---|---|---|---|
| out/2026 | Franquias | 50,0% | 73,1% |
| out/2026 | CF | 73,9% | 93,0% |
| nov/2026 | Franquias | 54,5% | 68,1% |
| nov/2026 | CF | 80,4% | 91,8% |

(O "antes" exclui só a solução "Erro operacional"; as tabelas das seções anteriores não tinham o filtro do painel.)

## As três regras no fluxo do Prep (27/11/2026)

`ferramentas/aplicar_chamado_e_sla_experiencia_prep.py` leva para "Daily Experiencia BR - Dynamics e Resenhas" as
regras das três seções acima, iguais à gold:
- "Dados a partir 2026" (Encerrados) e "Dados a partir de 2026" (Criados): Remapear "Chamado aberto" → "Abrir chamado";
  `_Teve Chamado` e `_Fim Contagem SLA Experiência` por caso, com `{FIXED [Número da Ocorrência ...] : MAX/MIN(...)}`
  sobre colunas por linha que saem na mesma etapa.
- "N1": o filtro "Chamado: NULL" vira `[_Teve Chamado] = 0`. As agregações "Remover Duplicadas" (N1 e Criados 2026)
  e "Remover Duplicados" (Retrabalho) levam as colunas novas (MIN).
- "Nivel de Atendimento" (SLA CLIENTE, SLA EXPERIENCIA da visão Encerrado em) e "Fase" (FASE, Tipo Protocolo): Chamado
  preenchido **ou** `_Teve Chamado = 1`.
- `_Fim SLA Experiência` (fim da etapa da Experiência, ou o Término Real) em SEGUNDOS CORRIDOS EXPERIENCIA nas duas
  visões e em `_Dia da Semana Termino`, `_Data Fim Referência` e `_Término Útil` (Ajuste Horas Uteis).
- As colunas `_` novas saem no fim de "SLA CLIENTE, SLA EXPERIENCIA" (Criado em) e de "FASE, Tipo Protocolo"
  (Encerrado em): o extract não ganha colunas.

Aplicado sobre o fluxo publicado em 16/11 (feriados), cópia em
`validacao/tableau/prep_backup/20261127_1400 - antes da regra de chamado e SLA EXP - ...`. O fluxo alterado ficou em
`Downloads\Analise SLA - chamado e SLA Experiencia\`. Falta abrir no Prep Builder, rodar e comparar com a gold antes de
publicar (os 19 avisos de encadeamento de ações que aparecem num validador simples já existem no fluxo de 16/11).

## SLA da Experiência pela etapa só a partir de nov/2026 (27/11/2026)

Decisão de 27/11: a contagem até a etapa da Experiência vale para as tarefas **encerradas a partir de 01/11/2026**
(`SLA_ETAPA_DESDE` na gold; `[Término Real] >= #2026-11-01#` no cálculo `_Fim SLA Experiência` do Prep). Os meses já
reportados (até out/2026) voltam ao SLA até o fechamento. A regra de N1/N2 (chamado aberto) continua sem data de corte.

Novembro, Salesforce, filtro do painel (Encerrado em, Retrabalho = Normal), antes → depois:

| Tipo | SLA 24h | SLA 5h | Retenção (N1/N2) |
|---|---|---|---|
| Franquias | 54,5% → 68,1% | 20,5% → 23,4% | 100,0% → 80,9% |
| CF | 80,4% → 91,8% | 34,7% → 53,0% | 99,5% → 99,5% |

Protocolos que mudam no painel em nov/2026: 37 (Franquias 11, CF 26). Fora de novembro só muda o nível N1 → N2:
9 de Franquias em out/2026 e 1 de CF em ago e em set.

## Regra do chamado aberto (N1/N2) também só a partir de nov/2026 (27/11/2026)

Decisão de 27/11: a conversão "Chamado aberto" → "Abrir chamado" e o `teve_chamado` por caso valem para as tarefas
encerradas a partir de 01/11/2026 e para as ainda abertas (`CHAMADO_DESDE`, `regra_chamado()` na gold;
`IFNULL([Término Real], NOW()) >= #2026-11-01#` no Prep, onde o Remapear virou o cálculo `_Solução`, porque o Remapear
não aceita condição). Antes disso fica a regra antiga: N1 só olha o campo Chamado da própria linha.

Rodado no dev em 27/11 e comparado com a gold da manhã (mesmos dados): até out/2026 nada muda (nível, SLA, solução e
número de linhas iguais). Em nov/2026 mudam 206 protocolos do Salesforce, 37 deles no painel (Franquias 11: 9 de N1
para N2 e 4 no SLA 24h; CF 26: 19 no SLA 24h e o resto no SLA 5h). A tabela de novembro da seção anterior continua
valendo.
