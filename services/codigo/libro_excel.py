"""Un Excel leído para compararlo: celdas, fórmulas y referencias, y dónde quedó en el libro nuevo cada fila y columna del original."""

import io
import re
import unicodedata
import zipfile
from bisect import bisect_left, bisect_right
from collections import Counter
from functools import cache, lru_cache
from math import inf

import numpy as np
import openpyxl
from openpyxl.formula.tokenizer import Token, Tokenizer
from openpyxl.utils import column_index_from_string, get_column_letter, range_boundaries

# hoja (None es la misma de la fórmula), fila y columna donde empieza, fila y columna donde termina. En A:A las filas van en None.
Rango = tuple[str | None, int | None, int | None, int | None, int | None]

CELDAS = re.compile(r"(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?")
COLUMNAS = re.compile(r"\$?([A-Z]{1,3}):\$?([A-Z]{1,3})")
FILAS = re.compile(r"\$?(\d+):\$?(\d+)")
# Filas que resumen a las de arriba: no son un dato que se quedó por fuera de una suma.
TOTAL = re.compile(r"^(sub ?total|gran total|total|suma|sumas|promedio|costo directo|costos? indirectos?|aiu|a i u|iva|administracion|imprevistos?|utilidad|valor total|saldo|diferencia|avance)\b")

# El número de un ítem o de un capítulo: «4.1», «A», «IV», «Capítulo 4» o el de «Subtotal 4». Cambia al quitar uno y renumerar.
ITEM = re.compile(r"(?:[a-z]{1,2} ?)?\d{1,3}(?: \d{1,3})*|[a-z]|[ivx]{1,4}")
# «100 m2 de placa» empieza por una medida, no por un ítem.
NUMERO = re.compile(r"^((?:(?:sub ?total|total|capitulo|cap|item|del?) )*)\d{1,3}(?: \d{1,3})*\b(?! (?:[mck]?m[23]?|ml|kg|und?)\b) ?")

# Las que llenan las celdas de al lado, y otras que LibreOffice no tiene. El resto del libro puede depender de ellas.
DERRAMA = re.compile(r"\b(?:FILTER|SEQUENCE|UNIQUE|SORT|SORTBY|RANDARRAY|TEXTSPLIT|TEXTBEFORE|TEXTAFTER|TOCOL|TOROW|VSTACK|HSTACK|WRAPROWS|WRAPCOLS|TAKE|DROP|EXPAND|CHOOSECOLS|CHOOSEROWS|LAMBDA|GROUPBY|PIVOTBY)\(", re.I)
# Un formato de TEXT con letras, punto o coma depende del idioma. Antes de marzo de 1900 Excel cuenta un día que no existió.
OTRO_RESULTADO = re.compile(r'\bTEXT\([^"]*"[^"]*[^"0#% ]|\bDATE\(\s*(?:1[0-8]\d\d|1900|\d{1,3})\s*,|\b(?:DAY|MONTH|YEAR|WEEKDAY|WEEKNUM|EDATE|EOMONTH)\(\s*\d{1,2}\s*[,)]', re.I)
# Con una celda vacía leen el día cero: para Excel es de 1900 y para LibreOffice de 1899.
CON_FECHA = re.compile(r"\b(?:DAY|MONTH|YEAR|EDATE|EOMONTH)\(", re.I)


@lru_cache(maxsize=200_000, typed=True)
def plano(valor: object) -> str:
    texto = unicodedata.normalize("NFKD", str(valor or "")).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", texto.lower()).split())


def sin_item(texto: str) -> str:
    return NUMERO.sub(r"\1", plano(texto)).strip()


def sin_numero(escritos: list[object]) -> tuple[str, ...]:
    """Lo escrito en una fila, sin su número de ítem. Si no queda ningún texto, completo."""
    salen = [sin_item(v) if isinstance(v, str) else str(v) for v in escritos]
    primero = escritos[0] if escritos else None
    if ITEM.fullmatch(plano(primero)) if isinstance(primero, str) else isinstance(primero, (int, float)) and abs(primero) < 1000:
        salen[0] = ""
    quedan = tuple(x for x in salen if x)
    return quedan if any(re.search("[a-z]{2}", x) for x in quedan) else tuple(map(str, escritos))


@lru_cache(maxsize=100_000)
def partes(formula: str) -> tuple[tuple[str, object], ...]:
    """La fórmula en pedazos: («ref», rango y qué lleva $), («nombre», texto) u («otro», texto)."""
    salen: list[tuple[str, object]] = []
    for t in Tokenizer(formula).items:
        if t.type == Token.WSPACE:
            continue
        if t.type != Token.OPERAND or t.subtype != Token.RANGE:
            texto = t.value if t.subtype == Token.TEXT else t.value.upper().replace("_XLFN.", "").replace("_XLWS.", "")
            salen.append(("otro", texto))
            continue
        hoja, _, lugar = t.value.rpartition("!")
        hoja = hoja[1:-1].replace("''", "'") if hoja.startswith("'") else hoja
        # Otro libro o varias hojas a la vez: se compara como texto.
        if "[" in hoja or ":" in hoja:
            salen.append(("otro", t.value.upper()))
            continue
        lugar = lugar.upper()
        if m := CELDAS.fullmatch(lugar):
            c1, f1 = column_index_from_string(m[2]), int(m[4])
            c2, f2 = (column_index_from_string(m[6]), int(m[8])) if m[6] else (c1, f1)
            rango = (hoja or None, min(f1, f2), min(c1, c2), max(f1, f2), max(c1, c2))
            salen.append(("ref", (rango, (bool(m[3]), bool(m[1]), bool(m[7] if m[6] else m[3]), bool(m[5] if m[6] else m[1])))))
        elif m := COLUMNAS.fullmatch(lugar):
            salen.append(("ref", ((hoja or None, None, column_index_from_string(m[1]), None, column_index_from_string(m[2])), (True,) * 4)))
        elif m := FILAS.fullmatch(lugar):
            salen.append(("ref", ((hoja or None, int(m[1]), None, int(m[2]), None), (True,) * 4)))
        else:
            salen.append(("nombre", t.value.upper()))
    return tuple(salen)


def rangos(formula: str, hoja: str) -> list[Rango]:
    return [(v[0][0] or hoja, *v[0][1:]) for tipo, v in partes(formula) if tipo == "ref"]


def escrito(formula: str) -> list[object]:
    """Lo que la fórmula trae además de sus referencias: funciones, operaciones y números. Sumar un término más no cuenta."""
    return [v for tipo, v in partes(formula) if tipo == "otro" and v not in ("+", ",")]


def es_suma(formula: str) -> bool:
    """Si solo suma celdas, como =SUM(E5:E9) o =E10+E14: el orden no importa y su resultado es un subtotal."""
    return bool(rangos(formula, "")) and set(escrito(formula)) <= {"SUM(", "SUBTOTAL(", "9", "109", "(", ")"}


def forma(formula: str, fila: int, columna: int) -> tuple[object, ...]:
    """La fórmula vista desde su celda: =E7*F7 en la fila 7 y =E8*F8 en la 8 tienen la misma."""
    salen: list[object] = []
    for tipo, v in partes(formula):
        if tipo != "ref":
            salen.append(v)
            continue
        (hoja, f1, c1, f2, c2), (a, b, c, d) = v
        salen.append((hoja, *[x if fija or x is None else ("+", x - desde) for x, fija, desde in ((f1, a, fila), (c1, b, columna), (f2, c, fila), (c2, d, columna))]))
    return tuple(salen)


def celda(fila: int | None, columna: int | None) -> str:
    return f"{get_column_letter(columna) if columna else ''}{fila or ''}"


def nombre_de(r: Rango) -> str:
    return celda(*r[1:3]) if r[1:3] == r[3:5] and r[1] and r[2] else f"{celda(*r[1:3])}:{celda(*r[3:5])}"


@cache
def decimales_que_muestra(formato: str) -> tuple[int, int] | None:
    """Por cuánto multiplica el formato lo que muestra y con cuántos decimales. None si es de fecha, de texto, de fracciones o en miles."""
    limpio = re.sub(r'"[^"]*"|\\.|_.|\*.|\[[^\]]*\]', "", formato).split(";")[0]
    m = re.search(r"[#0?](?:[#0?,]*[#0?])?(?:\.([#0?]*))?(,*)", limpio)
    return None if not m or m[2] or re.search(r"[A-Za-z@/]", limpio) else (100 if "%" in limpio else 1, len(m[1] or ""))


def decimales_tapados(v: float, formato: str) -> tuple[int, bool] | None:
    """
    Los decimales de un número que su formato no muestra, como 1,63 que se ve 2, y si lo que se ve se aleja más de 10 %.
    Uno con más de cuatro decimales salió de una cuenta, como un promedio, y ahí redondear es a propósito.
    """
    if not (muestra := decimales_que_muestra(formato)):
        return None
    visto = round(abs(v) * muestra[0], 9)
    tiene = next((n for n in range(5) if round(visto, n) == visto), 0)
    return (tiene, abs(round(visto, muestra[1]) - visto) > 0.1 * visto) if tiene > muestra[1] else None


class Hoja:
    def __init__(self, nombre: str) -> None:
        self.nombre = nombre
        self.datos: dict[tuple[int, int], object] = {}
        self.formulas: dict[tuple[int, int], str] = {}
        # Lo que dan las fórmulas al recalcular. Se llena después.
        self.reales: dict[tuple[int, int], object] = {}
        self.sin_leer = 0
        self.negritas: set[tuple[int, int]] = set()
        self.porcentajes: set[tuple[int, int]] = set()
        # De los números escritos con decimales que no se ven: cuántos, si cambia lo que se lee, y el formato.
        self.tapados: dict[tuple[int, int], tuple[int, bool, str]] = {}
        # Los textos largos con ajuste de línea.
        self.ajustados: set[tuple[int, int]] = set()
        # Filtro, tablas, validación y formato condicional: (qué es, rango).
        self.areas: list[tuple[str, Rango]] = []
        self.con_totales: set[str] = set()

    @classmethod
    def de_openpyxl(cls, ws) -> "Hoja":
        h = cls(ws.title)
        matrices: list[tuple[str, tuple[int, int, int, int]]] = []
        for lugar, celda in ws._cells.items():
            v = celda.value
            if v is None:
                continue
            if celda.data_type == "f":
                texto = v if isinstance(v, str) else getattr(v, "text", None)
                if texto:
                    h.formulas[lugar] = texto if texto.startswith("=") else f"={texto}"
                    if not isinstance(v, str):
                        matrices.append((h.formulas[lugar], range_boundaries(v.ref)))
                else:
                    # Una tabla de datos («análisis de hipótesis») no trae su fórmula.
                    h.sin_leer += 1
            elif not isinstance(v, str) or v.strip():
                h.datos[lugar] = v
                if celda.font.b:
                    h.negritas.add(lugar)
                # En 0"%" el signo es solo un letrero: 19 se ve 19 %.
                if "%" in celda.number_format and "%" in re.sub(r'"[^"]*"|\\.', "", celda.number_format):
                    h.porcentajes.add(lugar)
                if type(v) is float and (tapa := decimales_tapados(v, celda.number_format)):
                    h.tapados[lugar] = (*tapa, celda.number_format)
                if isinstance(v, str) and len(v) > 40 and celda.alignment.wrap_text:
                    h.ajustados.add(lugar)
        # Cada celda de una fórmula matricial es esa fórmula, aunque el archivo solo la traiga en la primera.
        for texto, (c1, f1, c2, f2) in matrices:
            for lugar in ((f, c) for f in range(f1, f2 + 1) for c in range(c1, c2 + 1)):
                h.datos.pop(lugar, None)
                h.formulas[lugar] = texto
        h.cerrar()

        def area(que: str, sqref: object) -> None:
            for c1, f1, c2, f2 in map(range_boundaries, str(sqref).split()):
                h.areas.append((que, (h.nombre, f1, c1, f2, c2)))

        for v in ws.data_validations.dataValidation:
            area("la lista desplegable" if v.type == "list" else "la validación de datos", v.sqref)
        for v in ws.conditional_formatting:
            area("el formato condicional", v.sqref)
        if ws.auto_filter.ref:
            area("el filtro", ws.auto_filter.ref)
        for t in ws.tables.values():
            area(f"la tabla {t.displayName}", t.ref)
            if t.totalsRowCount:
                h.con_totales.add(f"la tabla {t.displayName}")
        return h

    @classmethod
    def de_filas(cls, nombre: str, filas: list[list[object]]) -> "Hoja":
        h = cls(nombre)
        h.datos = {(f, c): v for f, fila in enumerate(filas, 1) for c, v in enumerate(fila, 1) if v not in (None, "") and str(v).strip()}
        h.cerrar()
        return h

    def cerrar(self) -> None:
        self.por_fila: dict[int, list[int]] = {}
        self.por_columna: dict[int, list[int]] = {}
        for f, c in sorted([*self.datos, *self.formulas]):
            self.por_fila.setdefault(f, []).append(c)
            self.por_columna.setdefault(c, []).append(f)
        self.veces = Counter((c, v) for (_, c), v in self.datos.items() if isinstance(v, str))
        self.alto = max(self.por_fila, default=0)
        self.ancho = max(self.por_columna, default=0)
        # Lo que identifica a una fila, de lo más exacto a lo menos: todo lo escrito, y sus dos primeros textos si algo cambió.
        # Cada uno también sin el número del ítem. A un subtotal lo identifica la fila de arriba: «Subtotal 4» pasa a ser el de otro capítulo.
        self.claves: list[list[object]] = [[None] * self.alto for _ in range(4)]
        arriba: tuple[str, ...] = ()
        for f, columnas in self.por_fila.items():
            escritos = [self.datos[f, c] for c in columnas if (f, c) in self.datos]
            textos = [v for v in escritos if isinstance(v, str) and plano(v)]
            todo, nombre = sin_numero(escritos), sin_numero(textos)[:2]
            # «Capítulo 4», sin más, tampoco dice cuál es.
            exactas = ((arriba, *todo),) * 2 if todo and self.es_total(f) else (todo if todo in (("capitulo",), ("cap",), ("item",)) else tuple(map(str, escritos)), todo)
            for claves, clave in zip(self.claves, (*exactas, nombre, tuple(map(plano, textos[:2])))):
                claves[f - 1] = clave or None
            arriba = nombre
        self.textos = self.claves[2]

    def tiene(self, fila: int, columna: int) -> bool:
        return (fila, columna) in self.datos or (fila, columna) in self.formulas

    def valor(self, fila: int, columna: int) -> object:
        return self.datos.get((fila, columna), self.reales.get((fila, columna)))

    def tipo(self, fila: int, columna: int) -> str | None:
        if not self.tiene(fila, columna):
            return None
        v = self.valor(fila, columna)
        return "texto" if isinstance(v, str) else "numero" if v is None or isinstance(v, (int, float)) else "fecha"

    def textos_de(self, fila: int) -> set[tuple[int, str]]:
        return {(c, sin_item(v)) for c in self.por_fila[fila] if isinstance(v := self.datos.get((fila, c)), str)}

    def titulos(self) -> list[int]:
        """Las filas de encima del encabezado con un solo texto corto, como el título de la hoja. Lo largo es una nota."""
        primera = next((f for f, columnas in self.por_fila.items() if len(columnas) > 1), 0)
        return [f for f, (c, *_) in self.por_fila.items() if f < primera and isinstance(v := self.datos.get((f, c)), str) and len(v) <= 80]

    def rotulo(self, fila: int, largo: int | None = 50) -> str:
        """El texto que nombra la fila: de los tres primeros, el que menos se repite en su columna y, entre esos, el más largo. Antes puede ir un código o un municipio."""
        textos = [(c, self.datos[fila, c]) for c in self.por_fila.get(fila, []) if isinstance(self.datos.get((fila, c)), str) and re.search(r"[^\W\d]{2}", self.datos[fila, c])][:3]
        texto = " ".join(max(textos, key=lambda t: (-self.veces[t], len(t[1])), default=(0, ""))[1].split())
        return texto if largo is None or len(texto) <= largo else texto[: largo - 1].rstrip() + "…"

    def titulo(self, columna: int) -> str:
        """El encabezado de la columna: su primer texto con otro al lado, para no tomar el título de la hoja."""
        for f in self.por_columna.get(columna, [])[:30]:
            if isinstance(self.datos.get((f, columna)), str) and len(self.por_fila[f]) > 1:
                return " ".join(str(self.datos[f, columna]).split())[:40]
        return ""

    def es_total(self, fila: int) -> bool:
        return any(isinstance(self.datos.get((fila, c)), str) and TOTAL.match(plano(self.datos[fila, c])) for c in self.por_fila.get(fila, [])[:6])

    def se_parece(self, fila: int, a: int) -> bool:
        """Si la fila llena casi las mismas columnas que la otra: una nota suelta no es una fila de la tabla."""
        otra = self.por_fila.get(a, [])
        return len(set(otra) & set(self.por_fila.get(fila, []))) >= 0.6 * len(otra) > 0

    def con_datos(self, rango: Rango) -> tuple[int, int] | None:
        """La primera y la última fila del rango que tienen algo."""
        _, f1, c1, f2, c2 = rango
        extremos = []
        for c in range(c1 or 1, min(c2 or self.ancho, self.ancho) + 1):
            filas = self.por_columna.get(c, [])
            i, j = bisect_left(filas, f1 or 1), bisect_right(filas, f2 or self.alto)
            if i < j:
                extremos += [filas[i], filas[j - 1]]
        return (min(extremos), max(extremos)) if extremos else None


class Libro:
    def __init__(self, hojas: list[Hoja], definidos: dict[str, str] | None = None) -> None:
        self.hojas = {h.nombre: h for h in hojas}
        self.ancho = max((h.ancho for h in hojas), default=0)
        self.formulas = {(h.nombre, *lugar): formula for h in hojas for lugar, formula in h.formulas.items()}
        # Los nombres definidos, como VALOR_TOTAL, con la referencia que guardan.
        self.definidos = definidos or {}

    @classmethod
    def abrir(cls, contenido: bytes) -> "Libro":
        w = openpyxl.load_workbook(io.BytesIO(contenido))
        return cls([Hoja.de_openpyxl(ws) for ws in w.worksheets], {k.upper(): f"={v.attr_text}" for k, v in w.defined_names.items() if v.attr_text})

    def usa(self, formula: str, hoja: str) -> list[Rango]:
        """Lo que usa una fórmula, también por medio de un nombre definido."""
        return [*rangos(formula, hoja), *(r for tipo, v in partes(formula) if tipo == "nombre" for r in rangos(self.definidos.get(v, "="), ""))]

    def alcance(self, usados: list[Rango]) -> list[Rango]:
        """Lo que usa, también por medio de un subtotal."""
        salen = list(usados)
        for hoja, f1, c1, f2, c2 in salen:
            formula = self.hojas[hoja].formulas.get((f1, c1), "") if hoja in self.hojas and (f1, c1) == (f2, c2) else ""
            if formula and es_suma(formula):
                salen += [x for x in self.usa(formula, hoja) if x not in salen]
        return salen

    def dudosas(self) -> set[tuple[str, int, int]]:
        """Las fórmulas que LibreOffice no calcula como Excel, y las que dependen de ellas."""
        salen: set[tuple[str, int, int]] = set()
        # Entre qué filas de cada columna hay alguna. Lo que derrama puede llenar todo lo que tiene abajo y a la derecha.
        tramos: dict[tuple[str, int], tuple[float, float]] = {}

        def toca(r: Rango) -> bool:
            hoja, f1, c1, f2, c2 = r
            unas = ((c, tramos.get((hoja, c), (inf, 0))) for c in range(c1 or 1, min(c2 or 16384, (c1 or 1) + self.ancho) + 1))
            return any((f1 or 1) <= hasta and (f2 or inf) >= desde and ((f1, c1) != (f2, c2) or hasta == inf or (hoja, f1, c) in salen) for c, (desde, hasta) in unas)

        def vacia(r: Rango) -> bool:
            h = self.hojas.get(r[0])
            return h is not None and r[1:3] == r[3:5] and r[1:3] not in h.formulas and not h.datos.get(r[1:3])

        crecen = True
        while crecen:
            crecen = False
            for quien, formula in self.formulas.items():
                hoja, f, c = quien
                derrama = DERRAMA.search(formula)
                if quien not in salen and (derrama or OTRO_RESULTADO.search(formula) or any(map(toca, self.usa(formula, hoja))) or (CON_FECHA.search(formula) and "IF(" not in formula.upper() and any(map(vacia, rangos(formula, hoja))))):
                    crecen = True
                    salen.add(quien)
                    for x in range(c, self.ancho + 1 if derrama else c + 1):
                        desde, hasta = tramos.get((hoja, x), (f, f))
                        tramos[hoja, x] = min(desde, f), inf if derrama else max(hasta, f)
        return salen


def _sin_cruces(pares: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """De unos pares ordenados por el primero, la mayor cantidad que también va en orden por el segundo."""
    puntas: list[int] = []
    donde: list[int] = []
    previo = [-1] * len(pares)
    for i, (_, b) in enumerate(pares):
        k = bisect_left(puntas, b)
        previo[i] = donde[k - 1] if k else -1
        puntas[k : k + 1], donde[k : k + 1] = [b], [i]
    salen, i = [], donde[-1] if donde else -1
    while i >= 0:
        salen.append(pares[i])
        i = previo[i]
    return salen[::-1]


def alinear(a: list[list[object]], b: list[list[object]]) -> np.ndarray:
    """
    Dónde quedó cada fila (o columna) de `a` en `b`, contando desde 1. Cero si no se encontró. Cada lista trae
    las claves de la más exacta a la menos. Se usan las que no se repiten como puntos fijos, y lo que queda
    entre dos puntos solo se empareja por orden si mide lo mismo: dos filas iguales no se confunden.
    """
    quedo = np.zeros(len(a[0]) + 1, dtype=np.int64)
    tramos = [(0, len(a[0]), 0, len(b[0]), 0)]
    while tramos:
        a1, a2, b1, b2, nivel = tramos.pop()
        if nivel == len(a):
            if a2 - a1 == b2 - b1:
                quedo[a1 + 1 : a2 + 1] = np.arange(b1 + 1, b2 + 1)
            continue
        ca, cb = a[nivel], b[nivel]
        while a1 < a2 and b1 < b2 and ca[a1] == cb[b1]:
            quedo[a1 + 1] = b1 + 1
            a1, b1 = a1 + 1, b1 + 1
        while a1 < a2 and b1 < b2 and ca[a2 - 1] == cb[b2 - 1]:
            quedo[a2] = b2
            a2, b2 = a2 - 1, b2 - 1
        if a1 == a2 or b1 == b2:
            continue
        unicas = []
        for claves, desde, hasta in ((ca, a1, a2), (cb, b1, b2)):
            vistas: dict[object, int] = {}
            for i in range(desde, hasta):
                vistas[claves[i]] = -1 if claves[i] in vistas else i
            unicas.append(vistas)
        pares = [(i, unicas[1][k]) for k, i in unicas[0].items() if k is not None and i >= 0 and unicas[1].get(k, -1) >= 0]
        fijos = _sin_cruces(pares)
        if not fijos:
            tramos.append((a1, a2, b1, b2, nivel + 1))
            continue
        for i, j in [*fijos, (a2, b2)]:
            if i < a2:
                quedo[i + 1] = j + 1
            if a1 < i or b1 < j:
                tramos.append((a1, i, b1, j, nivel))
            a1, b1 = i + 1, j + 1
    # Las que cambiaron de lugar, como al ordenar una tabla.
    usadas = set(quedo.tolist())
    for ca, cb in zip(a, b):
        sueltas = [{}, {}]
        for claves, libre, vistas in ((ca, lambda i: not quedo[i + 1], sueltas[0]), (cb, lambda i: i + 1 not in usadas, sueltas[1])):
            for i, k in enumerate(claves):
                if k is not None and libre(i):
                    vistas[k] = -1 if k in vistas else i
        for k, i in sueltas[0].items():
            j = sueltas[1].get(k, -1)
            if i >= 0 and j >= 0:
                quedo[i + 1] = j + 1
                usadas.add(j + 1)
    return quedo


class Mapa:
    """Dónde quedó en la hoja nueva cada celda de la original."""

    def __init__(self, antes: Hoja, ahora: Hoja) -> None:
        self.antes, self.ahora = antes, ahora
        self.filas = alinear(antes.claves, ahora.claves)
        muestra = [f for f in antes.por_fila if self.filas[f]][:200]

        def claves(h: Hoja, filas: list[int]) -> list[list[object]]:
            exactas: list[object] = []
            titulos: list[object] = []
            for c in range(1, h.ancho + 1):
                valores = tuple(str(h.datos.get((f, c), "")) for f in filas)
                exactas.append(valores if any(valores) else None)
                titulos.append(tuple(p for p in (plano(v) for v in valores) if p and not p.replace(" ", "").isdigit())[:2] or None)
            return [exactas, titulos]

        self.columnas = alinear(claves(antes, muestra), claves(ahora, [int(self.filas[f]) for f in muestra]))
        self.de_fila = {int(n): f for f, n in enumerate(self.filas) if n}
        self.de_columna = {int(n): c for c, n in enumerate(self.columnas) if n}

    def celda(self, fila: int, columna: int) -> tuple[int, int] | None:
        f, c = (int(m[i]) if i < len(m) else 0 for m, i in ((self.filas, fila), (self.columnas, columna)))
        return (f, c) if f and c else None

    def origen(self, fila: int, columna: int) -> tuple[int, int] | None:
        f, c = self.de_fila.get(fila), self.de_columna.get(columna)
        return (f, c) if f and c else None

    def es_nueva(self, fila: int, columnas: range) -> bool:
        """Si ahí hay datos que en el original no estaban, sea en una fila agregada o en una que venía libre."""
        return any(self.ahora.tiene(fila, c) for c in columnas) and not any((o := self.origen(fila, c)) and self.antes.tiene(*o) for c in columnas)

    def formulas_perdidas(self) -> int:
        return sum(self.celda(*lugar) not in self.ahora.formulas for lugar in self.antes.formulas)

    def rango(self, r: Rango) -> Rango | None:
        """Lo que el rango original debería cubrir en la hoja nueva. None si no quedó nada de él."""
        _, f1, c1, f2, c2 = r
        if f1 != f2 or f1 is None:
            # Un rango puede ir más abajo de los datos: cuenta hasta el último.
            extremos = self.antes.con_datos(r)
            if extremos is None:
                return None
            f1, f2 = extremos if f1 is not None else (None, None)
        salen = []
        for quedo, desde, hasta in ((self.filas, f1, f2), (self.columnas, c1, c2)):
            if desde is None:
                salen.append((None, None))
                continue
            tramo = quedo[desde : hasta + 1]
            tramo = tramo[tramo > 0]
            if not len(tramo):
                return None
            salen.append((int(tramo.min()), int(tramo.max())))
        return (self.ahora.nombre, salen[0][0], salen[1][0], salen[0][1], salen[1][1])


def _en_comun(antes: Hoja, ahora: Hoja) -> float:
    """Qué parte de las filas de una hoja siguen en la otra, por sus textos."""
    a, b = (Counter(t for t in h.textos if t) for h in (antes, ahora))
    return (a & b).total() / max(1, a.total())


def es_la_misma(antes: Hoja, ahora: Hoja) -> bool:
    """Si una hoja es la misma tabla que otra, aunque le falten, le sobren o le cambien unas filas."""
    se_llama_igual = plano(antes.nombre) == plano(ahora.nombre)
    if _en_comun(antes, ahora) >= 0.6 and (se_llama_igual or sum(map(bool, antes.textos)) >= 3):
        return True
    # Sin textos, o con todos cambiados, la delatan los datos que siguen en su celda. El nuevo no trae lo que dan sus fórmulas.
    return se_llama_igual and en_su_lugar(antes, ahora)


def reemplaza(antes: Hoja, ahora: Hoja) -> bool:
    """Si una hoja de un libro hecho de cero viene a ocupar el puesto de la otra: trae todos sus encabezados y casi todas sus filas, y son la mayoría: en un consolidado hay más de otras. Que se llame igual no basta."""
    de_antes, de_ahora = ({plano(h.titulo(c)) for c in h.por_columna} - {""} for h in (antes, ahora))
    return bool(de_antes) and de_antes <= de_ahora and _en_comun(antes, ahora) >= 0.9 and _en_comun(ahora, antes) >= 0.6


def en_su_lugar(antes: Hoja, ahora: Hoja) -> bool:
    """Si casi todos los datos de la hoja nueva están en la misma celda que en la otra."""
    quietos = sum(str(v) == str(antes.datos.get(lugar)) or (isinstance(v, (int, float)) and v == antes.datos.get(lugar)) for lugar, v in ahora.datos.items())
    return quietos >= max(3, 0.6 * len(ahora.datos))


def hecho_de_cero(antes: bytes, ahora: bytes) -> bool:
    """Si el libro nuevo no es el original guardado con cambios: al editarlo conserva la fecha en que se creó o, si no la trae, su tema de colores."""
    senales = []
    for contenido in (antes, ahora):
        if not zipfile.is_zipfile(io.BytesIO(contenido)):
            # Un .xls no se puede guardar con cambios: se hace otro.
            return True
        with zipfile.ZipFile(io.BytesIO(contenido)) as z:
            creado = re.search(rb"<(?:\w+:)?created[^>]*>([^<]{10,19})", z.read("docProps/core.xml")) if "docProps/core.xml" in z.namelist() else None
            senales.append((creado and creado[1], next((z.read(n) for n in z.namelist() if n.startswith("xl/theme/")), None)))
    (fecha, tema), (otra_fecha, otro_tema) = senales
    return fecha != otra_fecha if fecha else tema is not None and tema != otro_tema


class Edicion:
    """El libro nuevo junto al original del que salió."""

    def __init__(self, antes: Libro, ahora: Libro) -> None:
        self.antes, self.ahora = antes, ahora
        self.mapas: dict[str, Mapa] = {}
        libres = dict(ahora.hojas)
        for h in antes.hojas.values():
            # «Bogotá» y «Bogota» pueden ser dos hojas: primero la que se llama exactamente igual.
            igual = h.nombre if h.nombre in libres else next((n for n in libres if n not in antes.hojas and plano(n) == plano(h.nombre)), None)
            if igual is not None:
                self.mapas[h.nombre] = Mapa(h, libres.pop(igual))
        for h in antes.hojas.values():
            igual = None if h.nombre in self.mapas else next((n for n, otra in libres.items() if es_la_misma(h, otra)), None)
            if igual is not None:
                self.mapas[h.nombre] = Mapa(h, libres.pop(igual))
        self.de_hoja = {m.ahora.nombre: m for m in self.mapas.values()}

    def esperado(self, r: Rango) -> Rango | None:
        mapa = self.mapas.get(r[0])
        return mapa.rango(r) if mapa else None
