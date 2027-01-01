"""Revisa los Excel que dejó un script antes de entregarlos, y les escribe lo que les falta (escribir_excel.py).

De cada archivo devuelve:
  graves     fórmulas que dan error y no lo daban en el original: ese archivo no se entrega.
  problemas  lo que Hugo debe corregir. Si insiste, el archivo sale con esto como aviso.
  avisos     lo que el equipo debe saber: lo que ya venía mal, lo que se perdió y lo que no se pudo comprobar.
Los textos los lee el equipo: van en español claro, sin raya ni punto y coma.
"""

import io
import re
import signal
import subprocess
import time
import zipfile
from bisect import bisect_left, bisect_right
from collections import Counter
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from decimal import Decimal, InvalidOperation
from functools import cache
from pathlib import Path

import numpy as np
from openpyxl.utils import FORMULAE, get_column_letter
from python_calamine import CalamineWorkbook

from escribir_excel import Areas, Crudo, Valores, escribir, quitar_decimal, valores_xml
from libro_excel import Edicion, Hoja, Libro, Mapa, Rango, celda, en_su_lugar, es_la_misma, es_suma, escrito, forma, hecho_de_cero, nombre_de, partes, plano, rangos, reemplaza, sin_item

# LibreOffice confía en los valores guardados del archivo si no se le pide recalcular siempre.
PERFIL_CALC = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>"""
LIMITE_RECALCULO = 25
# Toda la revisión. Con los 60 segundos del script cabe en lo que espera src/lib/codigo/ejecutor.ts.
LIMITE_REVISION = 40
MAX_LINEAS = 8
# Cambian cada vez que se abre el libro: su valor guardado nunca coincide.
AL_ABRIR = re.compile(r"\b(NOW|TODAY|RAND|RANDBETWEEN)\(", re.I)
# Arman la referencia con texto: al correr una fila, nada la mueve.
INDIRECTAS = re.compile(r"\b(INDIRECT|OFFSET)\(", re.I)

# Un número escrito como texto: «1.204», «87», «$ 3.500.000», «COP 1'200.000» o «1 200 000». Un código con cero adelante o un año no lo son.
CIFRA = re.compile(r"(?!\s*(?:19|20)\d\d\s*$)[\s$-]*(?:COP)?[\s$-]*(?:[1-9]\d{0,2}(?:['’ \u00a0\u202f]\d{3})+|0|[1-9]\d*)(?:[.,]\d+)*\s*(?:%|COP)?\s*", re.I)
# Las columnas que traen números que nadie suma.
CODIGOS = re.compile(r"(?:item|codigo|cod|dane|nit|bpin|telefono|celular|cedula|id)\b|(?:no|n|numero)$")
# En qué lugar va lo que suman las funciones que se saltan los textos. SUBTOTAL(3) y SUBTOTAL(103) los cuentan.
SUMAN = {**dict.fromkeys(("SUM", "AVERAGE", "MAX", "MIN", "PRODUCT", "SUMPRODUCT"), range(255)), "SUBTOTAL": range(1, 255), "SUMIF": (2,), "AVERAGEIF": (2,), **dict.fromkeys(("SUMIFS", "AVERAGEIFS", "MAXIFS", "MINIFS"), (0,))}
# Desde cinco cifras, como el DANE de un municipio: un ítem («1.0») o un año no llegan ahí, y a una cifra de dinero no le cambia el valor.
CON_DECIMAL = re.compile(r"\d{5,}\.0")
PORCENTAJE = re.compile(r"(?<![\d.,])(\d{1,3}(?:[.,]\d+)?)\s?%")
IVA = re.compile(r"(?:(?:tarifa|porcentaje|tasa) )?(?:del? )?iva")
# Con esto la fórmula pregunta antes si la celda es un número.
PREGUNTA = re.compile(r"\b(?:ISNUMBER|ISTEXT)\(", re.I)
CUENTA = re.compile(r"SUBTOTAL\(\s*(?:10)?[2378]\s*,", re.I)

# Hoja, fila y columna de una celda.
Lugar = tuple[str, int, int]
# Por cada fórmula con algo mal, la celda que lo causa y qué decir.
Hallazgos = dict[Lugar, dict[Lugar, str]]


class SinTiempo(BaseException):
    """No es una Exception: así ningún otro control la toma por un error suyo."""


def cortar(*_: object) -> None:
    raise SinTiempo


def numero(valor: object) -> str:
    """Una cifra como se escribe en Colombia."""
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return f"«{str(valor)[:60]}»" if valor != "" else "vacío"
    return (f"{valor:,.10g}" if abs(valor) < 1e10 else f"{valor:,.0f}").translate(str.maketrans(",.", ".,"))


class Lista:
    """Junta los hallazgos iguales: cuarenta fórmulas dañadas son una línea, con la primera y la última."""

    def __init__(self) -> None:
        self.grupos: dict[object, list[tuple[str, str]]] = {}

    def agregar(self, texto: str, grupo: object = None, lugar: str = "") -> None:
        iguales = self.grupos.setdefault(grupo or texto, [])
        if (texto, lugar) not in iguales[-1:]:
            iguales.append((texto, lugar))

    def lineas(self) -> list[str]:
        salen = [g[0][0] + (f" Pasa igual en {len(g) - 1} más, hasta {g[-1][1]}." if len(g) > 1 else "") for g in self.grupos.values()]
        return salen if len(salen) <= MAX_LINEAS else [*salen[:MAX_LINEAS], f"Y {len(salen) - MAX_LINEAS} más. La última: {salen[-1]}"]


def donde(h: Hoja, fila: int, columna: int) -> str:
    rotulo = h.rotulo(fila) or h.titulo(columna)
    return f"{h.nombre}!{celda(fila, columna)}" + (f" («{rotulo}»)" if rotulo else "")


# --- El valor de las fórmulas -------------------------------------------------


def legible(valor: Crudo) -> object:
    tipo, texto = valor
    if tipo == "b":
        return "VERDADERO" if texto == "1" else "FALSO"
    try:
        n = float(texto) if tipo == "n" else None
    except ValueError:
        return texto
    return texto if n is None else int(n) if n.is_integer() else n


def es_lo_mismo(guardado: Crudo, real: Crudo) -> bool:
    """Si lo guardado es lo recalculado, quizá con menos decimales: 800 por 800,5 o 0,13 por 0,125."""
    if guardado[1] == real[1]:
        return True
    try:
        g, r = Decimal(guardado[1]), float(real[1])
    except (InvalidOperation, ValueError):
        return False
    decimales = max(0, -int(g.normalize().as_tuple().exponent)) if g.is_finite() else 0
    # En las cifras grandes, multiplicar un valor ya redondeado deja unos pesos de diferencia.
    return real[0] == "n" and abs(float(g) - r) <= 0.5 * 10**-decimales + min(10.0, 1e-8 * abs(r))


def recalcular(rutas: list[Path], raiz: Path, destino: Path, entorno: dict[str, str], fin: float) -> None:
    """Deja en `destino` una copia recalculada de cada libro. Solo sirve para leer sus valores: nunca se entrega."""
    perfil = raiz / ".calc"
    (perfil / "user").mkdir(parents=True, exist_ok=True)
    (perfil / "user" / "registrymodifications.xcu").write_text(PERFIL_CALC, encoding="utf-8")
    queda = min(LIMITE_RECALCULO, fin - time.monotonic())
    if queda <= 0:
        raise SinTiempo
    subprocess.run(
        ["soffice", "--headless", "--norestore", f"-env:UserInstallation=file://{perfil}", "--convert-to", "xlsx", "--outdir", str(destino), *map(str, rutas)],
        cwd=raiz, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=entorno, timeout=queda, check=False,
    )


def revisar_valores(ruta: Path, libro: Libro, real: Valores, e: Edicion | None, original: Callable[[], tuple[Valores, Valores]], graves: Lista, problemas: Lista, avisos: Lista) -> Valores:
    """Compara el valor guardado de cada fórmula con el recalculado. Devuelve los que faltan o no cuadran, para escribirlos."""
    guardados, dudosas = valores_xml(ruta), libro.dudosas()
    cambios: Valores = {}
    for h in libro.hojas.values():
        for lugar, formula in h.formulas.items():
            da, guardado = real.get(h.nombre, {}).get(lugar, ("str", "")), guardados.get(h.nombre, {}).get(lugar, ("n", ""))
            h.reales[lugar] = legible(da)
            sitio, aqui = donde(h, *lugar), celda(*lugar)
            previo = error_previo(e, original, h.nombre, lugar, da[1]) if da[0] == "e" and (h.nombre, *lugar) not in dudosas else ""
            if previo == "no se sabe" or (h.nombre, *lugar) in dudosas:
                avisos.agregar(f"{sitio} es {formula}. No comprobé su valor ni lo escribí: depende de una función o de un formato que solo Excel calcula bien. Aparece al abrir el archivo en Excel.", ("dudosa", h.nombre), aqui)
                continue
            if lugar not in real.get(h.nombre, {}):
                # LibreOffice no leyó esa hoja, como cuando su ruta está escrita de otra forma.
                avisos.agregar(f"{sitio} es {formula} y no la pude recalcular, así que no comprobé su valor.", ("sin recalcular", h.nombre), aqui)
                continue
            if previo:
                avisos.agregar(f"Ya venía en el original: {sitio} es {formula} y da {da[1]}.", ("previo", h.nombre, da[1]), aqui)
            elif da[0] == "e":
                # En el archivo las funciones van en inglés, aunque Excel las muestre en español.
                ajenas = [f for f in re.findall(r"([\w.]+)\(", formula) if f.upper().replace("_XLFN.", "") not in FORMULAE] if da[1] == "#NAME?" else []
                pista = f" En el código las funciones van en inglés y con coma, como ROUNDUP y SUM, y {ajenas[0]} no lo está." if ajenas else ""
                graves.agregar(f"{sitio} es {formula} y da {da[1]}.{pista}", (h.nombre, da[1], *ajenas[:1]), aqui)
            elif guardado == da:
                continue
            # xlsxwriter escribe 0 cuando no le dan el valor: es como si faltara.
            elif guardado[1] not in ("", "0") and not es_lo_mismo(guardado, da) and not AL_ABRIR.search(formula):
                problemas.agregar(f"{sitio} es {formula} y da {numero(legible(da))}, pero el script le había guardado {numero(legible(guardado))}. Corrige la fórmula o la cuenta del script.", ("valor", h.nombre, lugar[1]), aqui)
            cambios.setdefault(h.nombre, {})[lugar] = da
    return cambios


# --- Las fórmulas frente al original ------------------------------------------


def cubre(r: Rango, hoja: str, fila: int | None, columna: int | None) -> bool:
    return r[0] == hoja and (r[1] is None or (fila is not None and r[1] <= fila <= r[3])) and (r[2] is None or (columna is not None and r[2] <= columna <= r[4]))


def primera_perdida(esperado: Rango, nuevos: list[Rango], libro: Libro) -> tuple[int | None, int | None] | None:
    """La primera celda con datos que la fórmula debía usar y ya no usa."""
    hoja, f1, c1, f2, c2 = esperado
    if any(cubre(r, hoja, f1, c1) and cubre(r, hoja, f2, c2) for r in nuevos):
        return None
    if f1 is None or c1 is None or (f1, c1) == (f2, c2):
        return f1, c1
    h = libro.hojas[hoja]
    # Primero las puntas: lo que se pierde de un rango casi siempre es su última fila, y recorrerlo entero en cada fórmula demora.
    return next(((f, c) for f in (f2, *range(f1, f2)) for c in range(c1, c2 + 1) if h.tiene(f, c) and not any(cubre(r, hoja, f, c) for r in nuevos)), None)


def enumerar(nombres: list[str]) -> str:
    return ", ".join(nombres[:3]) + (f" y {len(nombres) - 3} más, hasta {nombres[-1]}" if len(nombres) > 3 else "")


def sin_pareja(mapa: Mapa, son_filas: bool) -> tuple[list[str], list[str]]:
    """
    Las filas o columnas del original que no se reconocieron en la hoja nueva: las que se perdieron, y las que tienen
    fórmulas y cuyo rótulo sigue ahí, en otra que tampoco se reconoció. Decir que esas se perdieron sería falso.
    """
    h, n = mapa.antes, mapa.ahora
    viejas, quedo, nuevas, reconocidas = (h.por_fila, mapa.filas, n.por_fila, mapa.de_fila) if son_filas else (h.por_columna, mapa.columnas, n.por_columna, mapa.de_columna)
    # De cada fila, en qué columna dice qué: «La Mesa» en una observación no es la sede La Mesa.
    sueltas = Counter(x for i in nuevas if i not in reconocidas for x in ({(mapa.de_columna.get(c), t) for c, t in n.textos_de(i)} if son_filas else {(None, plano(n.titulo(i)))}))
    # El título que se cambió por otro no se perdió.
    cambiados = [i for i in h.titulos() if not quedo[i]][: sum(i not in reconocidas for i in n.titulos())] if son_filas else []
    perdidas, movidas = [], []
    for i in viejas:
        if quedo[i] or i in cambiados:
            continue
        nombre = h.rotulo(i) if son_filas else h.titulo(i)
        dice = sin_item(h.rotulo(i, None)) if son_filas else plano(nombre)
        clave = next((c for c, t in sorted(h.textos_de(i)) if t == dice and mapa.columnas[c]), None) if son_filas else None, dice
        que = f"«{nombre}»" if nombre else f"la {i if son_filas else get_column_letter(i)}"
        if dice and sueltas[clave] > 0:
            sueltas[clave] -= 1
            if any((i, x) in h.formulas if son_filas else (x, i) in h.formulas for x in viejas[i]):
                movidas.append(que)
        else:
            perdidas.append(que)
    return perdidas, movidas


def comparar_formulas(e: Edicion, problemas: Lista, avisos: Lista) -> set[Lugar]:
    """Cada fórmula del original sigue siendo fórmula y usa las mismas celdas, estén donde estén ahora. Devuelve las que señaló."""
    senaladas: set[Lugar] = set()
    for mapa in e.mapas.values():
        h, n = mapa.antes, mapa.ahora
        indirectas = 0
        for que in ("filas", "columnas"):
            perdidas, movidas = sin_pareja(mapa, que == "filas")
            # Cuando no queda ninguna columna en común, lo que importa ya lo dicen las filas.
            if perdidas and (que == "filas" or len(perdidas) < len(h.por_columna)):
                avisos.agregar(f"En la hoja «{n.nombre}» ya no están estas {que} del original, y no comparé sus fórmulas: {enumerar(perdidas)}.")
            if movidas:
                avisos.agregar(f"En la hoja «{n.nombre}» no supe a cuáles {que} del original corresponden estas, y no comparé sus fórmulas: {enumerar(movidas)}.")
        for lugar, vieja in h.formulas.items():
            quedo = mapa.celda(*lugar)
            if quedo is None or "#REF!" in vieja:
                continue
            sitio, aqui, nueva = donde(n, *quedo), celda(*quedo), n.formulas.get(quedo)
            if nueva is None:
                ahora = f"ahora es {numero(n.datos[quedo])} escrito a mano" if quedo in n.datos else "quedó vacía"
                problemas.agregar(f"{sitio} era la fórmula {vieja} y {ahora}. Deja la fórmula.", ("valor", n.nombre, quedo[1]), aqui)
                senaladas.add((n.nombre, *quedo))
                continue
            indirectas += nueva == vieja and bool(INDIRECTAS.search(vieja))
            grave, texto = comparar_una(e, vieja, h.nombre, nueva, n.nombre, [r for f, c in ((0, 1), (1, 0), (0, -1), (-1, 0)) for r in partes_nuevas(mapa, quedo[0] + f, quedo[1] + c)])
            if grave and not es_suma(vieja) and sigue(n, *quedo) and not sigue(h, *lugar):
                grave, texto = False, f"no seguía a las de su columna: era {vieja} y ahora es {nueva}."
            if texto:
                (problemas if grave else avisos).agregar(f"{sitio} {texto}", (grave, n.nombre, quedo[1]), aqui)
                senaladas.add((n.nombre, *quedo))
        if indirectas:
            avisos.agregar(f"En la hoja «{n.nombre}» no pude comprobar si siguen apuntando bien las fórmulas que arman su referencia con texto (INDIRECTO o DESREF). Son {indirectas}.")
        if h.sin_leer:
            avisos.agregar(f"La hoja «{h.nombre}» tiene una tabla de datos de Excel que no pude comprobar.")
    for nombre, vieja in e.antes.definidos.items():
        grave, texto = comparar_una(e, vieja, "", e.ahora.definidos.get(nombre, vieja), "", [])
        # Uno que se quitó solo importa si alguna fórmula lo usa, y esa da error.
        if grave and nombre in e.ahora.definidos:
            problemas.agregar(f"El nombre definido {nombre} {texto}")
    return senaladas


def sigue(h: Hoja, f: int, c: int) -> bool:
    """Si es la misma fórmula de la fila de al lado: ponerla igual a sus vecinas es corregirla."""
    return any(forma(h.formulas.get((x, c), "="), x, c) == forma(h.formulas[f, c], f, c) for x in (f - 1, f + 1))


def partes_nuevas(mapa: Mapa, fila: int, columna: int) -> list[Rango]:
    """Lo que suma una fórmula agregada al lado: un grupo que se partió en dos no perdió nada."""
    formula, origen = mapa.ahora.formulas.get((fila, columna), ""), mapa.origen(fila, columna)
    return rangos(formula, mapa.ahora.nombre) if formula and es_suma(formula) and origen not in mapa.antes.formulas else []


def comparar_una(e: Edicion, vieja: str, hoja_vieja: str, nueva: str, hoja_nueva: str, al_lado: list[Rango]) -> tuple[bool, str]:
    """Qué cambió entre dos fórmulas, si algo, y si es porque dejó de usar una celda. Lo demás puede ser lo pedido."""
    esperados = [x for x in map(e.esperado, e.antes.usa(vieja, hoja_vieja)) if x]
    nuevas = e.ahora.usa(nueva, hoja_nueva)
    orden, sobran = [], dict(enumerate(nuevas))
    for esperado in esperados:
        hoja, f1, c1, f2, c2 = esperado
        igual = next((i for i, r in sobran.items() if cubre(r, hoja, f1, c1) and cubre(r, hoja, f2, c2)), None)
        if igual is not None:
            orden.append(igual)
            del sobran[igual]
        elif (falta := primera_perdida(esperado, nuevas, e.ahora)) and primera_perdida(esperado, e.ahora.alcance([*nuevas, *al_lado]), e.ahora):
            h, (fila, columna) = e.ahora.hojas[hoja], falta
            que = h.rotulo(fila) if fila and len({x[2] for x in nuevas if x[0] == hoja} & {columna}) else h.titulo(columna) if columna else ""
            return True, f"es {nueva} y ya no usa {'' if hoja == hoja_nueva else hoja + '!'}{celda(fila, columna)}{f' («{que}»)' if que else ''}, que en el original sí. Era {vieja}. Vuelve a incluirla."
    solo_suman = es_suma(vieja) and es_suma(nueva)
    if any(ya_estaba(e, r) for r in sobran.values()) or not (solo_suman or (escrito(vieja) == escrito(nueva) and orden == sorted(orden))):
        return False, f"tenía la fórmula {vieja} y ahora tiene {nueva}."
    return False, ""


def ya_estaba(e: Edicion, r: Rango) -> bool:
    """Si el rango usa datos que el original ya traía. Sumar un capítulo nuevo al total es lo normal. Uno que ya estaba, no."""
    mapa = e.de_hoja.get(r[0])
    if mapa is None or r[1] is None or r[2] is None:
        return False
    return any((lugar := mapa.origen(*x)) is not None and mapa.antes.tiene(*lugar) for x in (r[1:3], r[3:5]))


def areas_por_extender(e: Edicion, avisos: Lista) -> Areas:
    """La lista desplegable, el filtro, los colores y las tablas que cubrían todo el bloque y no cubren las filas nuevas."""
    salen: Areas = {}
    for mapa in e.mapas.values():
        h, n = mapa.antes, mapa.ahora
        for que, area in h.areas:
            esperado = mapa.rango(area)
            if esperado is None or area[1] == area[3]:
                continue
            _, f1, c1, f2, c2 = esperado
            con_encabezado = que.startswith(("el filtro", "la tabla "))

            def nueva(fila: int, vecina: int) -> bool:
                return fila >= 1 and mapa.es_nueva(fila, range(c1, c2 + 1)) and n.se_parece(fila, vecina) and not n.es_total(fila)

            if que in h.con_totales and (mapa.filas[area[3]] != f2 or nueva(f2 + 1, f2)):
                avisos.agregar(f"En la hoja «{n.nombre}», {que} tiene su propia fila de totales y ya no es la última. No cambié la tabla: revisa en Excel que llegue hasta sus datos.")
                continue
            while not con_encabezado and nueva(f1 - 1, f1):
                f1 -= 1
            while nueva(f2 + 1, f2):
                f2 += 1
            iguales = [r for q, r in n.areas if q == que]
            fuera = next((f for f in range(f1, f2 + 1) for c in range(c1, c2 + 1) if n.tiene(f, c) and not any(cubre(r, n.nombre, f, c) for r in iguales)), None)
            if fuera is None:
                continue
            vieja = next((r for r in iguales if r[1:] == area[1:]), None) or next((r for r in iguales if r[1] <= f2 and f1 <= r[3] and r[2] <= c2 and c1 <= r[4]), None)
            if vieja is None or (que.startswith("la tabla ") and (vieja[2], vieja[4]) != (c1, c2)):
                avisos.agregar(f"En la hoja «{n.nombre}», {que} de {nombre_de(area)} en el original no cubre la fila {fuera}{f' («{n.rotulo(fuera)}»)' if n.rotulo(fuera) else ''}.")
            else:
                # Lo que ya cubría se queda: solo el encabezado de un filtro o de una tabla tiene que correrse.
                hasta = (f1, c1, f2, c2) if con_encabezado else (min(f1, vieja[1]), min(c1, vieja[2]), max(f2, vieja[3]), max(c2, vieja[4]))
                salen.setdefault(n.nombre, []).append((que, vieja, (n.nombre, *hasta)))
    return salen


# --- Lo que se mira en cualquier libro ----------------------------------------


def rangos_cortos(libro: Libro) -> Hallazgos:
    """
    Los rangos que terminan justo antes, o empiezan justo después, de una fila igual a las que suman. No lo son
    un rango por grupo, si otro sigue donde termina, ni un acumulado, que crece una fila en cada celda.
    """
    usos: list[tuple[Lugar, str, Rango]] = []
    por_celda: dict[Lugar, list[Rango]] = {}
    definidos = {(nombre, 0, k): formula for k, (nombre, formula) in enumerate(libro.definidos.items())}
    for quien, formula in {**libro.formulas, **definidos}.items():
        if ":" in formula:
            # Un grupo puede ser de una sola fila: B6:B6.
            por_celda[quien] = [r for r in rangos(formula, quien[0]) if r[0] in libro.hojas and r[1] is not None and r[2] is not None and (r[3] > r[1] or f"{celda(*r[1:3])}:" in formula.replace("$", ""))]
            usos += [(quien, formula, r) for r in por_celda[quien]]
    empiezan = {(r[0], r[2], r[1]) for _, _, r in usos}
    terminan = {(r[0], r[2], r[3]) for _, _, r in usos}

    @cache
    def es_dato(r: Rango, fila: int, borde: int) -> bool:
        """Si esa fila es una más del detalle que cubre el rango, y no un total, un encabezado o una nota."""
        h = libro.hojas[r[0]]
        columnas = range(r[2], r[4] + 1)
        if fila < 1 or not all(h.tiene(borde, c) and h.tipo(fila, c) == h.tipo(borde, c) for c in columnas) or h.es_total(fila) or not h.se_parece(fila, borde):
            return False
        for c in columnas:
            formula = h.formulas.get((fila, c))
            # Una cuenta hecha con el mismo rango es su resumen.
            if formula and any(x[0] == r[0] and x[1] is not None and x[1] <= r[3] and x[3] >= r[1] and (x[2] is None or x[2] <= c <= x[4]) for x in rangos(formula, h.nombre)):
                return False
        if fila < borde:
            # Hacia arriba puede estar el encabezado: los años también son números.
            valores = [h.valor(fila, c) for c in columnas]
            return not h.es_total(borde) and all(h.tipo(fila, c) == "numero" and ((fila, c) in h.negritas) == ((borde, c) in h.negritas) for c in columnas) and not any(isinstance(v, (int, float)) and 1990 <= v <= 2100 for v in valores)
        return True

    salen: Hallazgos = {}
    for quien, formula, r in usos:
        hoja, f, c = quien
        # «Primeros 3 tramos» suma tres a propósito.
        if r[3] == r[1] or (f and str(r[3] - r[1] + 1) in re.findall(r"\d+", libro.hojas[hoja].rotulo(f))):
            continue
        for fila, borde, paso, sigue in ((r[3] + 1, r[3], 1, empiezan), (r[1] - 1, r[1], -1, terminan)):
            if (hoja == r[0] and f == fila) or (r[0], r[2], fila) in sigue:
                continue
            vecinas = [*por_celda.get((hoja, f + paso, c), []), *por_celda.get((hoja, f, c + paso), [])] if f else []
            if any(x[0] == r[0] and x[2] == r[2] and x[3 if paso > 0 else 1] == fila for x in vecinas):
                continue
            if es_dato(r, fila, borde):
                h = libro.hojas[r[0]]
                sitio = donde(libro.hojas[hoja], f, c) if f else f"El nombre definido {hoja}"
                que = f"la fila {fila}{'' if r[0] == hoja else f' de «{r[0]}»'}{f' («{h.rotulo(fila)}»)' if h.rotulo(fila) else ''}"
                salen.setdefault(quien, {})[r[0], fila, r[2]] = f"{sitio} es {formula} y deja por fuera {que}, que también tiene datos. Extiende el rango."
    return salen


def sumas_dobles(libro: Libro) -> Hallazgos:
    """Los rangos que suman unas filas y también su subtotal. Dividir entre dos es la forma vieja de corregirlo."""
    subtotales: dict[tuple[str, int], list[tuple[int, int, int]]] = {}
    for h in libro.hojas.values():
        for (f, c), formula in sorted(h.formulas.items()):
            usa = rangos(formula, h.nombre) if es_suma(formula) else []
            if usa and all(r[0] == h.nombre and r[1] and r[2] == r[4] == c for r in usa) and sum(r[3] - r[1] + 1 for r in usa) > 1:
                subtotales.setdefault((h.nombre, c), []).append((f, min(r[1] for r in usa), max(r[3] for r in usa)))
    salen: Hallazgos = {}
    for h in libro.hojas.values() if subtotales else ():
        for lugar, formula in h.formulas.items():
            suman = [] if re.search(r"/\s*2\b", formula) else [r for dentro in re.findall(r"(?<![A-Z.])SUM\(([^()]*)\)", formula.upper()) for r in rangos(f"={dentro}", h.nombre.upper())]
            for r in suman:
                hoja = next((n for n in libro.hojas if n.upper() == r[0]), "")
                for c in range(r[2] or 1, (r[4] or 0) + 1) if r[1] else ():
                    filas = subtotales.get((hoja, c), [])
                    sub = next((s for s in filas[bisect_left(filas, (r[1],)):] if s[0] <= r[3] and r[1] <= s[1] and s[2] <= r[3] and (hoja, s[0], c) != (h.nombre, *lugar)), None)
                    if sub:
                        n = libro.hojas[hoja]
                        salen.setdefault((h.nombre, *lugar), {})[hoja, sub[0], c] = f"{donde(h, *lugar)} es {formula} y suma dos veces las filas {sub[1]} a {sub[2]}: incluye también su subtotal, {celda(sub[0], c)}{f' («{n.rotulo(sub[0])}»)' if n.rotulo(sub[0]) else ''}. Déjalo por fuera."
    return salen


def sumados(formula: str, hoja: str) -> Iterator[tuple[Rango, bool]]:
    """Los rangos que una fórmula suma o promedia, y si antes opera con ellos. No lo son un criterio ni lo que solo se compara: (A2:A9="Tunja")."""
    pila: list[list] = []
    pedazos = [] if CUENTA.search(formula) else partes(formula)
    for i, (tipo, v) in enumerate(pedazos):
        if tipo == "ref":
            funcion, puesto = next(((f, k) for f, k in reversed(pila) if f), ("", 0))
            al_lado = {str(x) for _, x in (*pedazos[i - 1 : i], *pedazos[i + 1 : i + 2])}
            if puesto in SUMAN.get(funcion, ()) and not al_lado & {"=", "<>", "<", ">", "<=", ">="}:
                yield (v[0][0] or hoja, *v[0][1:]), not pila[-1][0] or bool(al_lado & set("*/+-"))
        elif v.endswith("("):
            pila.append([v[:-1], 0])
        elif v == ")":
            pila.pop()
        elif v == "," and pila:
            pila[-1][1] += 1


def textos_sumados(libro: Libro) -> Hallazgos:
    """Los números escritos como texto dentro de lo que suma una fórmula: Excel los salta sin decir nada. De cada uno, la primera que lo salta."""
    textos: dict[tuple[str, int], list[int]] = {}
    for h in libro.hojas.values():
        for (f, c), v in sorted(h.datos.items()):
            if isinstance(v, str) and CIFRA.fullmatch(v) and not CODIGOS.match(plano(h.titulo(c))):
                textos.setdefault((h.nombre, c), []).append(f)
    salen: Hallazgos = {}
    for quien, formula in libro.formulas.items() if textos else ():
        for r, opera in sumados(formula, quien[0]):
            for c in range(r[2] or 1, min(r[4] or libro.ancho, libro.ancho) + 1):
                filas = textos.get((r[0], c), [])
                i, j = bisect_left(filas, r[1] or 1), bisect_right(filas, r[3] or libro.hojas[r[0]].alto) if filas else 0
                for f in filas[i:j]:
                    h = libro.hojas[r[0]]
                    lugar = f"{'' if r[0] == quien[0] else r[0] + '!'}{celda(f, c)}{f' («{h.rotulo(f)}»)' if h.rotulo(f) else ''}"
                    salen.setdefault(quien, {})[r[0], f, c] = f"{donde(libro.hojas[quien[0]], *quien[1:])} es {formula} y {'usa' if opera else 'no cuenta'} {lugar}, que es el texto «{h.datos[f, c]}» y no un número{': cada computador lo lee a su manera' if opera else ''}. Escríbelo como número."
                del filas[i:j]
    return salen


def en_numero(lugar: str, texto: str) -> str:
    """La fórmula que lee como número ese texto en cualquier idioma. Un solo punto antes de tres cifras es de miles, como en Colombia."""
    cifra = lugar
    for sobra in dict.fromkeys(re.findall(r"COP|[$'’\s]", texto, re.I)):
        cifra = f'SUBSTITUTE({cifra},"{sobra}","")'
    separan = re.findall("[.,]", texto)
    if separan and (len(set(separan)) == 2 or (len(separan) == 1 and not re.search(r"(?<!\d)[1-9]\d{0,2}\.\d{3}(?!\d)", texto))):
        cifra = f'_xlfn.NUMBERVALUE({cifra},"{separan[-1]}","{"." if separan[-1] == "," else ","}")'
    else:
        cifra = f'VALUE(SUBSTITUTE({cifra},"{separan[0] if separan else "."}",""))'
    return f"IF(ISNUMBER({lugar}),{lugar},{cifra})"


def textos_operados(libro: Libro) -> Hallazgos:
    """
    Las cuentas entre celdas que usan un número escrito como texto, como =H11/I11 con «1.027». Según el idioma del
    computador da 1027 o 1,027. «14» se lee igual en todos, pero al comparar cualquier texto es mayor que un número.
    """
    textos = {(h.nombre, *lugar) for h in libro.hojas.values() for lugar, v in h.datos.items() if isinstance(v, str) and CIFRA.fullmatch(v)}
    salen: Hallazgos = {}
    for quien, formula in libro.formulas.items() if textos else ():
        pedazos = [] if PREGUNTA.search(formula) else partes(formula)
        for i, (tipo, v) in enumerate(pedazos):
            lugar = (v[0][0] or quien[0], *v[0][1:3]) if tipo == "ref" and v[0][1:3] == v[0][3:5] else None
            if lugar not in textos:
                continue
            h, al_lado = libro.hojas[lugar[0]], {str(x) for _, x in (*pedazos[max(0, i - 1) : i], *pedazos[i + 1 : i + 2])}
            texto, aqui = h.datos[lugar[1:]], celda(*lugar[1:])
            compara = bool(al_lado & {"<", ">", "<=", ">="})
            if compara or (al_lado & set("+-*/^") and re.search(r"[^\d\s%-]|\d\s+\d", texto)):
                sirve = re.sub(rf"((?:'[^']+'|[\w.]+)!)?(?<![\w:$])\$?{get_column_letter(lugar[2])}\$?{lugar[1]}(?![\d:])", lambda m: en_numero(m[0], texto), formula)
                salen.setdefault(quien, {})[lugar] = f"{donde(libro.hojas[quien[0]], *quien[1:])} es {formula} y usa {'' if lugar[0] == quien[0] else lugar[0] + '!'}{aqui}, que es el texto «{texto}» y no un número: {'para Excel un texto siempre es mayor que un número' if compara else 'el resultado cambia con el idioma del computador'}. Usa {sirve} y la misma forma en toda la columna."
    return salen


def filas_sin_nombre(libro: Libro, del_script: set[str]) -> Hallazgos:
    """En una hoja que hizo el script, la fila que resume a las de arriba y no dice qué es. A veces el nombre quedó en la de encima."""
    salen: Hallazgos = {}
    for h in (libro.hojas[n] for n in del_script):
        for f, columnas in h.por_fila.items():
            nombres = [c for c in h.por_fila.get(f - 1, []) if isinstance(h.datos.get((f - 1, c)), str) and isinstance(h.datos.get((f - 2, c)), str)]
            cuentas = [c for c in columnas if (f, c) in h.formulas and h.tiene(f - 1, c) and any(r[0] == h.nombre and (r[1] or f) < f for r in rangos(h.formulas[f, c], h.nombre))]
            if not nombres or not cuentas or h.tiene(f, nombres[0]) or any(isinstance(h.valor(f, c), str) for c in columnas) or any(forma(h.formulas[f, c], f, c) == forma(h.formulas.get((f - 1, c), "="), f - 1, c) for c in cuentas):
                continue
            c = cuentas[0]
            arriba = re.match(r"(?:gran |valor )?total\b", plano(h.rotulo(f - 1))) and es_suma(h.formulas[f, c]) and any(cubre(r, h.nombre, f - 1, c) for r in rangos(h.formulas[f, c], h.nombre))
            dice = f"suma la {f - 1}, que se llama «{h.rotulo(f - 1)}». ¿El nombre quedó una fila arriba?" if arriba else f"resume otras con {h.formulas[f, c]} en {celda(f, c)}. Ponle nombre en {celda(f, nombres[0])}."
            salen[h.nombre, f, c] = {(h.nombre, f, c): f"En la hoja «{h.nombre}», la fila {f} no tiene nombre y {dice}"}
    return salen


def tarifas_de_iva(libro: Libro) -> Hallazgos:
    """La tarifa del IVA que se dividió o se multiplicó por cien de más: 0,0019 se ve 0 %, y 19 con formato de porcentaje, 1900 %."""
    salen: Hallazgos = {}
    for h in libro.hojas.values():
        for c, filas in h.por_columna.items():
            encabezado = next((f for f in filas if len(h.por_fila[f]) > 1 and isinstance(h.datos.get((f, c)), str) and IVA.fullmatch(plano(h.datos[f, c]))), None)
            for f in filas if encabezado else ():
                v = h.datos.get((f, c))
                if f < encabezado or not isinstance(v, (int, float)):
                    continue
                tarifa = next((t for t in (5, 8, 16, 19) if round(v * 10_000, 6) == t or (v == t and (f, c) in h.porcentajes)), None)
                if tarifa:
                    salen[h.nombre, f, c] = {(h.nombre, f, c): f"{donde(h, f, c)} es {numero(v)} en la columna «{h.datos[encabezado, c]}»: eso es {numero(round(v * 100, 4))} %, y la tarifa es {tarifa} %. Va {numero(tarifa / 100)} con formato de porcentaje."}
    return salen


def raras(libro: Libro, del_script: set[str]) -> Hallazgos:
    """
    En medio de una columna de fórmulas iguales, la que es distinta o es un número escrito. En una hoja que hizo el
    script, otra cuenta, una cita a otra hoja o un cero son a propósito: la última cuota o un mes sin pagos. Ahí solo
    cuenta la misma operación con otra fila, o una cifra.
    """

    def sin_filas(de: tuple[object, ...]) -> list[object]:
        return [x[2::2] if isinstance(x, tuple) and x[0] is None else x for x in de]

    salen: Hallazgos = {}
    for h in libro.hojas.values():
        for c, filas in h.por_columna.items():
            formas = {f: forma(h.formulas[f, c], f, c) for f in filas if (f, c) in h.formulas}
            for f in filas if len(formas) > 2 else ():
                vecina = formas.get(f - 1)
                if vecina is None or vecina != formas.get(f + 1) or vecina not in (formas.get(f - 2), formas.get(f + 2)) or vecina == formas.get(f):
                    continue
                if h.nombre in del_script and (sin_filas(formas[f]) != sin_filas(vecina) if f in formas else not h.datos[f, c]):
                    continue
                if h.tipo(f, c) == "numero" and not h.es_total(f) and h.se_parece(f, f - 1):
                    es = h.formulas.get((f, c)) or f"{numero(h.datos[f, c])} escrito a mano"
                    salen[h.nombre, f, c] = {(h.nombre, f, c): f"{donde(h, f, c)} es {es} y no sigue a sus vecinas, como {h.formulas[f - 1, c]}. Revisa si es a propósito."}
    return salen


OPERACIONES = (("/", np.divide), ("*", np.multiply), ("+", np.add), ("-", np.subtract))


def decimales(v: float) -> int:
    return max(0, -int(Decimal(repr(float(v))).normalize().as_tuple().exponent))


def a_mano(libro: Libro, e: Edicion | None) -> Hallazgos:
    """
    Una columna nueva de números escritos que en todas sus filas dan lo mismo que una operación entre otras dos, con
    redondeo: si alguien corrige un dato, no cambian. Pide cinco cifras distintas, sin contar los ceros ni los unos,
    que cuadran con cualquier cosa.
    """
    salen: Hallazgos = {}
    for h in libro.hojas.values():
        mapa = e.de_hoja.get(h.nombre) if e else None
        filas = [f for f in h.por_fila if not h.es_total(f)]
        nuevas = [c for c, suyas in h.por_columna.items() if (mapa is None or c not in mapa.de_columna) and len(suyas) >= 5 and not any((f, c) in h.formulas for f in suyas)]
        if not nuevas:
            continue
        columnas = sorted(h.por_columna)
        tabla = np.array([[v if isinstance(v := h.valor(f, c), (int, float)) and not isinstance(v, bool) else np.nan for c in columnas] for f in filas], dtype=float)
        for c in nuevas:
            k = columnas.index(c)
            suyas = np.flatnonzero(~np.isnan(tabla[:, k]))
            valores = tabla[suyas, k]
            if len(set(valores)) < 5:
                continue
            margen = 0.5000001 * 10.0 ** -max(map(decimales, valores)) + 1e-9 * np.abs(valores)
            # El total que se calcula con esta columna cuadra siempre con ella. En una hoja que hizo el script, el resultado va a la derecha de sus datos.
            salen_de_ella = {lugar[1] for lugar, formula in h.formulas.items() if any(cubre(x, h.nombre, lugar[0], c) for x in rangos(formula, h.nombre))}
            otras = [i for i, otra in enumerate(columnas) if i != k and otra not in salen_de_ella and (mapa or i < k)]
            datos = tabla[np.ix_(suyas, otras)]
            if (datos == valores[:, None]).all(axis=0).any():
                # Es copia de otra columna, y no una cuenta.
                continue
            with np.errstate(all="ignore"):
                # Unas pocas filas descartan casi todas las parejas.
                posibles = [(i, j, signo, opera) for signo, opera in OPERACIONES for i, j in np.argwhere(~(np.abs(opera(datos[:8, :, None], datos[:8, None, :]) - valores[:8, None, None]) > margen[:8, None, None]).any(axis=0)) if i != j]
                for i, j, signo, opera in posibles:
                    a, b = datos[:, i], datos[:, j]
                    hay = ~np.isnan(a) & ~np.isnan(b)
                    sirven = hay & (a != 0) & (b != 0) & ((signo in "+-") | ((b != 1) & ((signo == "/") | (a != 1))))
                    if (np.abs(opera(a, b) - valores)[hay] <= margen[hay]).all() and 2 * hay.sum() > len(suyas) and len(set(valores[sirven])) >= 5:
                        f = filas[suyas[np.flatnonzero(sirven)[0]]]
                        cuenta = f"{celda(f, columnas[otras[i]])}{signo}{celda(f, columnas[otras[j]])}"
                        titulo = f" de «{h.titulo(c)}»" if h.titulo(c) else ""
                        salen[h.nombre, f, c] = {(h.nombre, f, c): f"{donde(h, f, c)} es {numero(h.datos[f, c])} escrito a mano, como las demás{titulo}. En cada fila da lo mismo que {cuenta}, y no cambia si alguien corrige esos datos. Pon la fórmula en toda la columna."}
                        break
    return salen


def rotulos_viejos(e: Edicion, problemas: Lista) -> None:
    """
    La fila que dice «Administración (22%)» junto a una cuenta que ya usa 18 %. Solo si en el original coincidían: una
    especificación o «Acta 1 (25 %)» traen un porcentaje que no es el de la cuenta.
    """

    def usa(libro: Libro, h: Hoja, formula: str) -> set[float]:
        otros = [str(x) for x in escrito(formula)]
        salen = {float(x) * (1 if sigue == "%" else 100) for x, sigue in zip(otros, [*otros[1:], ""]) if re.fullmatch(r"\d*\.?\d+", x)}
        for hoja, f1, c1, f2, c2 in rangos(formula, h.nombre):
            v = libro.hojas[hoja].datos.get((f1, c1)) if hoja in libro.hojas and (f1, c1) == (f2, c2) else None
            if type(v) in (int, float):
                salen.add(v * 100)
        return {round(x, 4) for x in salen}

    for mapa in e.mapas.values():
        h, n = mapa.antes, mapa.ahora
        for (f, c), formula in n.formulas.items():
            vieja = h.formulas.get(mapa.origen(f, c) or (0, 0))
            antes, ahora = (usa(e.antes, h, vieja), usa(e.ahora, n, formula)) if vieja else (set(), set())
            for x in n.por_fila[f] if antes - ahora else ():
                dice, decia = ({float(p.replace(",", ".")) for p in PORCENTAJE.findall(v)} if isinstance(v, str) else set() for v in (n.datos.get((f, x)), h.datos.get(mapa.origen(f, x) or (0, 0))))
                for p in dice & decia & (antes - ahora):
                    nuevos = " o ".join(numero(v) for v in sorted(ahora - antes))
                    problemas.agregar(f"{n.nombre}!{celda(f, x)} dice «{n.datos[f, x]}», pero la cuenta de {celda(f, c)} ya no usa {numero(p)} %{f', sino {nuevos} %' if nuevos else ''}. Cambia el texto.", ("rótulo", n.nombre, f, x), celda(f, x))


def repartir(que: str, ahora: Hallazgos, antes: Hallazgos, e: Edicion | None, problemas: Lista, avisos: Lista) -> None:
    """Lo nuevo es un problema. Lo que ya venía, en la misma celda y por la misma causa, solo se avisa."""

    def origen(x: Lugar) -> Lugar:
        mapa = e.de_hoja.get(x[0]) if e and x[1] else None
        lugar = mapa and mapa.origen(*x[1:])
        return (mapa.antes.nombre, *lugar) if mapa and lugar else (x[0], 0, 0)

    viejos = {((q[0], 0, 0) if not q[1] else q, causa) for q, causas in antes.items() for causa in causas}
    for quien, causas in ahora.items():
        for causa, texto in causas.items():
            previo = (origen(quien), origen(causa)) in viejos
            (avisos if previo else problemas).agregar(f"{'Ya venía en el original: ' if previo else ''}{texto}", (que, previo, quien[0], causa[2] if que == "texto" else quien[2] if que in ("rara", "cuenta", "iva") else causa[:2]), celda(*causa[1:]) if que == "texto" else celda(*quien[1:]) if quien[1] else quien[0])


def codigos_repetidos(libro: Libro) -> dict[str, str]:
    """Un código DANE repetido en sedes distintas es el de la institución: no puede ir como el de la sede."""
    salen: dict[str, str] = {}
    ajenos = {"institucion", "ie", "establecimiento", "municipio", "mpio", "departamento", "depto", "dpto", "divipola"}
    for h in libro.hojas.values():
        for fila in sorted(h.por_fila):
            titulos = {c: plano(h.datos.get((fila, c))) for c in h.por_fila[fila]}
            sede = next((c for c, t in titulos.items() if t in ("sede", "sede educativa", "nombre sede", "nombre de la sede")), None)
            codigos = [c for c, t in titulos.items() if "dane" in t.split() and not ajenos & set(t.split())]
            for columna in codigos if sede else ():
                sedes: dict[str, set[str]] = {}
                for f in h.por_columna[columna]:
                    if f > fila and h.valor(f, columna) and h.valor(f, sede):
                        sedes.setdefault(str(h.valor(f, columna)), set()).add(plano(h.valor(f, sede)))
                if repetido := next((k for k, v in sedes.items() if len(v) > 1), None):
                    salen[repetido] = f"En la hoja «{h.nombre}», la columna {h.datos[fila, columna]} repite {repetido} en {len(sedes[repetido])} sedes distintas: es el código de la institución y no el de la sede. Busca la columna de la sede."
            if sede and codigos:
                break
    return salen


# Lo que openpyxl no sabe guardar y se pierde sin avisar: cómo se llama y cómo se cuenta.
PIEZAS = (
    ("cuadro de texto o forma", "cuadros de texto o formas", rb"<(?:\w+:)?sp[ >]"),
    ("imagen", "imágenes", rb"<(?:\w+:)?pic[ >]"),
    ("gráfica", "gráficas", rb"<(?:\w+:)?graphicFrame[ >]"),
    ("minigráfico", "minigráficos", rb"<x14:sparkline>"),
    ("lista desplegable que lee otra hoja", "listas desplegables que leen otra hoja", rb"<x14:dataValidation[ >]"),
    ("regla de formato condicional", "reglas de formato condicional", rb"<x14:cfRule [^>]*type=\"(?!dataBar)"),
)


def piezas(contenido: bytes) -> list[int]:
    with zipfile.ZipFile(io.BytesIO(contenido)) as z:
        partes = [z.read(p) for p in z.namelist() if re.fullmatch(r"xl/(drawings/drawing|worksheets/sheet)\d+\.xml", p)]
        return [*(sum(len(re.findall(patron, p)) for p in partes) for _, _, patron in PIEZAS), int("xl/vbaProject.bin" in z.namelist())]


def comparar_piezas(antes: bytes, ahora: bytes, avisos: Lista) -> None:
    a, b = piezas(antes), piezas(ahora)
    faltan = [f"{x - y} {uno if x - y == 1 else varios}" for (uno, varios, _), x, y in zip(PIEZAS, a, b) if x > y]
    if faltan:
        avisos.agregar(f"Al cambiar el libro se perdió esto del original: {', '.join(faltan)}.")
    if a[-1] > b[-1]:
        avisos.agregar("El original tiene macros y este archivo no las lleva.")


# --- Todo junto ----------------------------------------------------------------


def original_de(nuevo: Libro, ruta: Path, entradas: dict[str, bytes], avisos: Lista) -> tuple[str | None, bool, bool]:
    """
    El libro de entrada del que salió el nuevo, si se hizo de cero y si se comparan celda por celda. Comparten una hoja y,
    entre varios, es el que más datos tiene en común. Uno hecho de cero con datos de otro no es una edición, salvo que lo
    copie: la mitad de sus hojas siguen ahí, con el mismo nombre o con los datos en las mismas celdas. Si solo viene a
    ocupar el puesto de una hoja, se dice lo que perdió y no se compara.
    """

    def escritos(hojas: dict[str, Hoja]) -> set[str | float]:
        return {plano(v) if isinstance(v, str) else float(v) if isinstance(v, (int, float)) else str(v) for h in hojas.values() for v in h.datos.values()}

    mejor, puntos, de_cero, se_compara = None, 0, True, False
    datos = escritos(nuevo.hojas)
    for nombre, contenido in entradas.items():
        try:
            w = CalamineWorkbook.from_filelike(io.BytesIO(contenido))
            hojas = {n: Hoja.de_filas(n, w.get_sheet_by_name(n).to_python(skip_empty_area=False)) for n in w.sheet_names}
        except Exception:
            avisos.agregar(f"No pude abrir «{nombre}» para saber si este archivo salió de él.")
            continue
        aparte = hecho_de_cero(contenido, ruta.read_bytes())
        iguales = [(a, b) for a in hojas.values() for b in nuevo.hojas.values() if es_la_misma(a, b) and (not aparte or reemplaza(a, b))]
        if not iguales:
            if not any(t for h in hojas.values() for t in h.textos):
                avisos.agregar(f"«{nombre}» no tiene texto y no pude saber si este archivo salió de él, así que no los comparé.")
            continue
        copia = not aparte or 2 * len({a.nombre for a, b in iguales if plano(a.nombre) == plano(b.nombre) or en_su_lugar(a, b)}) >= len(hojas)
        comunes = len(datos & escritos(hojas))
        if comunes > puntos:
            mejor, puntos, de_cero, se_compara = nombre, comunes, aparte, copia
    return mejor, de_cero, se_compara


def lo_que_perdio(e: Edicion, se_compara: bool, avisos: Lista) -> None:
    """Lo que no trae un libro hecho de nuevo que copia una hoja del original y le pierde fórmulas: esas, si no se van a comparar una por una, y las demás hojas."""
    hojas = [f"«{n}»" for n, h in e.antes.hojas.items() if n not in e.mapas and h.por_fila]
    sin_formulas = [f"«{m.ahora.nombre}» (quedan {len(m.ahora.formulas)} de {len(m.antes.formulas)})" for m in e.mapas.values() if not se_compara and 2 * len(m.ahora.formulas) < len(m.antes.formulas)]
    perdio = [f"{texto} {enumerar(x)}" for texto, x in (("las hojas" if len(hojas) > 1 else "la hoja", hojas), ("las fórmulas de", sin_formulas)) if x]
    if perdio:
        avisos.agregar(f"Este archivo se hizo de nuevo y no trae {' ni '.join(perdio)}. Si debía reemplazar al original, le faltan.")


def error_previo(e: Edicion | None, original: Callable[[], tuple[Valores, Valores]], hoja: str, lugar: tuple[int, int], error: str) -> str:
    """Si esa celda ya daba ese mismo error en el original. Otro tipo de error es nuevo, aunque la fórmula sea la misma."""
    mapa = e.de_hoja.get(hoja) if e else None
    origen = mapa.origen(*lugar) if mapa else None
    if not origen:
        return ""
    try:
        guardado, da = (v.get(mapa.antes.nombre, {}).get(origen, ("n", "")) for v in original())
    except Exception:
        # Sin el original no se sabe, y un error nuevo no puede salir: cuenta como nuevo.
        return ""
    if ("e", error) not in (guardado, da):
        return ""
    # Si Excel sí la calculaba, es LibreOffice la que no conoce la función.
    return "ya estaba" if guardado[0] == "e" or guardado[1] in ("", "0") else "no se sabe"


def mal_mostrados(libro: Libro, e: Edicion | None) -> dict[str, dict[tuple[int, int], tuple[int, str]]]:
    """
    En las columnas que hizo el script, los números escritos que se ven como otro: un factor de 1,63 con formato de
    enteros se ve 2, y quien multiplica no llega al resultado. La columna queda con los decimales que tiene.
    """
    salen: dict[str, dict[tuple[int, int], tuple[int, str]]] = {}
    for h in libro.hojas.values():
        mapa = e.de_hoja.get(h.nombre) if e else None
        for c in {c for (_, c), (_, cambia, _) in h.tapados.items() if cambia and (mapa is None or mapa.de_columna.get(c) not in mapa.antes.por_columna)}:
            suyos = {lugar: x for lugar, x in h.tapados.items() if lugar[1] == c}
            cuantos = max(n for n, _, _ in suyos.values())
            salen.setdefault(h.nombre, {}).update({lugar: (cuantos, formato) for lugar, (_, _, formato) in suyos.items()})
    return salen


def codigos_con_decimal(libro: Libro, archivos: dict[str, bytes]) -> tuple[set[str], dict[str, str]]:
    """
    Los códigos que pandas leyó como decimales, por una celda vacía en la columna, y quedaron como «215000592694.0».
    Los que ya venían así no cuentan. Aparte, los que además perdieron el cero del comienzo, y cómo están en el original.
    """
    codigos = {v for h in libro.hojas.values() for v in h.datos.values() if isinstance(v, str) and CON_DECIMAL.fullmatch(v)}
    escritos: set[str] = set()
    for nombre, contenido in archivos.items() if codigos else ():
        try:
            if re.search(r"\.(csv|tsv|txt)$", nombre, re.I):
                escritos |= set(re.findall(r"(?<![\d.])\d{5,}(?:\.0)?(?![\d.])", contenido.decode("latin-1")))
            elif re.search(r"\.xls[xmb]?$", nombre, re.I):
                w = CalamineWorkbook.from_filelike(io.BytesIO(contenido))
                escritos |= {v.strip() for n in w.sheet_names for fila in w.get_sheet_by_name(n).to_python() for v in fila if isinstance(v, str)}
        except Exception:
            # original_de avisa del que no se pudo abrir.
            continue
    codigos -= escritos
    return codigos, {v[:-2]: f"0{v[:-2]}" for v in codigos if f"0{v[:-2]}" in escritos and v[:-2] not in escritos}


def revisar_uno(ruta: Path, libro: Libro, recalculado: Path | None, archivos: dict[str, bytes], raiz: Path, entorno: dict[str, str], fin: float, listas: tuple[Lista, Lista, Lista]) -> str | None:
    """Llena las listas y devuelve el original del que salió. `recalculado` es None si LibreOffice no alcanzó a correr."""
    graves, problemas, avisos = listas
    nombre, de_cero, se_compara = original_de(libro, ruta, archivos, avisos)
    # Si no se sabe de dónde salió, no se toma por nuevo.
    es_nuevo = de_cero and not avisos.grupos
    e = None
    if nombre:
        try:
            e = Edicion(Libro.abrir(archivos[nombre]), libro)
        except Exception:
            avisos.agregar(f"No pude comparar las fórmulas de este archivo con las de «{nombre}»: el original no es un .xlsx o no se pudo leer.")
    # También las de una hoja que no está: al rehacer un listado con pandas, el resumen que lo suma se va sin que nada lo diga.
    pierde = bool(e and de_cero and (any(m.formulas_perdidas() for m in e.mapas.values()) or any(h.formulas for n, h in e.antes.hojas.items() if n not in e.mapas)))
    if e and pierde:
        lo_que_perdio(e, se_compara, avisos)
    if not se_compara or (e and de_cero and not pierde):
        nombre = e = None
    valores: Valores = {}
    if libro.formulas:
        if recalculado is None:
            avisos.agregar(f"No alcancé a recalcular «{ruta.name}», así que no comprobé el valor de sus fórmulas.")
        elif not recalculado.exists():
            problemas.agregar(f"«{ruta.name}» no se pudo recalcular: puede estar dañado.")
        else:
            @cache
            def original() -> tuple[Valores, Valores]:
                """Los valores que traía escritos y los que da al recalcularlo igual que al nuevo. Solo se piden si el nuevo tiene errores."""
                copia = raiz / f".original-{ruta.name}"
                copia.write_bytes(archivos[nombre])
                recalcular([copia], raiz, raiz / ".recalculo", entorno, fin)
                return valores_xml(copia), valores_xml(raiz / ".recalculo" / copia.name)

            valores = revisar_valores(ruta, libro, valores_xml(recalculado), e, original, graves, problemas, avisos)
    escribir(ruta, libro, valores, areas_por_extender(e, avisos) if e else {}, es_nuevo, mal_mostrados(libro, e) if e or es_nuevo else {})
    senaladas = comparar_formulas(e, problemas, avisos) if e else set()
    if e:
        comparar_piezas(archivos[nombre], ruta.read_bytes(), avisos)
        rotulos_viejos(e, problemas)
    del_script = {n for n in libro.hojas if e is None or n not in e.de_hoja}
    for que, buscar in (("corto", rangos_cortos), ("doble", sumas_dobles), ("texto", textos_sumados), ("cuenta", textos_operados), ("iva", tarifas_de_iva), ("rara", lambda x: raras(x, del_script))):
        ahora = {q: x for q, x in buscar(libro).items() if que != "rara" or q not in senaladas}
        repartir(que, ahora, buscar(e.antes) if e and ahora else {}, e, problemas, avisos)
    repartir("a mano", a_mano(libro, e), {}, e, problemas, avisos)
    repartir("sin nombre", filas_sin_nombre(libro, del_script), {}, e, problemas, avisos)
    repetidos_antes = codigos_repetidos(e.antes) if e else {}
    for codigo, texto in codigos_repetidos(libro).items():
        (avisos if codigo in repetidos_antes else problemas).agregar(("Ya venía en el original. " if codigo in repetidos_antes else "") + texto)
    return nombre


def revisar(rutas: list[Path], archivos: dict[str, bytes], raiz: Path, entorno: dict[str, str]) -> list[dict[str, object]]:
    """Revisa los Excel de `rutas`, que salieron de un script que leyó `archivos`, y les escribe lo que les falta."""
    fin = time.monotonic() + LIMITE_REVISION
    entradas, archivos = archivos, {n: b for n, b in archivos.items() if re.search(r"\.(xlsx|xlsm|xlsb|xls)$", n, re.I)}
    listas = {ruta: (Lista(), Lista(), Lista()) for ruta in rutas}
    libros: dict[Path, Libro] = {}
    originales: dict[Path, str | None] = {}

    @contextmanager
    def sin_caerse(ruta: Path) -> Iterator[None]:
        """Un libro enorme no se lleva el turno, y uno dañado no impide revisar los demás."""
        try:
            signal.setitimer(signal.ITIMER_REAL, max(0.001, fin - time.monotonic()))
            try:
                yield
            finally:
                signal.setitimer(signal.ITIMER_REAL, 0)
        except (SinTiempo, subprocess.TimeoutExpired):
            listas[ruta][2].agregar(f"No alcancé a revisar completo «{ruta.name}» porque es muy grande. Comprueba sus fórmulas al abrirlo.")
        except Exception:
            if ruta in libros:
                listas[ruta][2].agregar(f"No pude revisar completo «{ruta.name}». Comprueba sus fórmulas al abrirlo.")
            else:
                listas[ruta][1].agregar(f"«{ruta.name}» no se pudo abrir: puede estar dañado.")

    signal.signal(signal.SIGALRM, cortar)
    for ruta in rutas:
        with sin_caerse(ruta):
            libros[ruta] = Libro.abrir(ruta.read_bytes())
            codigos, sin_cero = codigos_con_decimal(libros[ruta], entradas)
            if codigos:
                quitar_decimal(ruta, codigos)
                libros[ruta] = Libro.abrir(ruta.read_bytes())
            for h in libros[ruta].hojas.values() if sin_cero else ():
                for (f, c), v in h.datos.items():
                    if v in sin_cero:
                        listas[ruta][1].agregar(f"{donde(h, f, c)} es el código {v} y en el original es {sin_cero[v]}: perdió el cero al leerlo como número. Lee esa columna con dtype=str.", ("sin cero", h.nombre, c), celda(f, c))
    destino: Path | None = raiz / ".recalculo"
    try:
        if por_recalcular := [r for r, libro in libros.items() if libro.formulas]:
            recalcular(por_recalcular, raiz, destino, entorno, fin)
    except (SinTiempo, subprocess.TimeoutExpired):
        destino = None
    for ruta, libro in libros.items():
        with sin_caerse(ruta):
            originales[ruta] = revisar_uno(ruta, libro, destino and destino / ruta.name, archivos, raiz, entorno, fin, listas[ruta])
    return [{"archivo": r.name, "original": originales.get(r), **{k: lista.lineas() for k, lista in zip(("graves", "problemas", "avisos"), listas[r])}} for r in rutas]
