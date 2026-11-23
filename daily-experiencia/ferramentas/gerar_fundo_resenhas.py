r"""Gera o fundo da aba Resenhas com a altura nova (1466 x 2690), a partir do fundo original (1466 x 2440).

A imagem do Tableau fica em "ajustar", que mantém a proporção: num painel mais alto que a imagem ela fica centralizada
e o cabeçalho desce. Por isso a imagem precisa ter a altura do painel. Para não esticar o cabeçalho nem a faixa do
rodapé, repete um trecho de EXTRA linhas do padrão do meio; o trecho é escolhido onde a emenda fica menos visível
(a linha antes do trecho repetido é a mais parecida com a primeira linha dele).

Precisa do Pillow, que não está no .venv do projeto; rode com o Python do Anaconda. A imagem gerada fica em
ferramentas\imagens e é ela que visao_geral_tableau.py põe no pacote.

Uso (a partir da pasta daily-experiencia):
  python ferramentas\gerar_fundo_resenhas.py "validacao\tableau\Daily Experiencia BR - Databricks v12.twbx"
"""
import io
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ORIGINAL = "Image/Main Daily EXP Resenhas.png"
EXTRA = 250
SAIDA = Path(__file__).resolve().parent / "imagens" / "Main Daily EXP Resenhas 1466x2690.png"
MARGEM = 200  # px de cima e de baixo onde não se mexe (cabeçalho e rodapé)


def main():
    with zipfile.ZipFile(sys.argv[1]) as z:
        img = Image.open(io.BytesIO(z.read(ORIGINAL))).convert("RGBA")
    w, h = img.size
    linha = lambda y: img.crop((0, y, w, y + 1))
    # emenda: depois da linha y0 - 1 vem a cópia, que começa na linha y0 - EXTRA
    melhor = min(range(MARGEM + EXTRA, h - MARGEM),
                 key=lambda y0: sum(ImageStat.Stat(ImageChops.difference(linha(y0 - 1), linha(y0 - EXTRA))).mean))
    nova = Image.new("RGBA", (w, h + EXTRA))
    nova.paste(img.crop((0, 0, w, melhor)), (0, 0))
    nova.paste(img.crop((0, melhor - EXTRA, w, melhor)), (0, melhor))
    nova.paste(img.crop((0, melhor, w, h)), (0, melhor + EXTRA))
    SAIDA.parent.mkdir(exist_ok=True)
    nova.save(SAIDA)
    print(f"{w}x{h} -> {w}x{h + EXTRA}, trecho repetido a partir da linha {melhor}: {SAIDA}")


if __name__ == "__main__":
    main()
