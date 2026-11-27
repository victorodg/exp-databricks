"""Leva para o fluxo do Prep "Daily Experiencia BR - Dynamics e Resenhas" as regras do e-mail "Análise SLA" (27/11/2026),
as mesmas da gold do Databricks (src/gold/dynamics_e_resenhas.py, commit 023157f). Só o Salesforce a partir de 2026 muda.

Todas as regras valem para as tarefas encerradas a partir de 01/11/2026 (e as abertas); os meses já reportados não
mudam (decisão de 27/11/2026).

1. "Chamado aberto" (solução do Atendimento Franquias) vira "Abrir chamado", nas cargas Criados e Encerrados de 2026.
   Os filtros de Solução das planilhas do painel só conhecem "Abrir chamado".
2. N1/N2 sem depender do campo Chamado (que o Atendimento Franquias não preenche): "_Teve Chamado" = 1 quando alguma
   linha do caso tem solução "Abrir chamado" ou o campo Chamado preenchido ({FIXED} pelo número da ocorrência). Antes
   de 01/11/2026, só o campo Chamado da própria linha, como era.
   - Etapa "N1": o filtro "Chamado: NULL" vira "[_Teve Chamado] = 0".
   - "Nivel de Atendimento" (etapa SLA CLIENTE, SLA EXPERIENCIA da visão Encerrado em) e "Fase" (FASE, Tipo
     Protocolo): a verificação do campo Chamado também aceita [_Teve Chamado] = 1.
3. SLA 24h e 5h da Experiência (tarefas encerradas a partir de 01/11/2026; os meses já reportados não mudam) param
   no fim da primeira etapa "Aguardando N3 Experiência..." do caso
   ("_Fim Contagem SLA Experiência", {FIXED} MIN da Data fim dessas etapas), e não no fechamento. Caso sem essa etapa e
   as outras fontes continuam no Término Real. Vale nas horas corridas (SEGUNDOS CORRIDOS EXPERIENCIA, nas duas
   visões) e nas horas úteis (Ajuste Horas Uteis). SLA Cliente não muda.

As colunas novas começam com "_" e saem no fim das etapas que as usam, para o extract não mudar. As agregações
"Remover Duplicadas" (N1 e Criados 2026) e "Remover Duplicados" (Retrabalho) passam a levar essas colunas (MIN).

Uso: python ferramentas/aplicar_chamado_e_sla_experiencia_prep.py <Dynamics e Resenhas.tfl>
Grava no mesmo arquivo; faça uma cópia antes. Rodar de novo para no aviso (o fluxo já tem a regra).
"""
import json
import sys
import uuid
import zipfile
from pathlib import Path

CASO = "[Número da Ocorrência (Referente) (Ocorrência)]"
MARCA = "_Teve Chamado"

# ids das etapas no fluxo publicado em 16/11/2026 (conferidos pelo nome e pela ligação entre elas)
ENC_2026 = "0b38e22f-4686-4cbd-88f1-69f434263064"       # Dados a partir 2026 (Encerrados CF Service Cloud 2026)
CRI_2026 = "89bbf4f1-8f5f-44bd-9499-3d54b5010eb4"       # Dados a partir de 2026 (Criados CF Service Cloud 2026)
N1 = "5dcd1bbc-caa6-4095-b584-503c7c677ad9"
DEDUP_N1 = "f8ecf531-e7c4-4d3f-a27f-bc1418c4b0c9"       # Remover Duplicadas (depois de N1)
DEDUP_RETRABALHO = "62419869-424b-4dc2-a7dc-c2f13f3f1c72"  # Remover Duplicados (depois de Retrabalho)
DEDUP_CRI = "c8f05b89-78d0-41f9-a133-3f6ebed5be54"      # Remover Duplicadas (Criados 2026)
SLA_ENC = "bb74a781-8a70-47eb-af00-5c64282007ab"        # SLA CLIENTE, SLA EXPERIENCIA (Encerrado em)
SLA_CRI = "523a7fdf-4b7c-435c-9020-301ebf015e47"        # SLA CLIENTE, SLA EXPERIENCIA (Criado em)
HORAS_UTEIS = "d1858e3f-8de0-4601-901f-da329d3baed5"    # Ajuste Horas Uteis
FASE_ENC = "86333b52-56e1-4554-84f7-d7cc5ab64a47"       # FASE, Tipo Protocolo (Encerrado em)

FIM = """// Fim da contagem dos SLAs da Experiência: fim da primeira etapa "Aguardando N3 Experiência" do caso (Salesforce,
// tarefas encerradas a partir de 01/11/2026); sem ela, e antes disso, o Término Real (e-mail "Análise SLA", 27/11/2026)
IF [Término Real] >= #2026-11-01#
AND NOT ISNULL([_Fim Contagem SLA Experiência]) AND [_Fim Contagem SLA Experiência] < [Término Real]
THEN [_Fim Contagem SLA Experiência]
ELSE [Término Real]
END"""

CHAMADO_ANTIGO = {
    "Nivel de Atendimento": 'ELSEIF NOT ISNULL([Chamado]) AND [Chamado] <> "" THEN\n    "N2"',
    "Fase": 'ELSEIF NOT ISNULL([Chamado]) AND [Chamado] <> "" THEN\n    "Fase 2"',
}


def novo_id():
    return str(uuid.uuid4())


def proximo(no_id):
    return {"namespace": "Default", "nextNodeId": no_id, "nextNamespace": "Default"}


def acao(tipo, nome, **campos):
    return {"nodeType": tipo, "name": nome, "id": novo_id(), "baseType": "transform", "nextNodes": [],
            "serialize": False, "description": None, **campos}


def coluna(nome, expressao):
    return acao(".v1.AddColumn", f"Add {nome}", columnName=nome, expression=expressao)


def remover(colunas, nome):
    return acao(".v1.RemoveColumns", nome, columnNames=colunas)


NOVA_REGRA = "IFNULL([Término Real], NOW()) >= #2026-11-01#"


def chamado_aberto_como_cf():
    """"Chamado aberto" vira "Abrir chamado" nas tarefas encerradas desde 01/11/2026 e nas abertas (o Remapear do
    Prep não aceita condição, então é um cálculo novo no lugar da Solução)."""
    return [
        coluna("_Solução", f'IF [Solução] = "Chamado aberto" AND {NOVA_REGRA} THEN "Abrir chamado"\nELSE [Solução]\nEND'),
        remover(["Solução"], "Remover Solução (substituída por _Solução)"),
        acao(".v1.RenameColumn", "_Solução renomeado como Solução", columnName="_Solução", rename="Solução"),
    ]


def anotacoes(no):
    return [a["annotationNode"] for a in no["beforeActionAnnotations"]]


def anexar(no, novas):
    """Acrescenta ações no fim da etapa, mantendo o encadeamento (nextNodes) das anotações."""
    anot = no["beforeActionAnnotations"]
    for a, b in zip(novas, novas[1:]):
        a["nextNodes"] = [proximo(b["id"])]
    novas[-1]["nextNodes"] = []
    if anot:
        anot[-1]["annotationNode"]["nextNodes"] = [proximo(novas[0]["id"])]
    anot.extend({"namespace": "Default", "annotationNode": a} for a in novas)


def inserir_antes(no, coluna_alvo, nova):
    """Insere uma ação logo antes do cálculo de `coluna_alvo` na etapa."""
    anot = no["beforeActionAnnotations"]
    i = next(k for k, a in enumerate(anot) if a["annotationNode"].get("columnName") == coluna_alvo
             and a["annotationNode"]["nodeType"] == ".v1.AddColumn")
    nova["nextNodes"] = [proximo(anot[i]["annotationNode"]["id"])]
    if i > 0:
        anot[i - 1]["annotationNode"]["nextNodes"] = [proximo(nova["id"])]
    anot.insert(i, {"namespace": "Default", "annotationNode": nova})


def calculo(no, nome):
    achados = [a for a in anotacoes(no) if a.get("columnName") == nome and a["nodeType"] == ".v1.AddColumn"]
    assert len(achados) == 1, f"{no['name']}: {len(achados)} cálculos '{nome}'"
    return achados[0]


def trocar(no, nome, antigo, novo):
    c = calculo(no, nome)
    assert c["expression"].count(antigo) >= 1, f"{no['name']} / {nome}: trecho esperado não encontrado"
    c["expression"] = c["expression"].replace(antigo, novo)


def agregar_min(no, colunas):
    campos = no["actionNode"]["aggregateFields"]
    ja = {c["columnName"] for c in campos}
    for nome in colunas:
        if nome not in ja:
            campos.append({"columnName": nome, "function": "MIN", "newColumnName": None, "specialFieldType": None})


def ler(caminho):
    with zipfile.ZipFile(caminho) as z:
        partes = {n: z.read(n) for n in z.namelist()}
    return partes, json.loads(partes["flow"])


def gravar(caminho, partes, fluxo):
    partes["flow"] = json.dumps(fluxo, ensure_ascii=False, indent=2).encode("utf-8")
    temporario = caminho.with_suffix(".tmp")
    with zipfile.ZipFile(temporario, "w", zipfile.ZIP_DEFLATED) as z:
        for nome, conteudo in partes.items():
            z.writestr(nome, conteudo)
    temporario.replace(caminho)


def conferir(nos):
    esperado = {ENC_2026: "Dados a partir 2026", CRI_2026: "Dados a partir de 2026", N1: "N1",
                DEDUP_N1: "Remover Duplicadas", DEDUP_RETRABALHO: "Remover Duplicados", DEDUP_CRI: "Remover Duplicadas",
                SLA_ENC: "SLA CLIENTE, SLA EXPERIENCIA", SLA_CRI: "SLA CLIENTE, SLA EXPERIENCIA",
                HORAS_UTEIS: "Ajuste Horas Uteis", FASE_ENC: "FASE, Tipo Protocolo"}
    for no_id, nome in esperado.items():
        assert no_id in nos and nos[no_id]["name"] == nome, f"etapa {nome} ({no_id}) não encontrada"
    assert nos[ENC_2026]["nextNodes"] and {p["nextNodeId"] for p in nos[ENC_2026]["nextNodes"]} >= {N1}
    assert [p["nextNodeId"] for p in nos[N1]["nextNodes"]] == [DEDUP_N1]
    assert [p["nextNodeId"] for p in nos[CRI_2026]["nextNodes"]] == [DEDUP_CRI]
    assert [p["nextNodeId"] for p in nos[SLA_ENC]["nextNodes"]] == [HORAS_UTEIS]
    assert any(a.get("columnName") == "SLA Experiência" for a in anotacoes(nos[SLA_ENC]))
    assert any(a.get("columnName") == "SLA Experiência 24 Horas" for a in anotacoes(nos[SLA_CRI]))
    filtros = [a for a in anotacoes(nos[N1]) if a["nodeType"] == ".v1.ValueFilter" and list(a["values"]) == ["Chamado"]]
    assert len(filtros) == 1 and filtros[0]["values"]["Chamado"] == [None], "filtro 'Chamado: NULL' do N1 mudou"


def aplicar(caminho):
    partes, fluxo = ler(caminho)
    nos = fluxo["nodes"]
    if MARCA in json.dumps(fluxo, ensure_ascii=False):
        print("O fluxo já tem a regra (coluna _Teve Chamado); nada foi alterado.")
        return
    conferir(nos)

    # 1 e as colunas por caso, nas cargas de 2026 (depois do filtro de data, que não separa linhas de um mesmo caso)
    anexar(nos[ENC_2026], [
        *chamado_aberto_como_cf(),
        coluna("_Linha com Chamado", 'IF [Solução] = "Abrir chamado" THEN 1\n'
                                     'ELSEIF NOT ISNULL([Chamado]) AND TRIM([Chamado]) <> "" THEN 1\nELSE 0\nEND'),
        coluna("_Teve Chamado Caso", f"{{FIXED {CASO} : MAX([_Linha com Chamado])}}"),
        # Antes de 01/11/2026 fica a regra antiga: só o campo Chamado da própria linha
        coluna("_Teve Chamado", f'IF {NOVA_REGRA} THEN [_Teve Chamado Caso]\n'
                                'ELSEIF NOT ISNULL([Chamado]) AND TRIM([Chamado]) <> "" THEN 1\nELSE 0\nEND'),
        coluna("_Fim Etapa Experiência", 'IF STARTSWITH([Etapa 1], "Aguardando N3 Experi") THEN [Data fim] END'),
        coluna("_Fim Contagem SLA Experiência", f"{{FIXED {CASO} : MIN([_Fim Etapa Experiência])}}"),
        remover(["_Linha com Chamado", "_Teve Chamado Caso", "_Fim Etapa Experiência"], "Remover colunas auxiliares por linha"),
    ])
    anexar(nos[CRI_2026], [
        *chamado_aberto_como_cf(),
        coluna("_Fim Etapa Experiência", 'IF STARTSWITH([Etapa 1], "Aguardando N3 Experi") THEN [Data fim] END'),
        coluna("_Fim Contagem SLA Experiência", f"{{FIXED {CASO} : MIN([_Fim Etapa Experiência])}}"),
        remover(["_Fim Etapa Experiência"], "Remover coluna auxiliar por linha"),
    ])
    print("Cargas de 2026: Chamado aberto -> Abrir chamado, _Teve Chamado e _Fim Contagem SLA Experiência")

    # 2. N1 sem depender do campo Chamado
    anot = nos[N1]["beforeActionAnnotations"]
    i = next(k for k, a in enumerate(anot) if a["annotationNode"]["nodeType"] == ".v1.ValueFilter"
             and list(a["annotationNode"]["values"]) == ["Chamado"])
    antigo = anot[i]["annotationNode"]
    anot[i]["annotationNode"] = acao(
        ".v1.FilterOperation", "Caso sem chamado em nenhuma etapa", filterExpression="[_Teve Chamado] = 0",
        description="Antes: Chamado nulo. O Atendimento Franquias não preenche o campo Chamado (e-mail Análise SLA)")
    anot[i]["annotationNode"]["id"] = antigo["id"]
    anot[i]["annotationNode"]["nextNodes"] = antigo["nextNodes"]
    print("N1: filtro 'Chamado: NULL' trocado por [_Teve Chamado] = 0")

    agregar_min(nos[DEDUP_N1], ["_Teve Chamado", "_Fim Contagem SLA Experiência"])
    agregar_min(nos[DEDUP_RETRABALHO], ["_Teve Chamado", "_Fim Contagem SLA Experiência"])
    agregar_min(nos[DEDUP_CRI], ["_Fim Contagem SLA Experiência"])
    print("Agregações: colunas novas incluídas (MIN)")

    novo_chamado = {
        "Nivel de Atendimento": 'ELSEIF (NOT ISNULL([Chamado]) AND [Chamado] <> "") OR IFNULL([_Teve Chamado], 0) = 1 THEN\n    "N2"',
        "Fase": 'ELSEIF (NOT ISNULL([Chamado]) AND [Chamado] <> "") OR IFNULL([_Teve Chamado], 0) = 1 THEN\n    "Fase 2"',
    }
    trocar(nos[SLA_ENC], "Nivel de Atendimento", CHAMADO_ANTIGO["Nivel de Atendimento"], novo_chamado["Nivel de Atendimento"])
    trocar(nos[FASE_ENC], "Fase", CHAMADO_ANTIGO["Fase"], novo_chamado["Fase"])
    print("Nivel de Atendimento e Fase (Encerrado em): Chamado preenchido ou _Teve Chamado")

    # 3. Fim da contagem do SLA da Experiência
    for no_id in (SLA_ENC, SLA_CRI):
        no = nos[no_id]
        inserir_antes(no, "SEGUNDOS CORRIDOS EXPERIENCIA", coluna("_Fim SLA Experiência", FIM))
        trocar(no, "SEGUNDOS CORRIDOS EXPERIENCIA", "[Término Real]", "[_Fim SLA Experiência]")
    anexar(nos[SLA_CRI], [remover(["_Fim Contagem SLA Experiência", "_Fim SLA Experiência"],
                                  "Remover colunas auxiliares do SLA da Experiência")])
    uteis = nos[HORAS_UTEIS]
    for nome in ("_Dia da Semana Termino", "_Data Fim Referência", "_Término Útil"):
        trocar(uteis, nome, "[Término Real]", "[_Fim SLA Experiência]")
    print("SEGUNDOS CORRIDOS EXPERIENCIA (duas visões) e horas úteis: até _Fim SLA Experiência")

    anexar(nos[FASE_ENC], [remover(["_Teve Chamado", "_Fim Contagem SLA Experiência", "_Fim SLA Experiência"],
                                   "Remover colunas auxiliares do chamado e do SLA da Experiência")])
    gravar(caminho, partes, fluxo)
    print("Fluxo gravado:", caminho)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    aplicar(Path(sys.argv[1]))
