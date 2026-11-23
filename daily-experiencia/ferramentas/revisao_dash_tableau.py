"""Pedidos da "Revisão dos Dash no Tableau" e da "Lista de Desejos_Tableau" (gera uma nova versão; a de entrada não muda).

1. crm_atendimento: o painel "Dynamics Consolidado" vira "CRM Atendimento" (traz Dynamics e Service Cloud), com o título
   do cabeçalho junto.
2. sem_rechamada: os gráficos de rechamada saem do CRM Atendimento até a lógica ser revista para o Service Cloud
   (Rechamada Mes, % Rechamada 6 meses, Tabela Rechamada, Tabela de Tarefas Rechamada e o botão que mostrava a tabela).
   O espaço vai para as três visões "SLA ... por Fase", que agora têm uma barra por mês (tres_meses_tableau.py), e a
   Base de Término Real desce. As planilhas saem do workbook; a fonte "Dynamics - Base para Rechamada", que só elas
   usavam, também.
3. tpr: "SLA Primeiro Contato" do WhatsApp passa a se chamar TPR (Tempo de Primeira Resposta), como no book, com a meta
   no título (95% em até 5 min). Vale para títulos e nomes dos cálculos; o campo da fonte continua o mesmo.
4. dados_ate: todo painel (menos a Ficha e os Indicadores 2025, que é histórico) ganha no canto do cabeçalho
   "Dados até dd/mm/aaaa às hh:mm", a data mais recente da fonte principal do painel. Substitui o "Última atualização"
   (<Data Update Time>) dos Indicadores 2026 e do WhatsApp Consolidado: esse horário é o da atualização da extração no
   Tableau Cloud, que aparece em UTC (3 horas a mais), e só estava em dois painéis. A data dos próprios dados está no
   horário de Brasília e mostra também a data de corte de cada fonte.
5. tmo_em_dias: os gráficos de TMO do MKT (WhatsApp, Email EXP CB, Email Lojas) mostram o tempo em dias com uma casa
   ("2,4 dias") em vez de horas:minutos:segundos. As tabelas dos Indicadores 2026 continuam em horas, como no contrato.
6. abas: as abas ficam agrupadas pelas visões da aba "Separação de Abas" da Lista de Desejos, com uma cor por grupo:
   daily/overview, backlog e Service Now, excelência, operacional e histórico.

Uso (a partir da pasta daily-experiencia):
  .venv\\Scripts\\python.exe ferramentas\\revisao_dash_tableau.py <entrada.twbx> <saída.twbx>
"""
import copy
import random
import re
import sys
import uuid
import zipfile
from pathlib import Path

from lxml import etree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from unificar_paineis_tableau import novo_calculo, renomear_painel  # noqa: E402
from redesenho_tableau import CORES_META, estilo_da_fonte  # noqa: E402

CRM_ANTIGO, CRM_NOVO = "Dynamics Consolidado", "CRM Atendimento"
CABECALHO_ANTIGO, CABECALHO_NOVO = "DYNAMICS CONSOLIDADO", "CRM ATENDIMENTO"

RECHAMADA = ["Rechamada Mes", "% Rechamada 6 meses", "Tabela Rechamada", "Tabela de Tarefas Rechamada"]
BOTAO_RECHAMADA = "Ocultar Tabela"  # legenda do botão que mostrava/ocultava a Tabela de Tarefas Rechamada
# CRM Atendimento (unidades de 1/100000 da altura do painel): cada visão por fase cresce e a tabela desce
POR_FASE = ["Dynamics CB+CF - SLA Cliente por Fase", "Dynamics CB+CF - SLA EXP por Fase",
            "Dynamics CB+CF - SLA 5h por Fase"]
ALTURA_POR_FASE = 10000
TABELA_ENCERRADO = "Dynamics CB+CF Tabela Encerrado"

TPR = "TPR – Tempo de Primeira Resposta"
TITULOS_TPR = {
    # planilha -> [(texto antigo do trecho do título, texto novo)]
    # a meta vai para o subtítulo: no título, a zona do Whats - Detalhes quebrava a linha em "5 / min"
    "Whats GN SLA Primeiro Contato": [("SLA Primeiro Contato", TPR),
                                      ("  mês atual, anterior e de comparação · cor pela meta",
                                       "  meta 95% em até 5 min · 3 meses · cor pela meta")],
    "WhatsApp Consolidado SLA Prim. Cont.": [("WhatsApp SLA Primeiro Contato", f"WhatsApp {TPR}"),
                                             ("95%", "95% em até 5 min")],
    "Tb SLA WhatsApp": [("WhatsApp SLA Primeiro Contato", f"WhatsApp {TPR}")],
    "Tab. Ind. WhatsApp SLA 1º Cont.": [("WhatsApp SLA Primeiro Contato", f"WhatsApp {TPR}")],
}
# trechos de título que saem: o horário da extração, agora no "Dados até" do cabeçalho
TITULO_SEM_ATUALIZACAO = {"WhatsApp Consolidado SLA Prim. Cont.": ["Atualizado em: ", "<Data Update Time>"]}

# painel -> (fonte, campo de data) para o "Dados até"
DADOS_ATE = {
    "Indicadores 2026": ("MKT BRASIL - WhatsApp", "Data Contato"),
    "MKT Whats Consolidado": ("MKT BRASIL - WhatsApp", "Data Contato"),
    "Whats - Detalhes": ("MKT Whats Detalhes", "Data Contato"),
    "MKT Email EXPCB": ("MKT Email Experiencia CB", "Data Contato"),
    "Email Lojas - Detalhes": ("MKT Emails de Lojas", "Data Contato"),
    CRM_NOVO: ("Dynamics - Termino Real", "Data"),
    "Dynamics Backlog": ("Dynamics - Termino Real", "Data"),
    "Retrabalho": ("Dynamics - Termino Real", "Data"),
    "Solicitações": ("Experiencia Brasil Nivel", "Data"),
    "Retenção Dia": ("Experiencia Brasil Nivel", "Data"),
    "Chamados Service Now": ("EXPBR - Chamados Servicenow", "Aberto em"),
    "Backlog MKT": ("Histórico Backlog Diário", "Carimbo Tempo"),
    "Requisições Eventuais": ("Requisição Eventual EXP BR", "Data"),
    "Proativos": ("Exp Brasil Dynatrace", "Data"),
    "Resenhas": ("Resenhas EXP BR AppSheets", "Data Avaliação"),
    "Resenhas Visão Executiva": ("Resenhas Brasil", "Data Avaliação"),
}
ATUALIZACAO_ANTIGA = "Data Atualização"  # planilha do <Data Update Time> nos Indicadores 2026
# px; a margem deixa livre o selo do canto direito; a faixa escura do cabeçalho tem 65 px em todos os fundos
LARGURA_DADOS_ATE, MARGEM_DIREITA, ALTURA_CABECALHO = 230, 95, 62

TMO_PLANILHAS = ["TMO WhatsApp MKT", "TMO Email EXP CB", "TMO Email APP Natura"]
TMO_LEGENDA_ANTIGA, TMO_LEGENDA_NOVA = "Tempo Médio", "Tempo Médio (dias)"

# grupos de abas (aba "Separação de Abas"): nome, cor, painéis em ordem
ABAS = [
    ("início", None, ["Ficha de Relatório"]),
    ("daily / overview", "#17927d", ["Indicadores 2026", "MKT Whats Consolidado", "Whats - Detalhes", "MKT Email EXPCB",
                                     "Email Lojas - Detalhes", CRM_NOVO, "Solicitações", "Requisições Eventuais",
                                     "Proativos", "Resenhas", "Resenhas Visão Executiva"]),
    ("backlog e Service Now", "#dec77b", ["Backlog MKT", "Dynamics Backlog", "Chamados Service Now"]),
    ("excelência", "#6e597f", ["Retrabalho"]),
    ("operacional", "#4f779a", ["Retenção Dia"]),
    ("histórico", "#a65200", ["Indicadores 2025"]),
]


def novo_uuid():
    return "{" + str(uuid.UUID(int=random.getrandbits(128), version=4)).upper() + "}"


def fontes_por_legenda(raiz):
    return {d.get("caption"): d for d in raiz.find("datasources") if d.get("caption")}


def painel(raiz, nome):
    return next(d for d in raiz.find("dashboards") if d.get("name") == nome)


def janela(raiz, nome):
    return next((w for w in raiz.find("windows") if w.get("name") == nome), None)


def remover_planilhas(raiz, nomes):
    """Tira as planilhas do workbook: definição, janela, miniatura, pontos de vista e ações que partem delas."""
    nomes = set(nomes)
    for grupo in ("worksheets", "windows", "thumbnails"):
        g = raiz.find(grupo)
        for e in list(g) if g is not None else []:
            if e.get("name") in nomes:
                g.remove(e)
    for vp in list(raiz.iter("viewpoint")):
        if vp.get("name") in nomes:
            vp.getparent().remove(vp)
    acoes = raiz.find("actions")
    removidas = []
    for a in list(acoes) if acoes is not None else []:
        origem = a.find("source")
        if origem is not None and origem.get("worksheet") in nomes:
            acoes.remove(a)
            removidas.append(a.get("caption") or a.get("name"))
    return removidas


def remover_fontes_sem_uso(raiz):
    usos = "".join(etree.tostring(raiz.find(g)).decode("utf-8")
                   for g in ("worksheets", "dashboards", "windows", "actions") if raiz.find(g) is not None)
    fontes = raiz.find("datasources")
    sem_uso = [d for d in fontes if d.get("name") != "Parameters" and d.get("name") not in usos]
    for d in sem_uso:
        fontes.remove(d)
    return [d.get("caption") for d in sem_uso]


# --- 1 e 2: CRM Atendimento sem rechamada -----------------------------------------------------------------------

def crm_atendimento(raiz):
    renomear_painel(raiz, CRM_ANTIGO, CRM_NOVO)
    trocas = 0
    for run in painel(raiz, CRM_NOVO).iter("run"):
        if (run.text or "").strip() == CABECALHO_ANTIGO:
            run.text = run.text.replace(CABECALHO_ANTIGO, CABECALHO_NOVO)
            trocas += 1
    print(f"+ {CRM_ANTIGO} -> {CRM_NOVO} (cabeçalho em {trocas} layouts)")


def mover(zona, dy=0, dh=0):
    """Desce a zona e tudo dentro dela dy unidades; a zona e as filhas diretas crescem dh."""
    for z in zona.iter("zone"):
        z.set("y", str(int(z.get("y")) + dy))
    zona.set("h", str(int(zona.get("h")) + dh))
    for filha in zona.findall("zone"):
        filha.set("h", str(int(filha.get("h")) + dh))


def sem_rechamada(raiz):
    p = painel(raiz, CRM_NOVO)
    botoes = [z for z in p.iter("zone") if z.get("type-v2") == "dashboard-object"
              and any(c.text == BOTAO_RECHAMADA for c in z.iter("caption"))]
    alvo = [z for z in p.iter("zone") if z.get("name") in RECHAMADA] + botoes
    pais = []
    for z in alvo:
        pais.append(z.getparent())
        z.getparent().remove(z)
    # contêineres que ficaram vazios com a remoção
    for pai in pais:
        while (pai.tag == "zone" and pai.getparent() is not None
               and pai.get("type-v2") in ("layout-flow", "layout-basic") and not pai.findall("zone")):
            avo = pai.getparent()
            avo.remove(pai)
            pai = avo
    print(f"- rechamada: {len(alvo)} zonas saem do {CRM_NOVO} ({len(botoes)} botões)")
    acoes = remover_planilhas(raiz, RECHAMADA)
    print(f"  planilhas removidas: {RECHAMADA}; ações removidas: {acoes}")

    # novo arranjo do layout de desktop: as visões por fase crescem e a Base de Término Real desce
    zonas = p.find("zones")
    def conteiner_de(nome):
        # a zona da planilha, não as de filtro (que levam o nome da planilha de onde vem o filtro)
        z = next(z for z in zonas.iter("zone") if z.get("name") == nome and not z.get("type-v2"))
        pai = z.getparent()
        return pai if pai.get("type-v2") == "layout-flow" and pai.getparent() is zonas else z
    blocos = [conteiner_de(n) for n in POR_FASE]
    tabela = conteiner_de(TABELA_ENCERRADO)
    descer = 0
    for bloco in sorted(blocos, key=lambda z: int(z.get("y"))):
        cresce = ALTURA_POR_FASE - int(bloco.get("h"))
        mover(bloco, dy=descer, dh=cresce)
        descer += cresce
    mover(tabela, dy=descer)
    fim = int(tabela.get("y")) + int(tabela.get("h"))
    if fim > 99000:
        raise SystemExit(f"A Base de Término Real passaria do fim do painel ({fim})")
    print(f"  visões por fase com altura {ALTURA_POR_FASE}; Base de Término Real desce {descer} (termina em {fim})")


# --- 3: TPR -----------------------------------------------------------------------------------------------------

def tpr(raiz):
    planilhas = {w.get("name"): w for w in raiz.find("worksheets")}
    for nome, trocas in TITULOS_TPR.items():
        runs = list(planilhas[nome].find("layout-options/title").iter("run"))
        for antigo, novo in trocas:  # trecho do texto, porque alguns trechos terminam em espaço não separável
            run = next(r for r in runs if antigo in (r.text or ""))
            run.text = run.text.replace(antigo, novo)
        for trecho in TITULO_SEM_ATUALIZACAO.get(nome, []):
            run = next(r for r in runs if r.text == trecho)
            run.getparent().remove(run)
        print(f"+ TPR no título de {nome}")
    legendas = 0
    for c in raiz.iter("column"):
        legenda = c.get("caption") or ""
        if c.find("calculation") is not None and "SLA Primeiro Contato" in legenda:
            c.set("caption", legenda.replace("SLA Primeiro Contato", "TPR"))
            legendas += 1
    print(f"  {legendas} cálculos renomeados (… SLA Primeiro Contato … -> … TPR …)")


# --- 4: Dados até -----------------------------------------------------------------------------------------------

def formula_dados_ate(campo):
    d = f"MAX([{campo}])"
    hh, mi = f"DATEPART('hour', {d})", f"DATEPART('minute', {d})"

    def dois(x):
        return f'RIGHT("0" + STR({x}), 2)'
    data = f'{dois(f"DAY({d})")} + "/" + {dois(f"MONTH({d})")} + "/" + STR(YEAR({d}))'
    hora = f'{dois(hh)} + ":" + {dois(mi)}'
    sem_hora = f"{hh} = 0 AND {mi} = 0"
    return f'"Dados até " + {data} + (IF {sem_hora} THEN "" ELSE " às " + {hora} END)'


def definicao_do_campo(ds, campo):
    nome = f"[{campo}]"
    existente = next((c for c in ds.findall("column") if c.get("name") == nome), None)
    if existente is not None:
        return copy.deepcopy(existente)
    registro = next(m for m in ds.find("connection/metadata-records")
                    if m.get("class") == "column" and m.findtext("local-name") == nome)
    return etree.Element("column", datatype=registro.findtext("local-type"), name=nome, role="dimension",
                         type="ordinal")


def planilha_dados_ate(raiz, ds, campo, modelo_janela):
    nome = f"Dados até - {ds.get('caption')}"
    if any(w.get("name") == nome for w in raiz.find("worksheets")):
        return nome
    calc = etree.Element("column", caption=f"Dados até ({campo})", datatype="string", name=novo_calculo(),
                         role="measure", type="nominal")
    etree.SubElement(calc, "calculation", {"class": "tableau", "formula": formula_dados_ate(campo)})
    colunas = ds.findall("column")
    (colunas[-1] if colunas else ds.find("connection")).addnext(calc)

    ds_nome = ds.get("name")
    instancia = f"[usr:{calc.get('name').strip('[]')}:nk]"
    ws = etree.Element("worksheet", name=nome)
    table = etree.SubElement(ws, "table")
    view = etree.SubElement(table, "view")
    fontes = etree.SubElement(view, "datasources")
    etree.SubElement(fontes, "datasource", caption=ds.get("caption"), name=ds_nome)
    dep = etree.SubElement(view, "datasource-dependencies", datasource=ds_nome)
    dep.append(definicao_do_campo(ds, campo))
    dep.append(copy.deepcopy(calc))
    etree.SubElement(dep, "column-instance", column=calc.get("name"), derivation="User", name=instancia,
                     pivot="key", type="nominal")
    etree.SubElement(view, "aggregation", value="true")
    estilo = etree.SubElement(table, "style")
    celula = etree.SubElement(estilo, "style-rule", element="cell")
    etree.SubElement(celula, "format", attr="text-align", value="right")
    etree.SubElement(celula, "format", attr="vertical-align", value="center")
    # numa tabela de texto a cor e a fonte vêm da célula (como nas tabelas dos Indicadores 2026), não do rótulo
    etree.SubElement(celula, "format", attr="color", value="#ffffff")
    etree.SubElement(celula, "format", attr="font-weight", value="bold")
    etree.SubElement(celula, "format", attr="font-size", value="9")
    fundo = etree.SubElement(estilo, "style-rule", element="table")
    etree.SubElement(fundo, "format", attr="background-color", value="#00000000")
    panes = etree.SubElement(table, "panes")
    pane = etree.SubElement(panes, "pane", {"selection-relaxation-option": "selection-relaxation-allow"})
    etree.SubElement(etree.SubElement(pane, "view"), "breakdown", value="auto")
    etree.SubElement(pane, "mark", {"class": "Text"})
    etree.SubElement(etree.SubElement(pane, "encodings"), "text", column=f"[{ds_nome}].{instancia}")
    # o esquema do Tableau exige a dica antes do rótulo
    dica = etree.SubElement(etree.SubElement(pane, "customized-tooltip"), "formatted-text")
    run = etree.SubElement(dica, "run")
    run.text = f"Data mais recente de {campo} na fonte {ds.get('caption')} (horário de Brasília)"
    rotulo = etree.SubElement(etree.SubElement(pane, "customized-label"), "formatted-text")
    run = etree.SubElement(rotulo, "run", bold="true", fontcolor="#ffffff", fontsize="8")
    run.text = f"<[{ds_nome}].{instancia}>"
    # numa marca de texto, a cor que vale é a da marca, não a do rótulo: sem isto o texto sai escuro no cabeçalho
    marca = etree.SubElement(etree.SubElement(pane, "style"), "style-rule", element="mark")
    etree.SubElement(marca, "format", attr="mark-labels-show", value="true")
    etree.SubElement(marca, "format", attr="mark-color", value="#ffffff")
    etree.SubElement(table, "rows")
    etree.SubElement(table, "cols")
    etree.SubElement(ws, "simple-id", uuid=novo_uuid())
    raiz.find("worksheets").append(ws)

    nova_janela = copy.deepcopy(modelo_janela)
    nova_janela.set("name", nome)
    nova_janela.find("simple-id").set("uuid", novo_uuid())
    for vp in nova_janela.iter("viewpoint"):
        vp.getparent().remove(vp)
    raiz.find("windows").append(nova_janela)
    return nome


def zona_dados_ate(p, nome_planilha):
    zonas = p.find("zones")
    largura, altura = int(p.find("size").get("maxwidth")), int(p.find("size").get("maxheight"))
    w = round(LARGURA_DADOS_ATE / largura * 100000)
    x = 100000 - w - round(MARGEM_DIREITA / largura * 100000)
    y, h = 0, round(ALTURA_CABECALHO / altura * 100000)
    proximo_id = 1 + max(int(z.get("id")) for z in p.iter("zone") if z.get("id"))
    zona = etree.SubElement(zonas, "zone", h=str(h), id=str(proximo_id), name=nome_planilha, **{"show-title": "false"},
                            w=str(w), x=str(x), y=str(max(0, y)))
    estilo = etree.SubElement(zona, "zone-style")
    for attr, valor in [("border-color", "#000000"), ("border-style", "none"), ("border-width", "0"), ("margin", "0"),
                        ("padding", "0")]:
        etree.SubElement(estilo, "format", attr=attr, value=valor)
    return zona


def viewpoint(raiz, nome_painel, nome_planilha):
    j = janela(raiz, nome_painel)
    vps = j.find("viewpoints") if j is not None else None
    if vps is not None and not any(v.get("name") == nome_planilha for v in vps):
        # "ajustar à exibição inteira": sem isso a célula de texto fica estreita e o texto sai cortado ("Dados a..")
        etree.SubElement(etree.SubElement(vps, "viewpoint", name=nome_planilha), "zoom", type="entire-view")


def dados_ate(raiz):
    fontes = fontes_por_legenda(raiz)
    modelo_janela = janela(raiz, ATUALIZACAO_ANTIGA)
    for nome_painel, (fonte, campo) in DADOS_ATE.items():
        p = painel(raiz, nome_painel)
        ws = planilha_dados_ate(raiz, fontes[fonte], campo, modelo_janela)
        antigas = [z for z in p.iter("zone") if z.get("name") == ATUALIZACAO_ANTIGA]
        if antigas:  # Indicadores 2026: a planilha nova ocupa o lugar da antiga, em todos os layouts
            for z in antigas:
                z.set("name", ws)
                z.set("show-title", "false")
        else:
            zona_dados_ate(p, ws)
        viewpoint(raiz, nome_painel, ws)
        print(f"+ {nome_painel}: {ws} ({campo})")
    remover_planilhas(raiz, [ATUALIZACAO_ANTIGA])
    print(f"- planilha {ATUALIZACAO_ANTIGA} removida")


# --- 5: TMO em dias ---------------------------------------------------------------------------------------------

def tmo_em_dias(raiz):
    planilhas = {w.get("name"): w for w in raiz.find("worksheets")}
    novos = {}
    for nome in TMO_PLANILHAS:
        ws = planilhas[nome]
        view = ws.find("table/view")
        for dep in view.findall("datasource-dependencies"):
            antigo = next((c for c in dep.findall("column") if c.get("caption") == TMO_LEGENDA_ANTIGA
                           and "3600" in (c.find("calculation").get("formula") if c.find("calculation") is not None
                                          else "")), None)
            if antigo is None:
                continue
            ds_nome = dep.get("datasource")
            ds = next(d for d in raiz.find("datasources") if d.get("name") == ds_nome)
            segundos = re.search(r"AVG\((\[[^\]]+\])\)", antigo.find("calculation").get("formula")).group(1)
            if ds_nome not in novos:
                decimos = f"INT(ROUND(AVG({segundos}) / 8640))"  # décimos de dia
                calc = etree.Element("column", caption=TMO_LEGENDA_NOVA, datatype="string", name=novo_calculo(),
                                     role="measure", type="nominal")
                etree.SubElement(calc, "calculation", {
                    "class": "tableau",
                    "formula": f'STR(INT({decimos} / 10)) + "," + STR({decimos} % 10) + " dias"'})
                ds.findall("column")[-1].addnext(calc)
                novos[ds_nome] = calc
            calc = novos[ds_nome]
            antiga_inst = f"[usr:{antigo.get('name').strip('[]')}:nk]"
            nova_inst = f"[usr:{calc.get('name').strip('[]')}:nk]"
            dep.insert(0, copy.deepcopy(calc))
            etree.SubElement(dep, "column-instance", column=calc.get("name"), derivation="User", name=nova_inst,
                             pivot="key", type="nominal")
            trocas = 0
            for e in ws.iter():
                if e.getparent() is dep:
                    continue
                for a, v in list(e.attrib.items()):
                    if antiga_inst in v:
                        e.set(a, v.replace(antiga_inst, nova_inst))
                        trocas += 1
                if e.text and antiga_inst in e.text:
                    e.text = e.text.replace(antiga_inst, nova_inst)
                    trocas += 1
            # o rótulo "Tempo Médio:" da dica passa a dizer a unidade
            for run in ws.iter("run"):
                if run.text == f"{TMO_LEGENDA_ANTIGA}:\t":
                    run.text = f"{TMO_LEGENDA_NOVA}:\t"
            titulo = ws.find("layout-options/title")
            ultimo = list(titulo.iter("run"))[-1] if titulo is not None else None
            if ultimo is not None and "em dias" not in (ultimo.text or ""):
                ultimo.text = (ultimo.text or "").rstrip() + " · em dias"
            print(f"+ {nome}: TMO em dias ({trocas} referências)")


# --- 7: cores da meta -----------------------------------------------------------------------------------------

def declarar_na_fonte(ds, instancia):
    """Põe a column-instance na fonte em ordem alfabética, como o Tableau grava. No fim da lista, fora de ordem, a
    tabela (extensão "table") do MKT WhatsApp Consolidado deixava de carregar."""
    instancias = ds.findall("column-instance")
    depois = next((ci for ci in instancias if ci.get("name") > instancia.get("name")), None)
    if depois is not None:
        depois.addprevious(instancia)
    else:
        (instancias[-1] if instancias else ds.findall("column")[-1]).addnext(instancia)


# Fontes em que a declaração derruba as tabelas (extensão "table") da própria fonte, mesmo em ordem alfabética: na
# MKT Brasil Completo Nivel, as bases de cálculo da Retenção do Email Lojas e do Email EXP CB saíam em branco
# (renderização de 23/11/2026). Nas outras fontes as tabelas continuaram aparecendo. Aqui o status fica como na v11 e
# a Retenção Resolvidos do e-mail continua azul.
FONTES_SEM_DECLARACAO = {"MKT Brasil Completo Nivel"}


def cores_da_meta(raiz):
    """Todo status de meta usado em cor precisa, na fonte, do mapa de cores e da declaração do campo
    (column-instance): o mapa só vale para um campo declarado na fonte. Sem um dos dois, o Tableau usa a paleta
    padrão (azul, laranja e vermelho em ordem alfabética), como acontecia com a Retenção Resolvidos do e-mail, que
    nem tinha o mapa."""
    fontes = {d.get("name"): d for d in raiz.find("datasources")}
    usados = {c.get("column") for c in raiz.find("worksheets").iter("color") if c.get("column")}
    corrigidos = []
    for coluna in sorted(usados):
        m = re.fullmatch(r"\[([^\]]+)\]\.(\[usr:([^:\]]+):nk\])", coluna or "")
        if not m or m.group(1) not in fontes:
            continue
        ds, inst, calc = fontes[m.group(1)], m.group(2), m.group(3)
        if ds.get("caption") in FONTES_SEM_DECLARACAO:
            continue
        col = next((c for c in ds.findall("column") if c.get("name") == f"[{calc}]"), None)
        if col is None or not (col.get("caption") or "").startswith("Status Meta"):
            continue
        mudou = []
        if not any(e.get("field") == inst for e in ds.iter("encoding")):
            cor = etree.SubElement(estilo_da_fonte(ds), "encoding", attr="color", field=inst, type="palette")
            for valor, hexa in CORES_META.items():
                etree.SubElement(etree.SubElement(cor, "map", to=hexa), "bucket").text = f'"{valor}"'
            mudou.append("mapa")
        if not any(ci.get("name") == inst for ci in ds.findall("column-instance")):
            declarar_na_fonte(ds, etree.Element("column-instance", column=col.get("name"), derivation="User",
                                                name=inst, pivot="key", type="nominal"))
            mudou.append("declaração")
        if mudou:
            corrigidos.append(f"{col.get('caption')} ({' e '.join(mudou)})")
    print(f"+ cores da meta: {corrigidos}")


# --- 6: abas ----------------------------------------------------------------------------------------------------

def abas(raiz):
    janelas = raiz.find("windows")
    paineis = {j.get("name"): j for j in janelas if j.get("class") == "dashboard"}
    ordem = [n for _, _, nomes in ABAS for n in nomes]
    faltam = set(paineis) - set(ordem)
    sobram = set(ordem) - set(paineis)
    if faltam or sobram:
        raise SystemExit(f"Abas fora dos grupos: {sorted(faltam)}; grupos sem aba: {sorted(sobram)}")
    for _, cor, nomes in ABAS:
        for n in nomes:
            if cor:
                paineis[n].set("tab-color", cor)
            elif "tab-color" in paineis[n].attrib:
                del paineis[n].attrib["tab-color"]
    # as janelas dos painéis entram na ordem dos grupos, nas posições que painéis ocupavam; as das planilhas não mudam
    fila = iter(ordem)
    nova = [paineis[next(fila)] if j.get("class") == "dashboard" else j for j in list(janelas)]
    for j in list(janelas):
        janelas.remove(j)
    for j in nova:
        janelas.append(j)
    print("+ abas: " + " | ".join(f"{g}: {', '.join(n)}" for g, _, n in ABAS))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    random.seed(20261119)
    entrada, saida = Path(sys.argv[1]), Path(sys.argv[2])
    with zipfile.ZipFile(entrada) as z:
        twb = next(n for n in z.namelist() if n.lower().endswith(".twb") and "/" not in n)
        raiz = etree.fromstring(z.read(twb), etree.XMLParser(huge_tree=True))
        outros = {i.filename: (i, z.read(i.filename)) for i in z.infolist() if i.filename != twb}

    crm_atendimento(raiz)
    sem_rechamada(raiz)
    tpr(raiz)
    dados_ate(raiz)
    tmo_em_dias(raiz)
    abas(raiz)
    cores_da_meta(raiz)
    print(f"Fontes sem uso removidas: {remover_fontes_sem_uso(raiz)}")

    # nada pode apontar para planilha que saiu
    planilhas = {w.get("name") for w in raiz.find("worksheets")}
    paineis = {d.get("name") for d in raiz.find("dashboards")}
    soltas = sorted({z.get("name") for d in raiz.find("dashboards") for z in d.iter("zone")
                     if z.get("name") and not z.get("type-v2") and z.get("name") not in planilhas}
                    | {z.get("name") for d in raiz.find("dashboards") for z in d.iter("zone")
                       if z.get("type-v2") == "filter" and z.get("name") and z.get("name") not in planilhas})
    janelas_soltas = sorted(j.get("name") for j in raiz.find("windows") if j.get("name") not in planilhas | paineis)
    if soltas or janelas_soltas:
        raise SystemExit(f"Zonas sem planilha: {soltas}; janelas sem planilha: {janelas_soltas}")

    texto = etree.tostring(raiz, encoding="utf-8", xml_declaration=True)
    etree.fromstring(texto, etree.XMLParser(huge_tree=True))
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(saida.with_suffix(".twb").name, texto)
        for item, conteudo in outros.values():
            z.writestr(item, conteudo)
    print(f"Gravado em {saida}")


if __name__ == "__main__":
    main()
