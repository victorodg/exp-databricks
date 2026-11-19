r"""Confere a ordem dos elementos de um workbook gerado por script antes de abrir no Tableau.

O Tableau recusa o workbook inteiro quando um elemento aparece fora da ordem do esquema dele (ex.: customized-label
antes de customized-tooltip num pane, erro D2E8DA72). O esquema não vem na instalação, então a referência são
workbooks que o Tableau já abriu e salvou: para cada elemento, anota a ordem em que os filhos aparecem neles e aponta,
no workbook conferido, os pares de filhos em ordem que nunca aparece na referência e os filhos que nunca aparecem sob
aquele elemento. O segundo tipo pode ser só algo que a referência não tem (ex.: lista de membros de parâmetro).

Uso (a partir da pasta daily-experiencia):
  .venv\Scripts\python.exe ferramentas\validar_ordem_tableau.py <workbook.twbx> [referência.twbx|.twb ...]

Sem referências, usa os workbooks de validacao\tableau que o Tableau salvou (REFERENCIAS).
"""
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

from lxml import etree

PASTA = Path(__file__).resolve().parents[1] / "validacao" / "tableau"
REFERENCIAS = ["trabalho/Daily Experiencia BR.twb", "modelo/Daily Experiencia BR - Databricks.twb",
               "prep_backup/GovEXP - Métricas da Excelência (publicado em 30-09-2026).twbx",
               "prep_backup/Daily Mexico OIS (publicado em 04-11-2026).twbx",
               "prep_backup/Experiencia Hispana Sur (publicado em 04-11-2026).twbx",
               "Daily Experiencia BR - Databricks v11.twbx"]


def ler(caminho):
    caminho = str(caminho)
    if caminho.lower().endswith(".twb"):
        return etree.parse(caminho, etree.XMLParser(huge_tree=True)).getroot()
    with zipfile.ZipFile(caminho) as z:
        nome = next(n for n in z.namelist() if n.lower().endswith(".twb") and "/" not in n)
        return etree.fromstring(z.read(nome), etree.XMLParser(huge_tree=True))


def filhos(e):
    return [x.tag for x in e if isinstance(x.tag, str)]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    alvo = sys.argv[1]
    referencias = sys.argv[2:] or [PASTA / r for r in REFERENCIAS if (PASTA / r).exists()]
    antes, vistos = defaultdict(set), defaultdict(set)
    for ref in referencias:
        for e in ler(ref).iter():
            if isinstance(e.tag, str):
                seq = filhos(e)
                vistos[e.tag].update(seq)
                antes[e.tag].update((a, b) for i, a in enumerate(seq) for b in seq[i + 1:] if a != b)
    achados, linha = defaultdict(int), {}
    for e in ler(alvo).iter():
        if not isinstance(e.tag, str):
            continue
        seq = filhos(e)
        chaves = [(e.tag, f"filho nunca visto: {x}") for x in set(seq) - vistos[e.tag]]
        chaves += [(e.tag, f"{a} antes de {b}") for i, a in enumerate(seq) for b in seq[i + 1:]
                   if a != b and (b, a) in antes[e.tag] and (a, b) not in antes[e.tag]]
        for k in chaves:
            achados[k] += 1
            linha.setdefault(k, e.sourceline)
    for (elemento, problema), n in sorted(achados.items()):
        print(f"{n:4}x <{elemento}> {problema} (primeira na linha {linha[elemento, problema]})")
    ordem = sum(1 for _, p in achados if " antes de " in p)
    print(f"{len(referencias)} referências; {ordem} problemas de ordem, {len(achados) - ordem} filhos nunca vistos")
    sys.exit(1 if ordem else 0)


if __name__ == "__main__":
    main()
