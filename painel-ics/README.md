# Painel de Incidentes Críticos (ICs) — Google Sites

## App da web (oficial, desde 15/12/2026)

- Projeto Apps Script **"Painel de ICs - Google Sites"** (conta natura.net):
  `1iDPRlPOXvHIWG8and8SgxSvDh1yi25232HEot1pmseS4luSLxT7rKzJL`.
- Versões: 1 (15/12, 15:15) primeira publicação; 2 (15/12, 15:39) radar com grupos de 6+ causas na largura toda e
  os demais em pares ocupando a largura; 3 (16/12, 09:22) lista oficial da Daily › IC + SEV 3 + textos da RegistroINC;
  4 (16/12, 14:14) `?formato=html` devolve a página como texto, para o Daily NCC mostrá-la por `srcdoc` (o iframe
  direto no `/exec` não abre no Firefox). Não mexer nesse parâmetro sem ajustar o `obterHtmlAnaliseIcs` do Daily NCC.
- Link (`/exec`, executa como o dono, acesso: qualquer pessoa da Natura):
  https://script.google.com/a/macros/natura.net/s/AKfycbwgXe2vWihMrBHnYun6vOScnry8UmAroDSJHOFYRRNsG0bfGylYgwrvH2I74Y0MK9H8/exec
- No Google Sites: **Inserir › Incorporar › Por URL** com o link acima.
- Lê as fontes (ver **Fonte**) a cada visita depois que o cache de 60 min vence (`CONFIG_ICS.CACHE_MIN`). Para
  atualizar na hora (ex.: depois de corrigir um registro), rode `atualizarPainel` no editor.
- **Mês novo:** acrescentar em `CONFIG_ICS.DAILY_POR_MES` (Codigo.gs) a linha `"AAAA-MM": "<ID da Daily do mês>"`, a
  mesma planilha do `FONTES_POR_MES` do Daily NCC, e publicar nova versão.
- Arquivos: [apps_script/Codigo.gs](apps_script/Codigo.gs) (leitura, cache, `doGet`),
  [apps_script/Classificar.gs](apps_script/Classificar.gs) (as mesmas regras do `classificar.py`, conferidas campo a
  campo nos 118 ICs de 15/12 e nos 129 de 16/12) e `apps_script/Index.html` (gerado do `template.html` com
  `python gerar_painel.py --apps-script`). A fonte de verdade é o editor; esta pasta é cópia.
- Mudança no código: editar aqui, colar no editor, Ctrl+S, conferir e publicar em
  **Implantar › Gerenciar implantações › lápis › Versão: Nova versão**, para o link continuar o mesmo.
- Regra nova de classificação: mudar nos dois (`classificar.py` e `Classificar.gs`) para os dois continuarem iguais.

## Arquivo HTML avulso (versão anterior)

Arquivo único `painel_ics_2026.html` (Tailwind + Chart.js via jsDelivr, dados embutidos em `RAW_DATA`),
feito para colar em **Google Sites › Inserir › Incorporar › Incorporar código**. Os dados ficam congelados no
momento em que o arquivo é gerado.

## Fonte

Mesma combinação do Detalhamento do Daily NCC:

- **Lista de ICs, Severidade, Definição do INC, Fim do Impacto, Origem, Título e Abrangência:** Daily de cada mês ›
  aba **IC + SEV 3** (a fonte oficial de ICs do Daily NCC; já traz os rebaixamentos a SEV 3). Novembro
  `1i-opX8-qhJsRJDkW2J5fuy4DbHNDvzIBHtwdQ9Ruf9Y`, dezembro `14CicSbsa__P-2gWUvAdYZYUWYgkz8JN1ASN76e_0xlo`.
- **Impacto, Ofensor e Solução Aplicada:** planilha **Incidentes_Atual_V2**
  (`1RG03SzEB58sBnuW-ZX_nxcUyAUoQc14oidNXHJ0B-Vs`), aba **RegistroINC**, ligada pelo número do INC.
- IC da Daily sem linha na RegistroINC: Tratativa = "Sem registro"; Causa e Tecnologia saem só de regra apoiada na
  Origem ou no Título, senão "Sem registro". Esses ICs contam nos totais e ficam fora do radar, dos rankings de causa
  e tecnologia e dos destaques.
- Versão de 16/12/2026: 129 ICs (SEV 0 59 · SEV 1 22 · SEV 3 48), aberturas de 03/11 a 15/12/2026; KPIs, radar,
  destaques, gráficos e tabela conferidos com conta independente. Cópias em `base/daily_ic_sev3_2026-12-16.json` e
  `base/registroinc_2026-12-16.json`.

## Como gerar de novo

1. Pegar o JSON da API do Sheets da aba IC + SEV 3 de cada Daily e da RegistroINC (ou exportar a RegistroINC em
   CSV/XLSX).
2. `python gerar_painel.py --daily <ic_sev3.json> [--daily <outro_mes.json>] <registroinc> [saida.html]` (padrão:
   `painel_ics_2026.html` nesta pasta). Sem `--daily`, usa só a RegistroINC.
3. Abrir o HTML no navegador para conferir e colar o conteúdo no bloco "Incorporar código" do Google Sites.

Para ver localmente pelo painel do Claude: `.claude/launch.json` › `painel-ics` (serve esta pasta em
`http://localhost:8765`).

## Regras de dados (`classificar.py`)

- **Datas:** aceita `AAAA-MM-DD HH:MM[:SS]` e `DD/MM/AAAA HH:MM[:SS]`, tira sufixos como `[BR]`.
  Ano digitado errado em uma das pontas é corrigido quando a outra ponta deixa claro (ex.: abertura 06/12/2023 com
  encerramento 06/12/2026; encerramento 09/12/2029). Esses ICs têm `anoCorrigido = true`.
- **Duração (h):** encerramento − abertura; negativa vira vazia (não entra na mediana/média).
- **Semana:** `SNN (DD/MM)`: semana ISO e a segunda-feira da semana de abertura.
- **Natureza:** Origem começando com Sim/Sí/Si = Tecnologia; o resto (Não/No - …, Indefinido) = Não Tecnologia.
- **Subcategoria, Operação, Macroprocesso, Tratativa, Sintoma, Causa Raiz Agrupada e Tecnologia:** regras por
  palavra (prefixo de palavra, com fim de palavra nos nomes curtos como Gera, Saga, OTM, UPS) em Título, Abrangência,
  Impacto, Ofensor e Solução, na ordem em que aparecem no arquivo. A primeira regra que casa define o valor.
  - Operação: tipos citados na Abrangência (CD/PEA/PA Light/Armazém, HUB, Fábrica; mais de um = Múltiplas). Sem tipo na
    Abrangência, vale o começo do Impacto ("CD …", "HUB …"). Depois, título de captação = Captação; o resto =
    Corporativo / Outros.
  - Sintoma logístico: vale o primeiro verbo citado no Impacto (separar → Separação; receber → Recebimento;
    faturar/expedir → Faturamento / Expedição). Só para operações logísticas.
  - Tratativa: correção estrutural (expansão, TVARV, scaling, Webconfig, nova versão, troca/substituição, ajuste de
    registro/alcance) = Causa Raiz Tratada; rollback, reinício, limpeza, reprocessamento, estorno, "sem intervenção",
    "via RCA", paliativo = Apenas Sintoma.
- **Origem curta** (ranking de origens): Origem sem o prefixo "Não -"/"No -" (hífen ou travessão); mesma palavra com maiúsculas
  diferentes vira a grafia mais usada.

## Interações

Clique em barra de gráfico, linha de ranking, card/linha do radar ou card de insight = filtra o painel inteiro;
clique de novo = remove. Os chips mostram também os filtros que não têm dropdown (Local, Origem, Macroprocesso).
O ranking de tecnologias ignora o filtro de Natureza, para os dois lados ficarem sempre visíveis.
CSV: UTF-8 com BOM, separador `;`, só o recorte filtrado (filtros + busca).

## Histórico jan–out/2026 (21/12/2026)

Até outubro a lista vem do **Incidentes_Legado_Ate_Outubro2026** (`1PlCM6BTdHFso7ZgA48uk60M0_YwA-SIfltHP-N4RIN4`, aba RegistroINC), que já traz impacto, ofensor e solução na própria linha (`lerLegadoIcs_` em Codigo.gs, `CONFIG_ICS.LEGADO`). De novembro em diante segue a Daily › IC + SEV 3 + Incidentes_Atual_V2. Só SEV 0, 1 e 3; 706 ICs de jan a out + 142 de nov e dez = 848. Ficam de fora 2 linhas do legado sem severidade válida (INC0847608 "?" e INC1073553 "P1") e 1 linha repetida (INC1053155). Código salvo no editor do painel e no Daily NCC (Index.html); falta publicar a nova versão de cada um.

> 21/12/2026: este app separado foi substituído pela Análise de ICs dentro do Daily NCC (AnaliseIcs.gs + PainelIcs.html). Mudanças futuras de regra vão no Daily NCC.
