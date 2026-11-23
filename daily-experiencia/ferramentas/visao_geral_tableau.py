r"""Indicadores contratuais em 3 meses, painel "Visão Geral" e faixa nova nas Resenhas (gera uma nova versão).

Pedidos da reunião de 19/11/2026:
1. contratuais: cada indicador da tabela "Indicadores 2026" (contratuais e de monitoração) ganha uma planilha no desenho
   dos indicadores com meta: uma barra por mês (o atual, o anterior e o do "Mês de comparação", por padrão o retrasado),
   meta pontilhada e cor pela meta. A planilha nova é uma cópia da tabela, com a mesma fonte, os mesmos filtros e a
   mesma medida, então o número é o da tabela; muda só o período (os 3 meses no lugar do ano de 2026).
2. visao_geral: painel novo "Visão Geral", logo depois da Ficha, com os indicadores do item 1 lado a lado. É a aba
   "com tudo consolidado" que faltava.
3. resenhas: no topo da aba Resenhas, o % de resenhas respondidas em até D+1 dos 4 apps juntos (3 meses) e uma tabela
   com o % de cada app e do total por semana, nas últimas 8 semanas. O resto do painel desce para dar lugar à faixa.

Metas que a tabela dos Indicadores 2026 não traz em % (E-mail N1 em até 1 hora, Notificação de Incidente em até
15 min, Resenhas em D+1) ficam em 85%, como nos outros indicadores sem meta em %, e o título diz "meta a confirmar".

Uso (a partir da pasta daily-experiencia):
  .venv\Scripts\python.exe ferramentas\visao_geral_tableau.py <entrada.twbx> <saída.twbx>
"""
import copy
import random
import re
import sys
import zipfile
from pathlib import Path

from lxml import etree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from redesenho_tableau import (ABAIXO, CORES_META, DENTRO, DERIVACOES_DE_DATA, FAIXA_ABAIXO,  # noqa: E402
                               MUITO_ABAIXO, estilo_da_fonte)
from revisao_dash_tableau import declarar_na_fonte, definicao_do_campo, janela, novo_uuid, painel  # noqa: E402
from tres_meses_tableau import PREFIXO_CALCULO, SUBTITULO_NOVO, formula, parametro_de_mes  # noqa: E402
from unificar_paineis_tableau import dependencia_parametro, filtrar_por_calculo, novo_calculo  # noqa: E402

# planilha de modelo: indicador com meta já em 3 meses (barra por mês, meta pontilhada, cor pela meta)
MODELO = "Dynamics CB+CF SLA Cliente"
M_DS = "sqlproxy.0726zx60t50r6l11r7zdg18jpu5l"
M_PCT, M_STATUS, M_DATA = "Calculation_3525140091528909145", "Calculation_4179233770361426615", "Término Real"
M_META, M_PISO = "0.84999999999999998", "0.75"

A_CONFIRMAR = "meta a confirmar"
# (tabela dos Indicadores 2026, planilha nova, título, meta, observação da meta)
CONTRATUAIS = [
    ("Tb SLA WhatsApp", "Contratual - TPR WhatsApp", "TPR – Tempo de Primeira Resposta (WhatsApp)", 0.95,
     "95% em até 5 min"),
    ("Tabela SLA Email 2026", "Contratual - TMR E-mail N1", "TMR – E-mail N1 resolvido em até 1 hora útil", 0.85,
     A_CONFIRMAR),
    ("Tb Notif. Incidente", "Contratual - Notificação de Incidente", "Notificação de Incidente em até 15 min", 0.85,
     A_CONFIRMAR),
    ("Tab. Ind. N1 2026", "Contratual - Retenção N1", "Retenção em N1", 0.70, ""),
    ("Tb CSAT", "Contratual - CSAT", "CSAT", 0.80, ""),
    ("Tb QA", "Contratual - QA", "Quality Assurance", 0.85, ""),
]
MONITORACAO = [
    ("Tb SLA Resenhas Consolidado", "Monitoração - TPA Resenhas", "TPA – Resenhas respondidas em até D+1", 0.85,
     A_CONFIRMAR),
    ("Tb SLA Cliente CRM", "Monitoração - TMR CRM", "TMR – Prazo Cliente (CRM)", 0.90, ""),
]

VISAO_GERAL = "Visão Geral"
FUNDO_VISAO_GERAL, LARGURA, ALTURA = "Image/Background 1366x1000.jpg", 1366, 1000
COR_ABA = "#17927d"  # grupo daily / overview
BORDA = "#cbd4db"
COR_SECAO = "#16293a"

RESENHAS = "Resenhas"
FUNDO_RESENHAS, FUNDO_RESENHAS_NOVO = "Image/Main Daily EXP Resenhas.png", "Image/Main Daily EXP Resenhas 1466x2690.png"
ARQUIVO_FUNDO_RESENHAS = Path(__file__).resolve().parent / "imagens" / "Main Daily EXP Resenhas 1466x2690.png"
RESENHAS_3_MESES = ("Tb SLA Resenhas Consolidado", "Resenhas - SLA D+1 todos os apps",
                    "SLA D+1 – todos os apps", 0.85, A_CONFIRMAR)
RESENHAS_SEMANAS = "Resenhas - SLA D+1 por semana"
SEMANAS = 8
FAIXA_RESENHAS = 250  # px que o painel ganha no topo
# px: tudo que começa abaixo disso desce. O filtro fica (80 px); o "Status Avaliações" do Sempre Presente começa em
# 100 px, por cima do título da seção, e desce com ela
TOPO_RESENHAS = 95
FAIXA_Y, FAIXA_H = 140, 196  # px da faixa nova, que termina antes do "Status Avaliações" deslocado (350 px)


def u(nome):
    return f"{{http://www.tableausoftware.com/xml/user}}{nome}"


def fontes(raiz):
    return {d.get("name"): d for d in raiz.find("datasources")}


def planilhas(raiz):
    return {w.get("name"): w for w in raiz.find("worksheets")}


def dependencia(view, ds_nome):
    return next(d for d in view.findall("datasource-dependencies") if d.get("datasource") == ds_nome)


def garantir(dep, elemento):
    if not any(e.tag == elemento.tag and e.get("name") == elemento.get("name") for e in dep):
        if elemento.tag == "column":
            dep.insert(0, elemento)
        else:
            dep.append(elemento)


def instancia(dep, coluna, derivacao, nome, tipo):
    garantir(dep, etree.Element("column-instance", column=coluna, derivation=derivacao, name=nome, pivot="key",
                                type=tipo))


def expressao_da_medida(inst):
    """Fórmula agregada equivalente a uma instância de medida ([usr:Calc:qk], [avg:Campo:qk] ...)."""
    m = re.fullmatch(r"\[(usr|avg|sum|cnt|ctd):(.+):qk\]", inst)
    if not m:
        raise SystemExit(f"Medida sem fórmula conhecida: {inst}")
    tipo, campo = m.groups()
    return f"[{campo}]" if tipo == "usr" else f"{dict(avg='AVG', sum='SUM', cnt='COUNT', ctd='COUNTD')[tipo]}([{campo}])"


def calculo_tres_meses(ds, data, parametro):
    legenda = f"{PREFIXO_CALCULO}{data})"
    existente = next((c for c in ds.findall("column") if c.get("caption") == legenda), None)
    if existente is not None:
        return existente
    calc = etree.Element("column", caption=legenda, datatype="boolean", name=novo_calculo(), role="dimension",
                         type="nominal")
    etree.SubElement(calc, "calculation", {"class": "tableau", "formula": formula(data, parametro.get("name"))})
    ds.findall("column")[-1].addnext(calc)
    return calc


def calculo_status(ds, expressao, titulo, meta):
    piso = round(meta - FAIXA_ABAIXO, 4)
    calc = etree.Element("column", caption=f"Status Meta {titulo} (meta {round(meta * 100)}%)", datatype="string",
                         name=novo_calculo(), role="measure", type="nominal")
    etree.SubElement(calc, "calculation", {"class": "tableau", "formula":
                     f'IF {expressao} >= {meta} THEN "{DENTRO}" ELSEIF {expressao} >= {piso} THEN "{ABAIXO}" '
                     f'ELSE "{MUITO_ABAIXO}" END'})
    ds.findall("column")[-1].addnext(calc)
    # o mapa de cores da fonte se liga a uma instância declarada na própria fonte; sem ela o Tableau usa a paleta
    # padrão (foi o que aconteceu na primeira v13: azul, laranja e vermelho em ordem alfabética)
    declarar_na_fonte(ds, etree.Element("column-instance", column=calc.get("name"), derivation="User",
                                        name=f"[usr:{calc.get('name').strip('[]')}:nk]", pivot="key", type="nominal"))
    cor = etree.SubElement(estilo_da_fonte(ds), "encoding", attr="color",
                           field=f"[usr:{calc.get('name').strip('[]')}:nk]", type="palette")
    for valor, hexa in CORES_META.items():
        etree.SubElement(etree.SubElement(cor, "map", to=hexa), "bucket").text = f'"{valor}"'
    return calc


def copiar_planilha(raiz, base, nome):
    ws = copy.deepcopy(base)
    ws.set("name", nome)
    ws.find("simple-id").set("uuid", novo_uuid())
    for e in ws.findall("repository-location"):  # é do original publicado
        ws.remove(e)
    base.addnext(ws)
    j = copy.deepcopy(janela(raiz, base.get("name")))
    j.set("name", nome)
    j.set("hidden", "true")
    j.find("simple-id").set("uuid", novo_uuid())
    for vp in list(j.iter("viewpoint")):
        vp.getparent().remove(vp)
    raiz.find("windows").append(j)
    return ws


def tirar_filtros_de_data(ws, ds_nome, data):
    """Tira os filtros de ano/mês/dia (e as seleções de ações) sobre a data; devolve as colunas tiradas."""
    view = ws.find("table/view")
    padrao = re.compile(r"\[(?:%s):%s:(?:ok|qk)\]" % ("|".join(DERIVACOES_DE_DATA + ("none",)), re.escape(data)))
    tiradas = []
    for f in list(view.findall("filter")):
        col = re.sub(r"^\[[^\]]+\]\.", "", f.get("column") or "")
        if (f.get("column") or "").startswith(f"[{ds_nome}].") and (
                padrao.fullmatch(col) or (col.startswith("[Action (") and data in col)):
            tiradas.append(col)
            view.remove(f)
    slices = view.find("slices")
    for c in list(slices) if slices is not None else []:
        if re.sub(r"^\[[^\]]+\]\.", "", c.text or "") in tiradas:
            slices.remove(c)
    return tiradas


def titulo(ws, texto, meta, observacao, subtitulo):
    layout = ws.find("layout-options")
    if layout is None:
        layout = etree.Element("layout-options")
        ws.insert(0, layout)
    for t in layout.findall("title"):
        layout.remove(t)
    texto_formatado = etree.SubElement(etree.SubElement(layout, "title"), "formatted-text")
    r1 = etree.SubElement(texto_formatado, "run", bold="true", fontcolor="#000000", fontsize="11")
    r1.text = texto
    r2 = etree.SubElement(texto_formatado, "run")
    r2.text = "Æ\n"
    r3 = etree.SubElement(texto_formatado, "run", bold="true", fontsize="8")
    r3.text = f"Meta {round(meta * 100)}%" + (f" ({observacao})" if observacao else "")
    r4 = etree.SubElement(texto_formatado, "run", fontsize="8")
    r4.text = subtitulo


# --- 1. indicador em barras de 3 meses -------------------------------------------------------------------------

def kpi_tres_meses(raiz, modelo, parametro, base_nome, nome, texto, meta, observacao, subtitulo=SUBTITULO_NOVO):
    base = planilhas(raiz)[base_nome]
    ws = copiar_planilha(raiz, base, nome)
    view = ws.find("table/view")
    ds_nome = next(d.get("name") for d in view.find("datasources") if d.get("name") != "Parameters")
    ds = fontes(raiz)[ds_nome]
    medida = next(t.get("column") for t in ws.iter("text") if t.getparent().tag == "encodings")
    m_inst = re.sub(r"^\[[^\]]+\]\.", "", medida)
    data = re.search(r"\[(?:mn|my|yr):([^:\]]+):ok\]", ws.find("table/cols").text or "").group(1)

    tirar_filtros_de_data(ws, ds_nome, data)
    tres = calculo_tres_meses(ds, data, parametro)
    filtrar_por_calculo(ws, ds_nome, tres, [])
    dependencia_parametro(view, parametro)
    dep = dependencia(view, ds_nome)
    garantir(dep, definicao_do_campo(ds, data))
    instancia(dep, f"[{data}]", "MY", f"[my:{data}:ok]", "ordinal")
    status = calculo_status(ds, expressao_da_medida(m_inst), texto, meta)
    dep.insert(0, copy.deepcopy(status))
    s_inst = f"[usr:{status.get('name').strip('[]')}:nk]"
    instancia(dep, status.get("name"), "User", s_inst, "nominal")

    # tabela do modelo com os campos deste indicador
    xml = etree.tostring(modelo.find("table"), encoding="unicode")
    piso = round(meta - FAIXA_ABAIXO, 4)
    for de, para in [(f"[{M_DS}].[usr:{M_PCT}:qk]", medida), (f"[{M_DS}].[usr:{M_STATUS}:nk]", f"[{ds_nome}].{s_inst}"),
                     (f"[{M_DS}].[my:{M_DATA}:ok]", f"[{ds_nome}].[my:{data}:ok]"),
                     (f'major-spacing="{M_META}"', f'major-spacing="{meta}"'), (f'value="{M_META}"', f'value="{meta}"'),
                     (f'value="{M_PISO}"', f'value="{piso}"')]:
        assert de in xml, de
        xml = xml.replace(de, para)
    nova = etree.fromstring(xml.encode("utf-8"))
    pane = nova.find("panes/pane")
    for t in list(pane.find("encodings").findall("text")):
        if t.get("column") != medida:
            t.getparent().remove(t)
    rotulo = pane.find("customized-label/formatted-text")
    for r in list(rotulo):
        rotulo.remove(r)
    for trecho in ("   <", medida, ">"):
        etree.SubElement(rotulo, "run", bold="true", fontalignment="0").text = trecho
    for f in list(nova.iter("format")):  # formatos de campos do modelo que não existem aqui
        if f"[{M_DS}]." in (f.get("field") or ""):
            f.getparent().remove(f)
    # % com uma casa, como nos indicadores que já estão certos (SLA App AVON); o eixo sem título vem do modelo
    regras = {r.get("element"): r for r in nova.find("style")}
    etree.SubElement(regras["cell"], "format", attr="text-format", field=medida, value="p0.0%")
    rotulos = regras.get("label")
    if rotulos is None:
        rotulos = etree.Element("style-rule", element="label")
        regras["header"].addnext(rotulos)
    etree.SubElement(rotulos, "format", attr="text-format", field=medida, value="p0.0%")
    sobra = "".join(etree.tostring(nova.find(tag), encoding="unicode") for tag in ("style", "panes", "rows", "cols"))
    if f"[{M_DS}]." in sobra and ds_nome != M_DS:
        raise SystemExit(f"{nome}: sobrou campo do modelo")
    tabela = ws.find("table")
    for tag in ("style", "panes", "rows", "cols"):
        antigo, novo = tabela.find(tag), nova.find(tag)
        if antigo is None:
            (tabela.find("view") if tag == "style" else tabela.find({"panes": "style", "rows": "panes",
                                                                       "cols": "rows"}[tag])).addnext(novo)
        else:
            novo.tail = antigo.tail
            tabela.replace(antigo, novo)
    for tag in ("subtotals",):
        for e in tabela.findall(tag):
            tabela.remove(e)
    titulo(ws, texto, meta, observacao, subtitulo)
    print(f"+ {nome}: {m_inst} de {base_nome} por {data}, meta {round(meta * 100)}%")
    return ws


# --- 3. Resenhas por semana ------------------------------------------------------------------------------------

def resenhas_por_semana(raiz, parametro):
    base = planilhas(raiz)[RESENHAS_3_MESES[0]]
    ws = copiar_planilha(raiz, base, RESENHAS_SEMANAS)
    view = ws.find("table/view")
    ds_nome = next(d.get("name") for d in view.find("datasources") if d.get("name") != "Parameters")
    ds = fontes(raiz)[ds_nome]
    medida = next(t.get("column") for t in ws.iter("text") if t.getparent().tag == "encodings")
    m_inst = re.sub(r"^\[[^\]]+\]\.", "", medida)
    data = re.search(r"\[(?:mn|my|yr):([^:\]]+):ok\]", ws.find("table/cols").text or "").group(1)
    tirar_filtros_de_data(ws, ds_nome, data)

    dep = dependencia(view, ds_nome)
    garantir(dep, definicao_do_campo(ds, data))
    instancia(dep, f"[{data}]", "None", f"[none:{data}:qk]", "quantitative")
    instancia(dep, f"[{data}]", "Week-Trunc", f"[twk:{data}:ok]", "ordinal")
    instancia(dep, "[App Nome]", "None", "[none:App Nome:nk]", "nominal")
    meta = RESENHAS_3_MESES[3]
    status = calculo_status(ds, expressao_da_medida(m_inst), "SLA D+1 por semana", meta)
    dep.insert(0, copy.deepcopy(status))
    s_inst = f"[usr:{status.get('name').strip('[]')}:nk]"
    instancia(dep, status.get("name"), "User", s_inst, "nominal")

    # últimas semanas: cálculo verdadeiro/falso, como o dos 3 meses (o filtro relativo por semana não aparece em
    # nenhum workbook salvo pelo Tableau que temos, então não dá para conferir o formato dele)
    ultimas = etree.Element("column", caption=f"Últimas {SEMANAS} semanas ({data})", datatype="boolean",
                            name=novo_calculo(), role="dimension", type="nominal")
    etree.SubElement(ultimas, "calculation", {"class": "tableau", "formula":
                     f"DATETRUNC('week', [{data}]) >= DATEADD('week', {1 - SEMANAS}, DATETRUNC('week', TODAY())) "
                     f"AND DATETRUNC('week', [{data}]) <= DATETRUNC('week', TODAY())"})
    ds.findall("column")[-1].addnext(ultimas)
    filtrar_por_calculo(ws, ds_nome, ultimas, [])

    tabela = ws.find("table")
    estilo = etree.Element("style")
    celula = etree.SubElement(estilo, "style-rule", element="cell")
    etree.SubElement(celula, "format", attr="text-align", value="center")
    etree.SubElement(celula, "format", attr="text-format", field=medida, value="p0%")
    etree.SubElement(celula, "format", attr="height", field=f"[{ds_nome}].[none:App Nome:nk]", value="22")
    cabecalho = etree.SubElement(estilo, "style-rule", element="header")
    # semana como "16/11" (o formato de data do Tableau vai com * na frente, como "*m/d/yyyy" no Superstore)
    etree.SubElement(cabecalho, "format", attr="text-format", field=f"[{ds_nome}].[twk:{data}:ok]", value="*dd/mm")
    rotulos_campos = etree.SubElement(estilo, "style-rule", element="worksheet")
    etree.SubElement(rotulos_campos, "format", attr="display-field-labels", scope="rows", value="false")
    etree.SubElement(rotulos_campos, "format", attr="display-field-labels", scope="cols", value="false")
    fundo = etree.SubElement(estilo, "style-rule", element="table")
    etree.SubElement(fundo, "format", attr="background-color", value="#00000000")
    panes = etree.Element("panes")
    pane = etree.SubElement(panes, "pane", {"selection-relaxation-option": "selection-relaxation-allow"})
    etree.SubElement(etree.SubElement(pane, "view"), "breakdown", value="auto")
    etree.SubElement(pane, "mark", {"class": "Text"})  # texto na cor da meta: o quadrado ficava sob o rótulo
    enc = etree.SubElement(pane, "encodings")
    etree.SubElement(enc, "color", column=f"[{ds_nome}].{s_inst}")
    etree.SubElement(enc, "text", column=medida)
    rotulo = etree.SubElement(etree.SubElement(pane, "customized-label"), "formatted-text")
    for trecho in ("<", medida, ">"):
        etree.SubElement(rotulo, "run", bold="true", fontsize="10").text = trecho
    # total geral das linhas (todos os apps), gravado como no Superstore: <rows total="true">
    linhas = etree.Element("rows", total="true")
    linhas.text = f"[{ds_nome}].[none:App Nome:nk]"
    colunas = etree.Element("cols")
    colunas.text = f"[{ds_nome}].[twk:{data}:ok]"
    for tag, novo in (("style", estilo), ("panes", panes), ("rows", linhas), ("cols", colunas)):
        antigo = tabela.find(tag)
        if antigo is not None:
            tabela.replace(antigo, novo)
        else:
            tabela.append(novo)
    for e in tabela.findall("subtotals"):
        tabela.remove(e)
    titulo(ws, "SLA D+1 por semana – % de resenhas respondidas em até 1 dia útil", meta, A_CONFIRMAR,
           f"  últimas {SEMANAS} semanas · cada app e o total · cor pela meta")
    print(f"+ {RESENHAS_SEMANAS}: {m_inst} por app e total, semana de {data}, últimas {SEMANAS}")
    return ws


# --- painéis ---------------------------------------------------------------------------------------------------

def zona_planilha(zonas, ident, nome, x, y, w, h, largura, altura):
    z = etree.SubElement(zonas, "zone", h=str(round(h / altura * 100000)), id=str(ident), name=nome,
                         w=str(round(w / largura * 100000)), x=str(round(x / largura * 100000)),
                         y=str(round(y / altura * 100000)))
    estilo = etree.SubElement(z, "zone-style")
    for attr, valor in [("border-color", BORDA), ("border-style", "solid"), ("border-width", "1"), ("margin", "4"),
                        ("padding", "4"), ("background-color", "#ffffffb3")]:
        etree.SubElement(estilo, "format", attr=attr, value=valor)
    return z


def zona_texto(zonas, ident, texto, x, y, w, h, largura, altura, tamanho="11", cor=COR_SECAO, alinhamento=None):
    z = etree.SubElement(zonas, "zone", forceUpdate="true", h=str(round(h / altura * 100000)), id=str(ident),
                         **{"type-v2": "text"}, w=str(round(w / largura * 100000)),
                         x=str(round(x / largura * 100000)), y=str(round(y / altura * 100000)))
    run = etree.SubElement(etree.SubElement(z, "formatted-text"), "run", bold="true", fontcolor=cor, fontsize=tamanho)
    if alinhamento is not None:
        run.set("fontalignment", alinhamento)
    run.text = texto
    return z


def zona_parametro(zonas, ident, parametro, x, y, w, h, largura, altura):
    return etree.SubElement(zonas, "zone", h=str(round(h / altura * 100000)), id=str(ident), mode="compact",
                            param=f"[Parameters].{parametro.get('name')}", **{"type-v2": "paramctrl"},
                            w=str(round(w / largura * 100000)), x=str(round(x / largura * 100000)),
                            y=str(round(y / altura * 100000)))


def visao_geral(raiz, parametro, contratuais, monitoracao):
    p = etree.Element("dashboard", {"enable-sort-zone-taborder": "true", "name": VISAO_GERAL})
    etree.SubElement(p, "style")
    etree.SubElement(p, "size", maxheight=str(ALTURA), maxwidth=str(LARGURA), minheight=str(ALTURA),
                     minwidth=str(LARGURA), **{"sizing-mode": "fixed"})
    etree.SubElement(etree.SubElement(p, "datasources"), "datasource", caption="Parâmetros", name="Parameters")
    zonas = etree.SubElement(p, "zones")
    etree.SubElement(p, "simple-id", uuid=novo_uuid())
    dependencia_parametro(p, parametro)

    ident = iter(range(1, 1000))
    etree.SubElement(zonas, "zone", h="100000", id=str(next(ident)), **{"is-scaled": "1"}, param=FUNDO_VISAO_GERAL,
                     **{"type-v2": "bitmap"}, w="100000", x="0", y="0")
    cab = zona_texto(zonas, next(ident), "VISÃO GERAL", 0, 0, LARGURA, 65, LARGURA, ALTURA, "16", "#ffffff", "1")
    cab.find("formatted-text/run").set("fontname", "Tahoma")
    cab.find("formatted-text/run").attrib.pop("bold")
    zona_texto(zonas, next(ident), "INDICADORES CONTRATUAIS", 20, 78, 600, 28, LARGURA, ALTURA)
    zona_parametro(zonas, next(ident), parametro, 1106, 72, 240, 44, LARGURA, ALTURA)
    largura, altura, x2 = 655, 190, 691
    for i, ws in enumerate(contratuais):
        zona_planilha(zonas, next(ident), ws.get("name"), 20 if i % 2 == 0 else x2, 112 + (i // 2) * 195, largura,
                      altura, LARGURA, ALTURA)
    y = 112 + ((len(contratuais) + 1) // 2) * 195 + 8
    zona_texto(zonas, next(ident), "INDICADORES DE MONITORAÇÃO", 20, y, 600, 28, LARGURA, ALTURA)
    for i, ws in enumerate(monitoracao):
        zona_planilha(zonas, next(ident), ws.get("name"), 20 if i % 2 == 0 else x2, y + 34 + (i // 2) * 195, largura,
                      altura, LARGURA, ALTURA)
    fim = y + 34 + ((len(monitoracao) + 1) // 2) * 195
    if fim > ALTURA - 15:
        raise SystemExit(f"A Visão Geral passaria do fim do painel ({fim} px)")

    paineis = raiz.find("dashboards")
    paineis.insert(0, p)
    j = etree.Element("window", {"class": "dashboard", "name": VISAO_GERAL, "tab-color": COR_ABA})
    vps = etree.SubElement(j, "viewpoints")
    for ws in contratuais + monitoracao:
        etree.SubElement(etree.SubElement(vps, "viewpoint", name=ws.get("name")), "zoom", type="entire-view")
    etree.SubElement(j, "active", id="-1")
    etree.SubElement(j, "simple-id", uuid=novo_uuid())
    ficha = janela(raiz, "Ficha de Relatório")
    ficha.addnext(j)
    print(f"+ painel {VISAO_GERAL}: {len(contratuais)} contratuais e {len(monitoracao)} de monitoração ({fim} px)")


def faixa_resenhas(raiz, tres_meses, semanas):
    p = painel(raiz, RESENHAS)
    tamanho = p.find("size")
    antiga = int(tamanho.get("maxheight"))
    nova = antiga + FAIXA_RESENHAS
    largura = int(tamanho.get("maxwidth"))
    for z in p.find("zones").iter("zone"):
        y, h = int(z.get("y")), int(z.get("h"))
        if y == 0 and h == 100000:  # contêiner da raiz e fundo: continuam do tamanho do painel
            continue
        ypx, hpx = y * antiga / 100000, h * antiga / 100000
        if ypx >= TOPO_RESENHAS:
            ypx += FAIXA_RESENHAS
        z.set("y", str(round(ypx / nova * 100000)))
        z.set("h", str(round(hpx / nova * 100000)))
    for a in ("maxheight", "minheight"):
        tamanho.set(a, str(nova))
    zonas = p.find("zones")
    ident = 1 + max(int(z.get("id")) for z in p.iter("zone") if z.get("id"))
    zona_planilha(zonas, ident, tres_meses.get("name"), 22, FAIXA_Y, 440, FAIXA_H, largura, nova)
    zona_planilha(zonas, ident + 1, semanas.get("name"), 472, FAIXA_Y, largura - 472 - 24, FAIXA_H, largura, nova)
    if FAIXA_Y + FAIXA_H >= 100 + FAIXA_RESENHAS:
        raise SystemExit("A faixa nova encostaria no Status Avaliações do Sempre Presente")
    j = janela(raiz, RESENHAS)
    vps = j.find("viewpoints")
    for ws in (tres_meses, semanas):
        etree.SubElement(etree.SubElement(vps, "viewpoint", name=ws.get("name")), "zoom", type="entire-view")
    # a imagem fica em "ajustar" (mantém a proporção): com o painel mais alto ela centralizava e o cabeçalho descia
    # 125 px. O fundo novo tem a altura do painel (gerar_fundo_resenhas.py)
    fundos = [z for z in p.iter("zone") if z.get("type-v2") == "bitmap" and z.get("param") == FUNDO_RESENHAS]
    if not fundos:
        raise SystemExit(f"{RESENHAS}: fundo {FUNDO_RESENHAS} não encontrado")
    for z in fundos:
        z.set("param", FUNDO_RESENHAS_NOVO)
    print(f"+ {RESENHAS}: faixa de {FAIXA_RESENHAS} px no topo (painel de {antiga} para {nova} px)")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    random.seed(20261119 + 13)
    entrada, saida = Path(sys.argv[1]), Path(sys.argv[2])
    with zipfile.ZipFile(entrada) as z:
        twb = next(n for n in z.namelist() if n.lower().endswith(".twb") and "/" not in n)
        raiz = etree.fromstring(z.read(twb), etree.XMLParser(huge_tree=True))
        outros = {i.filename: (i, z.read(i.filename)) for i in z.infolist() if i.filename != twb}
    if f"{FUNDO_VISAO_GERAL}" not in outros:
        raise SystemExit(f"O pacote não tem {FUNDO_VISAO_GERAL}")

    parametro = parametro_de_mes(raiz)
    modelo = copy.deepcopy(planilhas(raiz)[MODELO])
    contratuais = [kpi_tres_meses(raiz, modelo, parametro, *c) for c in CONTRATUAIS]
    monitoracao = [kpi_tres_meses(raiz, modelo, parametro, *c) for c in MONITORACAO]
    visao_geral(raiz, parametro, contratuais, monitoracao)
    resenhas_3 = kpi_tres_meses(raiz, modelo, parametro, *RESENHAS_3_MESES, subtitulo="  3 meses · cor pela meta")
    faixa_resenhas(raiz, resenhas_3, resenhas_por_semana(raiz, parametro))

    texto = etree.tostring(raiz, encoding="utf-8", xml_declaration=True)
    etree.fromstring(texto, etree.XMLParser(huge_tree=True))
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"{saida.stem}.twb", texto)
        for item, conteudo in outros.values():
            z.writestr(item, conteudo)
        if FUNDO_RESENHAS_NOVO not in outros:
            z.write(ARQUIVO_FUNDO_RESENHAS, FUNDO_RESENHAS_NOVO)
    print(f"Gravado em {saida}")


if __name__ == "__main__":
    main()
