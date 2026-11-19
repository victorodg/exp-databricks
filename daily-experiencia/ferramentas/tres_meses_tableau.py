"""Indicadores com meta comparam 3 meses em vez de 2 (gera uma nova versão; a de entrada não muda).

Antes (mes_de_comparacao_tableau.py): o mês atual e o mês do parâmetro "Mês de comparação", que por padrão era o
anterior. Agora são três barras:
  - sem mexer no parâmetro: o mês retrasado, o anterior e o atual;
  - com um mês escolhido no parâmetro: o escolhido, o anterior e o atual. Se o escolhido já for o anterior, o atual ou
    um mês futuro, volta a ser o retrasado.
O valor inicial do parâmetro passa de "Mês anterior" para "Mês retrasado" (sem apelido, pelo mesmo motivo de antes: com
apelido o seletor do Tableau Cloud abria em branco).

Vale para as planilhas que já usavam o cálculo "Mês de comparação (<data>)" (os 14 indicadores do redesenho) e também
para as três "SLA ... por Fase" do Dynamics Consolidado, que mostravam só o mês do filtro do painel: passam a ter uma
barra por mês dentro de cada fase, com o mesmo cálculo no lugar dos filtros de dia, mês, ano e intervalo do Término Real.

Uso (a partir da pasta daily-experiencia):
  .venv\\Scripts\\python.exe ferramentas\\tres_meses_tableau.py <entrada.twbx> <saída.twbx>
"""
import re
import sys
import zipfile
from pathlib import Path

from lxml import etree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from unificar_paineis_tableau import dependencia_parametro, filtrar_por_calculo  # noqa: E402

LEGENDA_PARAMETRO = "Mês de comparação"
PADRAO_ANTIGO, PADRAO_NOVO = '"Mês anterior"', '"Mês retrasado"'
PREFIXO_CALCULO = "Mês de comparação ("
SUBTITULO_ANTIGO = "  mês de comparação e atual · cor pela meta"
SUBTITULO_NOVO = "  mês atual, anterior e de comparação · cor pela meta"
POR_FASE = ["Dynamics CB+CF - SLA Cliente por Fase", "Dynamics CB+CF - SLA EXP por Fase",
            "Dynamics CB+CF - SLA 5h por Fase"]
CAMPO_POR_FASE = "Término Real"
ALTURA_LINHA_POR_FASE = "23"  # a mesma dos indicadores de um mês por linha


def formula(data, parametro):
    p = f"[Parameters].{parametro}"
    atual = "DATE(DATETRUNC('month', TODAY()))"
    anterior = f"DATE(DATEADD('month', -1, {atual}))"
    retrasado = f"DATE(DATEADD('month', -2, {atual}))"
    escolhido = f"(IF {p} = {PADRAO_NOVO} OR DATE({p}) >= {anterior} THEN {retrasado} ELSE DATE({p}) END)"
    mes = f"DATE(DATETRUNC('month', [{data}]))"
    return f"{mes} = {atual} OR {mes} = {anterior} OR {mes} = {escolhido}"


def parametro_de_mes(raiz):
    ds = next(d for d in raiz.find("datasources") if d.get("name") == "Parameters")
    return next(c for c in ds.findall("column") if c.get("caption") == LEGENDA_PARAMETRO)


def trocar_padrao(raiz):
    """"Mês anterior" -> "Mês retrasado" no parâmetro e nas cópias dele em planilhas e painéis."""
    trocas = 0
    for e in raiz.iter():
        for a, v in list(e.attrib.items()):
            if PADRAO_ANTIGO in v:
                e.set(a, v.replace(PADRAO_ANTIGO, PADRAO_NOVO))
                trocas += 1
    return trocas


def reescrever_calculos(raiz, parametro):
    """Reescreve a fórmula de todo cálculo "Mês de comparação (<data>)", na fonte e nas cópias das planilhas."""
    datas = set()
    for c in raiz.iter("column"):
        legenda = c.get("caption") or ""
        calc = c.find("calculation")
        if legenda.startswith(PREFIXO_CALCULO) and calc is not None:
            data = legenda[len(PREFIXO_CALCULO):-1]
            calc.set("formula", formula(data, parametro.get("name")))
            datas.add(data)
    return datas


def trocar_subtitulos(raiz):
    trocados = 0
    for run in raiz.iter("run"):
        if run.text == SUBTITULO_ANTIGO:
            run.text = SUBTITULO_NOVO
            trocados += 1
    return trocados


def por_fase_em_tres_meses(raiz, ws, parametro):
    view = ws.find("table/view")
    ds_nome = view.find("datasources/datasource").get("name")
    fonte = next(d for d in raiz.find("datasources") if d.get("name") == ds_nome)
    calculo = next(c for c in fonte.findall("column") if c.get("caption") == f"{PREFIXO_CALCULO}{CAMPO_POR_FASE})")
    campo = CAMPO_POR_FASE
    remover = (f"[mn:{campo}:ok]", f"[yr:{campo}:ok]", f"[dy:{campo}:ok]", f"[none:{campo}:qk]")
    filtrar_por_calculo(ws, ds_nome, calculo, [], remover=remover)
    dependencia_parametro(view, parametro)

    dep = next(d for d in view.findall("datasource-dependencies") if d.get("datasource") == ds_nome)
    mes_ano = f"[my:{campo}:ok]"
    if not any(ci.get("name") == mes_ano for ci in dep.findall("column-instance")):
        etree.SubElement(dep, "column-instance", column=f"[{campo}]", derivation="MY", name=mes_ano, pivot="key",
                         type="ordinal")
    fase = f"[{ds_nome}].[none:Fase:nk]"
    ws.find("table/rows").text = f"({fase} / [{ds_nome}].{mes_ano})"

    # uma linha por mês: a altura vai para o mês e sai da fase
    celula = next(r for r in ws.find("table/style") if r.get("element") == "cell")
    for f in list(celula):
        if f.get("attr") == "height" and f.get("field") == fase:
            celula.remove(f)
    etree.SubElement(celula, "format", attr="height", field=f"[{ds_nome}].{mes_ano}", value=ALTURA_LINHA_POR_FASE)

    # subtítulo: a segunda linha do título ("Meta 85%") ganha os meses
    runs = list(ws.iter("run"))
    meta = next(r for r in runs if (r.text or "").startswith("Meta "))
    extra = etree.Element("run", fontsize="8")
    extra.text = SUBTITULO_NOVO
    meta.addnext(extra)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    entrada, saida = Path(sys.argv[1]), Path(sys.argv[2])
    with zipfile.ZipFile(entrada) as z:
        twb = next(n for n in z.namelist() if n.lower().endswith(".twb") and "/" not in n)
        raiz = etree.fromstring(z.read(twb), etree.XMLParser(huge_tree=True))
        outros = {i.filename: (i, z.read(i.filename)) for i in z.infolist() if i.filename != twb}

    parametro = parametro_de_mes(raiz)
    print(f"Valor inicial do parâmetro: {trocar_padrao(raiz)} trocas de {PADRAO_ANTIGO} por {PADRAO_NOVO}")
    datas = reescrever_calculos(raiz, parametro)
    print(f"Cálculos de 3 meses: {sorted(datas)}")
    print(f"Subtítulos trocados: {trocar_subtitulos(raiz)}")

    planilhas = {w.get("name"): w for w in raiz.find("worksheets")}
    for nome in POR_FASE:
        por_fase_em_tres_meses(raiz, planilhas[nome], parametro)
        print(f"+ {nome}: uma barra por mês em cada fase")

    restantes = [e.sourceline for e in raiz.iter() if any(PADRAO_ANTIGO in v for v in e.attrib.values())]
    if restantes:
        raise SystemExit(f"Ainda há {PADRAO_ANTIGO} em {len(restantes)} elementos")
    sobras = [c.get("formula") for c in raiz.iter("calculation")
              if re.search(r"DATEADD\('month', -1, DATE\(DATETRUNC\('month', TODAY\(\)\)\)\)\) ELSE", c.get("formula") or "")]
    if sobras:
        raise SystemExit(f"Cálculo de 2 meses sobrando: {sobras[0][:120]}")

    texto = etree.tostring(raiz, encoding="utf-8", xml_declaration=True)
    etree.fromstring(texto, etree.XMLParser(huge_tree=True))
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(saida.with_suffix(".twb").name, texto)
        for item, conteudo in outros.values():
            z.writestr(item, conteudo)
    print(f"Gravado em {saida}")


if __name__ == "__main__":
    main()
