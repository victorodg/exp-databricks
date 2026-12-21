"""Classificação dos Incidentes Críticos (RegistroINC) para o Painel de ICs.

Lê a base (JSON da API do Sheets, CSV ou XLSX), limpa datas, calcula duração e semana
e enriquece cada IC com: natureza, sub, op, macro, trat, sint, causa, tec.
As regras seguem a especificação do painel (seção 3) e valem para meses novos.
"""
import csv
import json
import re
import unicodedata
from datetime import datetime, timedelta
from pathlib import Path

COLUNAS = ["Severidade", "Chamado", "Título do Incidente", "Abrangência", "Origem", "Impacto",
           "Definição do INC", "Hora de Encerramento", "Ofensor", "Solução Aplicada"]


# ----------------------------------------------------------------------------- leitura
def ler_base(caminho):
    p = Path(caminho)
    if p.suffix.lower() == ".json":
        valores = json.loads(p.read_text(encoding="utf-8"))["values"]
    elif p.suffix.lower() == ".csv":
        txt = p.read_text(encoding="utf-8-sig")
        sep = ";" if txt.split("\n", 1)[0].count(";") > txt.split("\n", 1)[0].count(",") else ","
        valores = list(csv.reader(txt.splitlines(), delimiter=sep))
    else:
        import openpyxl
        wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
        ws = wb["RegistroINC"] if "RegistroINC" in wb.sheetnames else wb.worksheets[0]
        valores = [["" if v is None else (v.strftime("%d/%m/%Y %H:%M") if isinstance(v, datetime) else str(v))
                    for v in r] for r in ws.iter_rows(values_only=True)]
    cab = [c.strip() for c in valores[0]]
    idx = {c: cab.index(c) for c in COLUNAS if c in cab}
    faltam = [c for c in COLUNAS if c not in idx]
    if faltam:
        raise ValueError("Colunas ausentes na base: " + ", ".join(faltam))
    linhas = []
    for v in valores[1:]:
        v = list(v) + [""] * (len(cab) - len(v))
        reg = {c: str(v[idx[c]] or "").strip() for c in COLUNAS}
        if reg["Chamado"] or reg["Severidade"]:
            linhas.append(reg)
    return linhas


COLUNAS_DAILY = {"Chamado": "Incidente Critico", "Severidade": "Severidade", "Título do Incidente": "Título",
                 "Abrangência": "Abrangência", "Origem": "Origem", "Definição do INC": "Definição do INC",
                 "Hora de Encerramento": "Fim do Impacto"}


def ler_daily(caminho):
    """Daily do mês › aba IC + SEV 3 (valores da API do Sheets em .json). É a lista oficial de ICs do Daily NCC."""
    valores = json.loads(Path(caminho).read_text(encoding="utf-8"))["values"]
    cab = [c.strip() for c in valores[0]]
    faltam = [c for c in COLUNAS_DAILY.values() if c not in cab]
    if faltam:
        raise ValueError("Colunas ausentes na IC + SEV 3: " + ", ".join(faltam))
    linhas = []
    for v in valores[1:]:
        v = list(v) + [""] * (len(cab) - len(v))
        reg = {k: str(v[cab.index(c)] or "").strip() for k, c in COLUNAS_DAILY.items()}
        if reg["Chamado"]:
            linhas.append(reg)
    return linhas


def mesclar(daily, registro):
    """Severidade, datas, origem, título e abrangência vêm da Daily (oficial); Impacto, Ofensor e Solução, da RegistroINC."""
    por_inc = {r["Chamado"].strip().upper(): r for r in registro}
    unicos = {}  # o mesmo INC em dois meses: vale o arquivo mais novo (lido por último)
    for d in daily:
        unicos[d["Chamado"].strip().upper()] = d
    saida = []
    for d in unicos.values():
        r = por_inc.get(d["Chamado"].strip().upper(), {})
        x = dict(d)
        for c in ("Impacto", "Ofensor", "Solução Aplicada"):
            x[c] = r.get(c, "")
        x["_registro"] = bool(r)
        saida.append(x)
    return saida


# ----------------------------------------------------------------------------- datas
def _data(txt):
    t = re.sub(r"\[.*?\]", "", txt or "").strip()
    for f in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y"):
        try:
            return datetime.strptime(t, f)
        except ValueError:
            pass
    return None


def _corrigir_ano(ini, fim):
    """Ano digitado errado em uma das pontas (ex.: 06/12/2023 → 06/12/2026, 09/12/2029 → 09/12/2026)."""
    if not ini or not fim or ini.year == fim.year:
        return ini, fim, False
    lim = timedelta(days=60)
    try:
        novo_ini = ini.replace(year=fim.year)
        if timedelta(0) <= fim - novo_ini <= lim and abs(fim.year - 2026) <= abs(ini.year - 2026):
            return novo_ini, fim, True
        novo_fim = fim.replace(year=ini.year)
        if timedelta(0) <= novo_fim - ini <= lim:
            return ini, novo_fim, True
    except ValueError:
        pass
    return ini, fim, False


def semana(dt):
    seg = (dt - timedelta(days=dt.weekday())).date()
    return f"S{dt.isocalendar()[1]:02d} ({seg:%d/%m})", seg.isoformat()


# ----------------------------------------------------------------------------- texto
def norm(t):
    t = unicodedata.normalize("NFKD", (t or "").lower())
    return "".join(c for c in t if not unicodedata.combining(c))


def tem(texto, *padroes):
    """Correspondência por palavra (prefixo de palavra): evita falsos positivos como 'ups' em 'grupos'."""
    return any(re.search(r"(?<![a-z0-9])" + p, texto) for p in padroes)


MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro",
         "Outubro", "Novembro", "Dezembro"]


# ----------------------------------------------------------------------------- dimensões
def natureza(origem):
    o = norm(origem)
    return "Tecnologia" if re.match(r"^(sim|si)\b", o) else "Não Tecnologia"


def origem_curta(origem):
    o = re.sub(r"^\s*(n[aã]o|no)\s*[-–—]\s*", "", origem.strip(), flags=re.I).strip()
    if re.match(r"^(sim|s[ií])$", o, re.I):
        return "Tecnologia"
    return o[:1].upper() + o[1:] if o else "Indefinido"


def subcategoria(nat, origem, t):
    o = norm(origem)
    if nat == "Tecnologia":
        if tem(t, "rede", "placa de rede", "enlace", "link de", "cirion", "dns", "fqdn", "dominio", "firewall",
               "certificado", "pods", "hpa", "scaling", "sobrecarga", "memoria", "estouro de memoria",
               "microsoft", "servidor", "saga", "wavelink", "wave link", "jd edwards", "drc", "sefaz",
               "citrix", "oam", "datacenter", "permiso de dominio", "desviacion horaria"):
            return "Erro de Infraestrutura"
        return "Erro Sistêmico"
    if tem(o, "falha operacional", "erro operacional", "falla operacional", "falla operativa", "falha operativa", "schaefer", "knapp", "engenharia", "manutencion",
           "falha eletrica", "facilities", "payments", "paysafe", "invent", "operaciones"):
        return "Falha Operacional"
    return "Falha Processual"


def operacao(abr, titulo, impacto):
    a = norm(abr)
    tipos = set()
    if re.search(r"(^|[\s,-])(cd|pea|pa light|armazem)\b", a):
        tipos.add("CD")
    if re.search(r"\bhub\b", a):
        tipos.add("HUB")
    if "fabrica" in a:
        tipos.add("Fábrica")
    if not tipos:  # abrangência só com país: olha o início do impacto
        i = norm(impacto)
        if re.search(r"\bcds?\b|\bpeas?\b", i[:60]):
            tipos.add("CD")
        if re.search(r"\bhubs?\b", i[:60]):
            tipos.add("HUB")
        if re.search(r"\bfabrica", i[:60]):
            tipos.add("Fábrica")
        if "operacoes logistica" in i:
            tipos.update({"CD", "HUB"})
    if len(tipos) > 1:
        return "Múltiplas (Fábrica/Hub/CD)"
    if tipos == {"CD"}:
        return "Centros de Distribuição (CDs)"
    if tipos == {"HUB"}:
        return "Operações de Hub"
    if tipos == {"Fábrica"}:
        return "Operações de Fábrica"
    tt = norm(titulo)
    if tem(tt, "captac", "vitrine", "revista digital", "mi negocio", "stock de productos", "registro de productos",
           "pedidos vd", "pedidos vol",
           "integracao de pedidos", "integracion de pedidos", "estoque"):
        return "Captação"
    return "Corporativo / Outros"


def macroprocesso(op):
    if op == "Captação":
        return "Comercial / Captação"
    if op == "Corporativo / Outros":
        return "Corporativo / Outros"
    return "Operações Logísticas"


def tratativa(sol):
    s = norm(sol)
    if not s:
        return "Sem registro"
    if tem(s, "troca d", "substituicao", "nova versao", "expandindo", "expansao", "tvarv", "metricas de scaling",
           "webconfig", "reducao del limite", "ajuste en el registro", "ajuste do registro",
           "inclusion de alcance", "registro de ciclos", "ajuste en la configuracion"):
        return "Causa Raiz Tratada"
    if tem(s, "rollback", "reinici", "reinicio", "reinicializ", "sem intervenc", "sin intervenc", "via rca",
           "paliativ", "estorno", "extorno", "isolamento", "desligamento", "reautentica", "reativacao",
           "desactivacion", "reenvio", "reenvio", "subida manual", "cancelacion", "restabelec", "restablec",
           "remocao das promocoes", "reprocess", "ejecucion manual", "recebimento manual", "inclusao manual",
           "limpeza da fila", "limpeza manual", "limpeza sistemica", "limpeza e liberacao", "limpieza y liberacion",
           "liberacao dos recursos", "desbloqueio", "reparacao dos recursos", "reduziu", "estimulo manual",
           "conclusao do ciclo de reprocessamento", "normalizacao", "energia restabelecida", "limpeza", "limpieza",
           "remocao", "desvincula", "exclusao do material", "exclusao dos materiais", "download do programa",
           "ajuste manual", "cancelamento"):
        return "Apenas Sintoma"
    return "Causa Raiz Tratada"


def sintoma(titulo, impacto, op):
    i = norm(impacto) + " " + norm(titulo)
    # logística: vale o primeiro verbo citado (separar → receber → faturar/expedir)
    pos = {}
    logistica = op not in ("Captação", "Corporativo / Outros")
    for nome, pads in (("Parada/Lentidão na Separação (Picking)", (r"separa", r"picking", r"abastecimento das linhas")),
                       ("Falha no Recebimento de Cargas", (r"receb", r"recib", r"recibir", r"receber")),
                       ("Falha no Faturamento / Expedição", (r"fatura", r"factura", r"exped", r"bipagem", r"minuta"))):
        achados = [m.start() for p in pads for m in [re.search(p, norm(impacto))] if m]
        if achados and logistica:
            pos[nome] = min(achados)
    if pos:
        return min(pos, key=pos.get)
    regras = [
        ("Divergência de Estoque Logístico (SAP × WMS)", ("divergencia de status",)),
        ("Falha na Produção / Movimentação de Fábrica", ("pesagem", "materia-prima", "movimentacao de materia")),
        ("Erro em Vitrine, Estoque e Catálogo", ("vitrine", "estoque", "stock", "inventario", "valor en cero")),
        ("Erro na Captação de Pedidos (VD/VOL)", ("captar", "captac", "carrito", "carrinho", "cashback")),
        ("Falha em Pagamentos e Cobranças", ("pix", "pagar", "pagamento", "pago", "cobranc", "cobnet")),
        ("Erro na Captação de Pedidos (VD/VOL)", ("finalizar pedidos",)),
        ("Erro na Integração de Pedidos", ("integracao", "integracion", "replicacion")),
        ("Falha em Cadastro / Registro de CBs (GPP)", ("cadastro", "token de registro", "registro unico")),
        ("Falha em Relatórios e Indicadores", ("relatorio", "indicador")),
        ("Falha em Atendimento, Dynamics e Acessos", ("atendimento", "atencion", "dynamics", "autentic",
                                                     "acessar", "acceder", "dominio", "zscaler", "pdv")),
    ]
    for nome, pads in regras:
        if tem(i, *pads):
            return nome
    return "Outros Sintomas"


def causa_raiz(nat, origem, ofensor, sol, titulo):
    o = norm(origem)
    of = norm(ofensor)
    t = of + " " + norm(sol)
    regras = [
        ("Travamento de Placa de Rede (Servidor Wamas)", lambda: tem(of, "placa de rede")),
        ("Falha de Comunicação na Rede Profibus", lambda: tem(of, "profibus")),
        ("Falha Elétrica / Energia / UPS / Gerador", lambda: tem(t, "energia", "eletric", "electric", "gerador",
                                                                 "nobreak", r"ups\b", "inundacion")),
        ("Falha na Interface S/4 ↔ OSGT", lambda: tem(t, "osgt")),
        ("Comunicação com SEFAZ / SAP DRC", lambda: tem(t, "sefaz")),
        ("Mudança / Deploy / Release com Efeito Colateral (CHG)",
         lambda: tem(of, "chg", "deploy", "release", "upgrade", "add-on", "subida de parametro",
                     "alteracao de parametrizacao")),
        ("Capacidade / Estouro de Limite, Memória ou Banco",
         lambda: tem(of, "estouro", "alto consumo", "sobrecarga", "sobrecarregou", "memoria", "10 milhoes",
                     "limite")),
        ("Configuração Comercial / Promoções / Alcance (PLCOM)",
         lambda: tem(o, "plcom", "registro", "implementacion") or
         (nat == "Não Tecnologia" and tem(t, "promoc", "alcance", "pedido minimo", "kit de navidad", "subciclo",
                                           "showroom", "ciclo"))),
        ("Falha de Automação / Picking (Schaefer, Knapp, Invent)",
         lambda: tem(o, "schaefer", "knapp", "invent") or tem(of, "schaefer", "picking", r"wcs\b", r"transportador\b",
                                                               r"clp\b", r"pcx\b", "knapp", r"ddc\b")),
        ("Falta ou Erro de Cadastro / Expansão (SKU, Lote, Material)",
         lambda: tem(o, "cadastro", "qualidade") or
         (nat == "Não Tecnologia" and tem(of, "cadastr", "expansao do lote", "lote cadastrado"))),
        ("Acesso, Autenticação ou Credenciais (Zscaler / Azure / Chaves)",
         lambda: tem(t, "zscaler", "azure", "access key", "secret key", "token", "credenc", "permiso",
                     "autenticacao entre", "autenticacion")),
        ("Falha de Rede / Link / DNS / Firewall",
         lambda: tem(t, "enlace", "cirion", "fqdn", "dns", "firewall", "certificado", "rede da csu",
                     "desviacion horaria")),
        ("Indisponibilidade de Fornecedor / Sistema Externo",
         lambda: tem(t, "microsoft", "paysafe", "proveedor", "sistema externo", "indisponibilidade do sistema")),
        ("Falha de Servidor / Serviço de Infraestrutura",
         lambda: tem(t, "servidor", "saga", "wave link", "wavelink", "citrix", "oam", "manhattan", "motor")),
        ("Erro Operacional / Fiscal / Regra em Carga ou Ordem", lambda: nat == "Não Tecnologia"),
    ]
    for nome, cond in regras:
        if cond():
            return nome
    return "Falha em Integração / Fila / Inconsistência de Dados"


def tecnologia(r):
    t = norm(" ".join([r["Ofensor"], r["Solução Aplicada"], r["Título do Incidente"], r["Impacto"]]))
    o = norm(r["Origem"])
    regras = [
        ("WAMAS / SSI Schaefer (Automação CD)", lambda: tem(o, "schaefer") or tem(t, "wamas", r"ssi\b", r"pcx\b", "schaefer",
                                                                                     "transportador jpt", r"clp\b", r"wcs\b")),
        ("Knapp / DDC (Automação CD)", lambda: tem(o, "knapp") or tem(t, "knapp", r"ddc\b")),
        ("Invent / MFC (Automação CD)", lambda: tem(o, "invent") or re.search(r"\binvent\b", t)),
        ("Rede Industrial Profibus (Automação CD)", lambda: tem(t, "profibus")),
        ("Infraestrutura Elétrica / Facilities (CD/Hub)", lambda: tem(t, "energia", "eletric", "electric",
                                                                       "gerador", "nobreak", r"ups\b",
                                                                       "inundacion")),
        ("Manhattan (WMS / MAWM)", lambda: tem(t, "manhattan", "mawm")),
        ("SAP S/4 ↔ OSGT (Exportação)", lambda: tem(t, "osgt")),
        ("SAP DRC / SEFAZ", lambda: tem(t, "sefaz", "drc")),
        ("Infraestrutura de Rede / DNS / Cloud", lambda: tem(t, "enlace", "cirion", "fqdn", "dns", "firewall",
                                                              "certificado", "rede da csu", "dominio",
                                                              "datacenter")),
        ("Zscaler / Azure AD", lambda: tem(t, "zscaler", "azure")),
        ("Microsoft Dynamics (Atendimento)", lambda: tem(t, "dynamics", "microsoft", "herramientas de atencion")),
        ("GPP / BRM", lambda: tem(t, "gpp", "brm")),
        ("EmanaPay / Revista Digital", lambda: tem(t, "emanapay", "revista digital", "ledger")),
        ("Vitrine / Promotion-Core", lambda: tem(t, "vitrine", "promotion-core")),
        ("GSP / Mi Negocio (Captação LATAM)", lambda: tem(t, "gsp", "mi negocio")),
        ("OTM", lambda: tem(t, r"otm\b")),
        ("JD Edwards", lambda: tem(t, "jd edwards")),
        ("Evolutio", lambda: tem(t, "evolutio")),
        ("Gera", lambda: tem(t, r"gera\b")),
        ("GPC / Plugin", lambda: tem(t, r"gpc\b")),
        ("Wavelink", lambda: tem(t, "wavelink", "wave link")),
        ("Servidor Saga", lambda: tem(t, r"saga\b")),
        ("Citrix", lambda: tem(t, "citrix")),
        ("COBNET", lambda: tem(t, r"cobnet\b")),
        ("Akamai / Link de Pagamento", lambda: tem(t, "akamai")),
        ("PaySafe", lambda: tem(t, "paysafe")),
        ("Cegid (PDV Varejo)", lambda: tem(t, "cegid", r"pdv\b")),
        ("OAM (Autenticação)", lambda: tem(t, r"oam\b")),
        ("Servidor EEM", lambda: tem(t, r"eem\b")),
        ("Relatórios / Indicadores FV", lambda: tem(t, "relatorio", "indicador")),
        ("Integração Salesforce ↔ SAP (Pedidos)", lambda: tem(t, "salesforce")),
        ("Plataforma de Captação (App / Web VD-VOL)",
         lambda: tem(norm(r["Título do Incidente"]), "captac", "estoque", "stock", "registro de productos", "pedidos vd", "pedidos vol",
                     "integracion de pedidos") or tem(t, "pods", "hpa", "cashback")),
        ("SAP / ERP & WMS (Logística / Cadastros)", lambda: True),
    ]
    for nome, cond in regras:
        if cond():
            return nome


SEM_REGISTRO = "Sem registro"
GENERICAS = ("Erro Operacional / Fiscal / Regra em Carga ou Ordem", "Falha em Integração / Fila / Inconsistência de Dados")


# ----------------------------------------------------------------------------- pipeline
def enriquecer(linhas):
    saida = []
    for r in linhas:
        ini, fim = _data(r["Definição do INC"]), _data(r["Hora de Encerramento"])
        ini, fim, corrigido = _corrigir_ano(ini, fim)
        dur = None
        if ini and fim:
            h = (fim - ini).total_seconds() / 3600
            dur = round(h, 2) if h >= 0 else None
        sem, sem_ord = semana(ini) if ini else ("Sem data", "9999")
        nat = natureza(r["Origem"])
        texto = norm(" ".join([r["Ofensor"], r["Solução Aplicada"], r["Título do Incidente"]]))
        op = operacao(r["Abrangência"], r["Título do Incidente"], r["Impacto"])
        abr = re.sub(r"\s+", " ", r["Abrangência"]).strip()
        # IC da Daily sem linha na RegistroINC: sem ofensor/solução, a causa e a tecnologia só saem de regra
        # apoiada na origem ou no título; o que seria palpite genérico fica "Sem registro".
        tem_reg = r.get("_registro", True)
        causa = causa_raiz(nat, r["Origem"], r["Ofensor"], r["Solução Aplicada"], r["Título do Incidente"])
        tec = tecnologia(r)
        saida.append({
            "inc": r["Chamado"],
            "sev": re.sub(r"\s+", " ", r["Severidade"]).upper().strip(),
            "titulo": r["Título do Incidente"].strip(),
            "local": abr,
            "origem": re.sub(r"\s+", " ", r["Origem"]).strip(),
            "origemCurta": origem_curta(r["Origem"]),
            "impacto": re.sub(r"[✅\s]+", " ", r["Impacto"]).strip(),
            "abertura": ini.strftime("%Y-%m-%d %H:%M") if ini else "",
            "encerramento": fim.strftime("%Y-%m-%d %H:%M") if fim else "",
            "anoCorrigido": corrigido,
            "dur": dur,
            "mes": f"{MESES[ini.month - 1]}/{ini.year}" if ini else "",
            "semana": sem,
            "semanaOrd": sem_ord,
            "ofensor": re.sub(r"\s+", " ", r["Ofensor"]).strip(),
            "solucao": re.sub(r"\s+", " ", r["Solução Aplicada"]).strip(),
            "nat": nat,
            "sub": subcategoria(nat, r["Origem"], texto),
            "op": op,
            "macro": macroprocesso(op),
            "trat": tratativa(r["Solução Aplicada"]),
            "sint": sintoma(r["Título do Incidente"], r["Impacto"], op),
            "causa": causa if (tem_reg or causa not in GENERICAS) else SEM_REGISTRO,
            "tec": tec if (tem_reg or tec != "SAP / ERP & WMS (Logística / Cadastros)") else SEM_REGISTRO,
            "registro": r.get("_registro", True),
        })
    # mesma origem escrita com maiúsculas diferentes ("Falha operacional" / "Falha Operacional"): fica a grafia mais usada
    formas = {}
    for x in saida:
        formas.setdefault(x["origemCurta"].lower(), []).append(x["origemCurta"])
    for x in saida:
        f = formas[x["origemCurta"].lower()]
        x["origemCurta"] = max(sorted(set(f)), key=f.count)
    saida.sort(key=lambda x: x["abertura"])
    return saida
