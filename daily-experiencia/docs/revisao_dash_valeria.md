# Revisão dos dash no Tableau (Valéria) × versão Databricks

Documento de origem: **"Revisão dos Dash no Tableau"** (Google Docs, 13 abas), escrito pela Valéria no card
[CDES-2708](https://natura.atlassian.net/browse/CDES-2708). As anotações são de 06/04 e 03/06/2026. Ele foi a base da
reunião de 12/11/2026 sobre o Métricas da Excelência, e vai ser revisado no fórum semanal da Experiência.

Situação em 19/11/2026, comparada com o workbook **Daily Experiência BR - Databricks v12**, que ainda não está em
produção (a v12 sai da v11 com `tres_meses_tableau.py` e `revisao_dash_tableau.py`; ver o README):
- **Feito:** já está na versão Databricks. Entra na produção quando ela substituir a versão atual.
- **Parcial:** atende uma parte do pedido.
- **Pendente:** ainda não foi feito.
- **Decidir:** depende de uma decisão da Experiência.

## Geral (aba "Indicadores 2026")

| Pedido | Situação | Onde / observação |
|---|---|---|
| Trocar abas que repetem o mesmo canal por um resultado geral com filtro | **Feito** | `unificar_paineis_tableau.py`: Dynamics CB e CF → Dynamics Consolidado (filtro Tipo Protocolo); 3 painéis de e-mail → "Email Lojas - Detalhes" (parâmetro Setor do e-mail); 5 de WhatsApp → "Whats - Detalhes" (parâmetro Painel). Das 25 abas listadas, ficam 17 |
| Organizar os temas em pastas: indicadores vivos (daily), produtividade, excelência, overview (backlog + Service Now) | **Parcial** | v12: as abas ficam em ordem de grupo, com uma cor por grupo, conforme a aba "Separação de Abas" da Lista de Desejos: daily/overview (verde), backlog e Service Now (amarelo), excelência (roxo), operacional (azul), histórico (marrom). O Tableau não tem pasta dentro de um workbook: separar de verdade é ter workbooks separados numa pasta do projeto (produtividade, QA, CES e C-SAT já estão no GovEXP - Métricas da Excelência), ou uma aba de navegação com botões. **Decidir** |
| Atualizar com os indicadores de 2026 | **Pendente** | Conferir a aba Indicadores 2026 contra a Matriz de Indicadores (Brasil_2026) |
| Data da última atualização em todas as abas (rodapé) | **Feito** | v12: "Dados até dd/mm/aaaa às hh:mm" no canto direito do cabeçalho de todos os painéis (menos a Ficha e os Indicadores 2025), com a data mais recente da fonte principal de cada um. O "Última atualização" de antes (`<Data Update Time>`, só nos Indicadores 2026 e no WhatsApp Consolidado) era o horário da extração no Tableau Cloud, que aparece em UTC: daí as 3 horas a mais do exemplo do documento. A data dos próprios dados está no horário de Brasília e mostra também a data de corte de cada fonte |

## MKT Whats e MKT Email

| Pedido | Situação | Onde / observação |
|---|---|---|
| Histórico dos últimos meses (3, ou 2 fechados + o parcial) nos gráficos principais | **Feito** | `redesenho_tableau.py`: volumes em 6 meses. `tres_meses_tableau.py` (v12): os 14 indicadores com meta e as 3 visões "SLA ... por Fase" mostram o retrasado, o anterior e o atual; com um mês escolhido no "Mês de comparação", ele entra no lugar do retrasado |
| Cores de semáforo para a saúde do indicador | **Feito** | `redesenho_tableau.py`: verde-água dentro da meta, laranja até 10 pontos abaixo e vermelho abaixo disso; o laranja deixa de ser cor de série |
| Comparar com o mesmo mês do ano anterior (abril de 2025 × abril de 2026) | **Feito** | `mes_de_comparacao_tableau.py`: parâmetro "Mês de comparação" ao lado do filtro de mês |
| Mostrar a meta no gráfico (ex.: 95% em 5 min) | **Feito** | Linha pontilhada na meta e, na v12, "TPR – Tempo de Primeira Resposta · meta 95% em até 5 min" no título do WhatsApp. Os demais indicadores já tinham a meta no título |
| SLA Primeiro Contato → TPR, como no book | **Feito** | v12: títulos e nomes dos cálculos (legendas, dicas). O campo da fonte continua "SLA do Primeiro Contato" |
| Um gráfico de ofensores dinâmico (N1/N2 por filtro) no lugar de 3 | **Pendente** | |
| Ofensores só de protocolos finalizados; explicar as categorias NULL | **Pendente** | Conferir a regra na gold do MKT antes de mexer no gráfico |
| Mesmo formato de ofensores e de retenção no WhatsApp e no e-mail | **Parcial** | `6cbd7ea`: a Retenção do e-mail entrou nos indicadores com meta. Falta igualar os ofensores |
| Padronizar os painéis de subcanal do WhatsApp | **Feito** | Um painel só, "Whats - Detalhes" |
| Subcanais de e-mail por filtro | **Feito** | "Email Lojas - Detalhes" |
| TMO em dias | **Feito** | v12: os gráficos de TMO do MKT (WhatsApp, Email EXP CB, Email Lojas) mostram "2,4 dias". As tabelas dos Indicadores 2026 ficam em horas, como no contrato |
| TMO por canal (e-mail e MKT separados) e por finalização (Jira, N2) | **Pendente** | |
| Filtro por Mercado | **Pendente** | No Painel C-SAT (Apps Script) o filtro de Mercado já existe |
| Outra forma de filtrar por tribo | **Decidir** | Pedido sem detalhe |
| Volume de entrada e saída por dia, como no Dynamics | **Pendente** | |
| Avaliar o gráfico de volume de atendimentos × protocolos (e-mail) | **Decidir** | |

## CRM Atendimento (Dynamics Consolidado)

| Pedido | Situação | Onde / observação |
|---|---|---|
| Renomear para "CRM Atendimento" (Dynamics e Service Cloud) | **Feito** | v12: aba e cabeçalho. A URL da visão no Tableau Cloud muda junto, ao publicar |
| Histórico de 3 meses na retenção, como o de protocolos recebidos | **Feito** | v12: a "Retenção Encerrados N1" é um dos indicadores de 3 meses |
| Retenção em N2 repetida | **Decidir** | |
| Visão por tribo ou frente, como no book, no lugar do top ofensor por sistema | **Decidir** | |
| Retrabalho junto do volume de entrada × saída, como no book | **Pendente** | |
| Tirar o gráfico de rechamada até revisar a lógica | **Feito** | v12: saem Rechamada, % Rechamada 6 meses, Tabela Rechamada, Tabela de Tarefas Rechamada e o botão da tabela (e a fonte Dynamics - Base para Rechamada, que só elas usavam). Continuam na v11 para quando a lógica for revista. O espaço foi para as visões por fase, agora com 3 meses |

## Outras abas

| Aba | Pedido | Situação |
|---|---|---|
| Service Now | Acompanhar chamados em aberto por tribo: histórico de registro, aging (mais de 5, 10 e 20 dias), volume por fila e top ofensor pelo resumo | **Pendente**. É uma visão nova, de chamados em aberto, não de abertos no mês |
| Solicitações | Nome melhor para a visão consolidada | **Decidir** |
| Backlog | Data de corte | **Feito** na v12: "Dados até" do Carimbo Tempo do Histórico Backlog Diário |
| Retrabalho | Histórico de volume dos últimos meses | **Parcial**. Volumes em 6 meses no redesenho; conferir esta aba |
| Resenhas | "Não está trazendo as informações" | **Conferir** na versão Databricks |
| C-Sat | Filtro por Mercado | **Feito** no Painel C-SAT (Apps Script) |
| C-Sat | Agrupar o filtro de Canal (ativo, reativo etc.) | **Pendente**. Falta a regra de agrupamento |
| Dynamics - CB, Service Cloud | (abas vazias no documento) | |

## Lista de Desejos_Tableau (planilha)

Planilha com o status de cada sugestão, aba "Indicadores". Situação dos itens marcados como "Não feito", na v12:

| Sugestão | Situação | Onde / observação |
|---|---|---|
| Categorizar os indicadores e construir agrupamentos separados | **Parcial** | Abas agrupadas e coloridas pela aba "Separação de Abas" (ver "Organizar os temas em pastas" acima) |
| Datas/horário de atualização em todas as abas; fuso horário | **Feito** | "Dados até" no cabeçalho de cada painel, no horário de Brasília. Todas as fontes `dexp - …` atualizam juntas às 9h30 no Tableau Cloud; o horário diferente vinha do UTC |
| Histórico de 3 meses dos indicadores contratuais | **Pendente** | Os indicadores com meta dos painéis já mostram 3 meses. A tabela dos Indicadores 2026 é a do contrato, um mês por vez; Notificação de Incidente e QA vêm da planilha gravada por `coleta/google_sheets/indicadores_contratuais.gs`, que guarda um mês por linha, então o histórico existe e falta a visão |
| Revisitar o DE/PARA dos ofensores por tribo | **Respondido** | Nenhum usa a descrição resumida. MKT (WhatsApp e e-mail): pela **Função do Sistema** do atendimento, na aba Base_MKT da planilha de mapeamento de tribos (`src/gold/mkt.py`; desde out/2026, join pela aba agrupada). Dynamics/Service Cloud: pela **Experience** da tarefa, aba Base Dynamics. Service Now: pelo **Grupo de atribuição** (a fila), aba Base_GruposServiceNow. Mudar a regra é mudar essas abas, que o time de melhoria contínua mantém |
| SLA Primeiro Contato → TPR | **Feito** | Ver MKT Whats acima |

## Reunião de 19/11/2026

| Pedido | Situação | Onde / observação |
|---|---|---|
| Comparação de 3 meses em todos os indicadores contratuais | **Feito** | v13 (`visao_geral_tableau.py`): TPR WhatsApp, TMR E-mail N1, Notificação de Incidente, Retenção N1, CSAT e QA, e os de monitoração TPA Resenhas e TMR CRM, em barras de 3 meses com cor pela meta. Cada uma é cópia da tabela dos Indicadores 2026 (mesma fonte, filtros e medida), então o número bate com a tabela. Metas sem % na tabela (E-mail N1 em 1 hora, Notificação em 15 min, Resenhas em D+1) ficaram em 85%, marcadas "meta a confirmar" |
| Aba com o resultado geral de todas as abas | **Feito** | v13: painel "Visão Geral", logo depois da Ficha, com os indicadores acima e o seletor "Mês de comparação" |
| Indicadores de tendência com 3 meses no lugar de 2 | **Feito** | v12 (`tres_meses_tableau.py`) |
| Resenhas: % geral por app e consolidado, dentro ou fora da meta de responder em até 1 dia; por semana | **Feito** | v13: no topo da aba Resenhas, "SLA D+1 – todos os apps" em 3 meses e a tabela por semana (últimas 8) com cada app (Avon, Consultoria, Força de Vendas, Sempre Presente) e o total. Usa a mesma medida do TPA dos Indicadores 2026 (respondidas dentro do SLA ÷ todas as avaliações). O painel ficou 250 px mais alto |
| Tarefas em aberto do Dynamics: linha do tempo | **Decidir** | O backlog do Dynamics é uma foto do dia (fonte Backlog_Servicecloud_Dynamics); não há histórico de quantas tarefas estavam em aberto em cada dia. Para a linha do tempo, o caminho é gravar uma foto diária na gold, como o `dexp_gold_mkt_historico_backlog_diario` do MKT, já pensando na fonte do Service Cloud, que substitui o Dynamics. A linha do tempo começa no dia em que a gravação começar |
| Filtro de data (início e fim) na aba de C-SAT | **Decidir** | Duas possibilidades: os painéis C-SAT do "GovEXP - Métricas da Excelência" (a cópia local mais nova é de 16/11, antes das mudanças de Juliane, Milena e retrabalho, então falta a versão atual) ou o Painel C-SAT em Apps Script, que hoje filtra por mês |
| Follow-up Service Now × MKT: chamado fechado no Snow com protocolo aberto no MKT | **Decidir** | O backlog do MKT (14 protocolos em 19/11) não tem chamado preenchido. O número do chamado está nas bases de WhatsApp e e-mail. Em 19/11, protocolos com status de finalização "CHAMADO" e chamado já Encerrado no Service Now: 4.203 no Whats GN e 857 no Email EXP CB (mais Resolvido e Cancelado). Falta definir o que é "protocolo aberto" (status "CHAMADO" sem FOLLOWUP depois?) e onde mostrar. Precisa de uma tabela nova na gold, com o cruzamento, e de uma fonte publicada |
| Retenção por pessoa na Hispana (pergunta do João Lucas) | **Não está em desenvolvimento** | O Métricas só tem RETENCAO EXP. BRASIL. A fonte `dexp - Experiencia Hispana Produtividade` já tem Nível e Responsável, então dá para fazer a da Hispana no mesmo formato sem mudar o pipeline |
