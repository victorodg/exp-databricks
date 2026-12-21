"""Gera o painel_ics_2026.html (arquivo único para o Google Sites) a partir da base RegistroINC.

Uso:
    python gerar_painel.py <base.json|base.csv|base.xlsx> [saida.html]
    python gerar_painel.py --apps-script      (regrava apps_script/Index.html a partir do template.html)

A base é a aba RegistroINC da planilha Incidentes_Atual_V2 (exportada em CSV/XLSX, ou o JSON
da API do Sheets). As regras de classificação ficam em classificar.py.
"""
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from classificar import MESES, enriquecer, ler_base, ler_daily, mesclar

AQUI = Path(__file__).resolve().parent


def gerar_index_apps_script():
    """apps_script/Index.html = template.html com os dados vindos do servidor (Codigo.gs › doGet)."""
    html = (AQUI / "template.html").read_text(encoding="utf-8")
    html = html.replace("/*__RAW_DATA__*/[]", "<?!= dados ?>", 1).replace("/*__META__*/{}", "<?!= meta ?>", 1)
    (AQUI / "apps_script" / "Index.html").write_text(html, encoding="utf-8")
    print("apps_script/Index.html atualizado")


def main():
    if sys.argv[1:] == ["--apps-script"]:
        return gerar_index_apps_script()
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    args = sys.argv[1:]
    daily = []
    while "--daily" in args:  # --daily <IC + SEV 3 em .json>: lista oficial de ICs; a base vira só a fonte dos textos
        i = args.index("--daily")
        daily += ler_daily(args[i + 1])
        del args[i:i + 2]
    base = Path(args[0])
    saida = Path(args[1]) if len(args) > 1 else AQUI / "painel_ics_2026.html"
    registro = ler_base(base)
    dados = enriquecer(mesclar(daily, registro) if daily else registro)
    datas = sorted(d["abertura"] for d in dados if d["abertura"])
    ini, fim = datetime.fromisoformat(datas[0]), datetime.fromisoformat(datas[-1])
    periodo = (f"{MESES[ini.month - 1]}" + (f"/{ini.year}" if ini.year != fim.year else "") +
               (f" a {MESES[fim.month - 1]}/{fim.year}" if (ini.year, ini.month) != (fim.year, fim.month) else f"/{fim.year}") +
               f" (aberturas de {ini:%d/%m} a {fim:%d/%m/%Y})")
    fonte = ("Daily › IC + SEV 3 (lista, severidade, datas e origem) + RegistroINC (impacto, ofensor e solução)"
             if daily else "RegistroINC · Incidentes_Atual_V2")
    meta = {"periodo": periodo, "fonte": fonte,
            "gerado_em": datetime.now().strftime("%d/%m/%Y %H:%M")}
    html = (AQUI / "template.html").read_text(encoding="utf-8")
    js = json.dumps(dados, ensure_ascii=False).replace("</", "<\\/")
    html = html.replace("/*__RAW_DATA__*/[]", js, 1).replace("/*__META__*/{}", json.dumps(meta, ensure_ascii=False), 1)
    saida.write_text(html, encoding="utf-8")
    print(f"{len(dados)} ICs -> {saida}")


if __name__ == "__main__":
    main()
