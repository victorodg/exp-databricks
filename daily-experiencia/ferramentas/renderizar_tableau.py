r"""Mostra como cada painel de um workbook fica de verdade, renderizado pelo Tableau Cloud.

Publica o workbook como uma cópia de teste ("zz teste - <nome>") no projeto de coleta/fontes.toml (3. SANDBOX), baixa
a imagem de cada painel em alta resolução e apaga a cópia. As fontes do workbook são as publicadas no mesmo site, então
a imagem já vem com os dados do dia. Serve para conferir layout, cores e textos antes de abrir no Tableau Desktop ou
de publicar por cima do de produção.

Uso (a partir da pasta daily-experiencia):
  .venv\Scripts\python.exe ferramentas\renderizar_tableau.py <workbook.twbx> <pasta das imagens> [painel ...] [--manter]

Com nomes de painel, baixa só esses. Com --manter, a cópia de teste fica publicada (para abrir no navegador).

As fontes que leem arquivos do Google Drive (Notificação de Incidente e QA, Backlog do Dynamics) precisam de uma
autorização OAuth que a cópia não leva, e o Tableau Cloud não renderiza nenhum painel do workbook sem elas. Por isso a
cópia publicada vai sem essas fontes e sem as planilhas que as usam (a lista sai na tela); o workbook de entrada não
muda. Nos painéis, essas planilhas aparecem como espaço vazio.
"""
import re
import sys
import tempfile
import zipfile
from pathlib import Path

import tableauserverclient as TSC
from lxml import etree

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "coleta"))
from publicar_tableau import carregar_config, conectar_tableau, id_do_projeto, sessao_caiu  # noqa: E402

PREFIXO = "zz teste - "


def sem_fontes_do_drive(workbook, destino):
    """Copia o workbook sem as fontes de arquivo do Google Drive e sem as planilhas que dependem delas."""
    with zipfile.ZipFile(workbook) as z:
        twb = next(n for n in z.namelist() if n.lower().endswith(".twb") and "/" not in n)
        raiz = etree.fromstring(z.read(twb), etree.XMLParser(huge_tree=True))
        outros = {i.filename: z.read(i.filename) for i in z.infolist() if i.filename != twb}
    fontes = raiz.find("datasources")
    drive = {d.get("name"): d.get("caption") for d in fontes
             if any((c.get("class") or "").startswith("cloudfile:") for c in d.iter("connection"))}
    planilhas = {w.get("name") for w in raiz.find("worksheets")
                 if any(x.get("name") in drive for x in w.iter("datasource"))}
    for d in list(fontes):
        if d.get("name") in drive:
            fontes.remove(d)
    for grupo in ("worksheets", "windows", "thumbnails"):
        g = raiz.find(grupo)
        for e in list(g) if g is not None else []:
            if e.get("name") in planilhas:
                g.remove(e)
    for e in list(raiz.iter("zone", "viewpoint")):
        if e.get("name") in planilhas or any(n in (e.get("param") or "") for n in drive):
            e.getparent().remove(e)
    acoes = raiz.find("actions")
    for a in list(acoes) if acoes is not None else []:
        texto = etree.tostring(a, encoding="unicode")
        if any(n in texto for n in drive) or any(f"'{n}'" in texto or f'"{n}"' in texto for n in planilhas):
            acoes.remove(a)
    for e in list(raiz.iter("datasource", "datasource-dependencies")):
        fora = e.get("name") in drive or e.get("datasource") in drive
        if fora and e.getparent() is not None and e.getparent() is not fontes:
            e.getparent().remove(e)
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(twb, etree.tostring(raiz, encoding="utf-8", xml_declaration=True))
        for nome, conteudo in outros.items():
            z.writestr(nome, conteudo)
    print(f"Sem as fontes do Drive {sorted(drive.values())}; planilhas fora da cópia: {sorted(planilhas)}")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    manter = "--manter" in sys.argv
    workbook, pasta, paineis = Path(args[0]), Path(args[1]), set(args[2:])
    pasta.mkdir(parents=True, exist_ok=True)
    cfg = carregar_config()
    sessao = {"servidor": conectar_tableau(cfg)}

    def chamar(acao):
        """Repete a chamada uma vez com uma sessão nova se a anterior caiu. O token pessoal só vale para uma sessão por
        vez: outro script que entra com ele (outra renderização, a publicação das fontes) derruba esta."""
        try:
            return acao(sessao["servidor"])
        except Exception as erro:
            if not sessao_caiu(erro):
                raise
            print("  (sessão do Tableau caiu; entrando de novo)")
            sessao["servidor"] = conectar_tableau(cfg)
            return acao(sessao["servidor"])

    projeto = chamar(lambda s: id_do_projeto(s, cfg))
    item = TSC.WorkbookItem(projeto, name=PREFIXO + workbook.stem, show_tabs=True)
    copia = Path(tempfile.mkdtemp()) / workbook.name
    sem_fontes_do_drive(workbook, copia)
    publicado = chamar(lambda s: s.workbooks.publish(item, str(copia), TSC.Server.PublishMode.Overwrite,
                                                     skip_connection_check=True))
    print(f"Publicado como {publicado.name!r} ({publicado.webpage_url})")
    try:
        chamar(lambda s: s.workbooks.populate_views(publicado))
        opcoes = TSC.ImageRequestOptions(imageresolution=TSC.ImageRequestOptions.Resolution.High, maxage=1)
        for view in publicado.views:
            if paineis and view.name not in paineis:
                continue
            destino = pasta / (re.sub(r"[^\w\- ]", "_", view.name) + ".png")

            def baixar(s, view=view):
                s.views.populate_image(view, opcoes)
                return view.image  # a imagem só é pedida ao servidor quando é lida
            try:
                destino.write_bytes(chamar(baixar))
            except TSC.ServerResponseError as erro:
                motivo = re.search(r"Exception: ([^\n]+)", str(erro))
                print(f"  ✗ {view.name}: {motivo.group(1) if motivo else str(erro).strip()[:200]}")
                continue
            print(f"  ✓ {view.name}: {destino}")
    finally:
        if not manter:
            chamar(lambda s: s.workbooks.delete(publicado.id))
            print("Cópia de teste apagada")
        sessao["servidor"].auth.sign_out()


if __name__ == "__main__":
    main()
