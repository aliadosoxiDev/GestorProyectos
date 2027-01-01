"""Lo que la aplicación escribe dentro de un Excel antes de entregarlo, sin tocar nada más: ni colores, ni gráficas, ni fórmulas.

  - El valor de las fórmulas, para la vista previa. Excel las vuelve a calcular al abrir.
  - Los decimales de un número escrito que el formato muestra como otro, los códigos que quedaron con «.0» y el año de una fecha con el formato en español.
  - En un libro cambiado, la lista, el filtro, los colores y la tabla hasta las filas nuevas.
  - En uno nuevo, cómo se imprime: una página de ancho, acostada si la tabla es ancha, y el encabezado en cada página.
    Lo que haya puesto el script se respeta. Una nota en una columna angosta toma el ancho de la tabla. Las medidas son las de generarExcel (xlsx-hugo.ts).
"""

import posixpath
import re
import zipfile
from bisect import bisect_left
from copy import deepcopy
from math import ceil
from pathlib import Path

from lxml import etree
from openpyxl.formula.translate import Translator
from openpyxl.utils import range_boundaries
from openpyxl.utils.cell import absolute_coordinate, coordinate_to_tuple

from libro_excel import Hoja, Libro, Rango, celda, nombre_de

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
DIBUJO = "{http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing}"
ID_RELACION = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
# Desde qué ancho, en caracteres, una tabla no cabe bien en una hoja carta parada.
ANCHA = 95
ANCHO_NORMAL = 9.14
# Excel repara o rechaza un libro con las partes en otro orden. Es el de ECMA-376: CT_Worksheet, CT_Workbook y CT_SheetPr.
ORDEN_HOJA = (
    "sheetPr dimension sheetViews sheetFormatPr cols sheetData sheetCalcPr sheetProtection protectedRanges scenarios autoFilter sortState "
    "dataConsolidate customSheetViews mergeCells phoneticPr conditionalFormatting dataValidations hyperlinks printOptions pageMargins pageSetup "
    "headerFooter rowBreaks colBreaks customProperties cellWatches ignoredErrors smartTags drawing legacyDrawing legacyDrawingHF drawingHF picture "
    "oleObjects controls webPublishItems tableParts extLst"
).split()
ORDEN_LIBRO = (
    "fileVersion fileSharing workbookPr workbookProtection bookViews sheets functionGroups externalReferences definedNames calcPr oleSize "
    "customWorkbookViews pivotCaches smartTagPr smartTagTypes webPublishing fileRecoveryPr webPublishObjects extLst"
).split()
ORDEN_PROPIEDADES = ["tabColor", "outlinePr", "pageSetUpPr"]

# Valor de una celda como está en el XML: su tipo y su texto.
Crudo = tuple[str, str]
Valores = dict[str, dict[tuple[int, int], Crudo]]
# Por hoja: qué es, dónde estaba y hasta dónde va ahora.
Areas = dict[str, list[tuple[str, Rango, Rango]]]


def destino(desde: str, objetivo: str) -> str:
    """La parte a la que apunta una relación, escrita como «hoja.xml», «./hoja.xml», «../hoja.xml» o «/xl/hoja.xml»."""
    return posixpath.normpath(posixpath.join("/", posixpath.dirname(desde), objetivo)).lstrip("/")


def leer_hoja(z: zipfile.ZipFile, parte: str) -> etree._Element:
    """El XML de una hoja. Una fila o una celda puede venir sin su lugar: es la que sigue a la anterior."""
    raiz, fila = etree.fromstring(z.read(parte)), 0
    for f in raiz.iterfind(f"{NS}sheetData/{NS}row"):
        if f.get("r") is None:
            f.set("r", str(fila + 1))
        fila, lugar = int(f.get("r")), ""
        for c in f.iterfind(f"{NS}c"):
            if c.get("r") is None:
                c.set("r", celda(fila, coordinate_to_tuple(lugar)[1] + 1 if lugar else 1))
            lugar = c.get("r")
    return raiz


def hojas_xml(z: zipfile.ZipFile) -> dict[str, str]:
    """La parte del archivo donde está cada hoja."""
    destinos = {r.get("Id"): destino("xl/workbook.xml", r.get("Target")) for r in etree.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    return {h.get("name"): destinos[h.get(ID_RELACION)] for h in etree.fromstring(z.read("xl/workbook.xml")).iter(f"{NS}sheet")}


def valores_xml(ruta: Path) -> Valores:
    """El valor de cada celda tal como está escrito: así una fecha conserva el calendario del libro."""
    with zipfile.ZipFile(ruta) as z:
        cadenas = []
        if "xl/sharedStrings.xml" in z.namelist():
            cadenas = ["".join(t.text or "" for t in si.iter(f"{NS}t")) for si in etree.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{NS}si")]
        salen: Valores = {}
        for nombre, parte in hojas_xml(z).items():
            hoja = salen[nombre] = {}
            for c in leer_hoja(z, parte).iter(f"{NS}c"):
                tipo, texto = c.get("t") or "n", c.findtext(f"{NS}v") or ""
                if tipo == "inlineStr":
                    tipo, texto = "str", "".join(t.text or "" for t in c.iterfind(f"{NS}is//{NS}t"))
                hoja[coordinate_to_tuple(c.get("r"))] = ("str", cadenas[int(texto)]) if tipo == "s" and texto else (tipo, texto)
        return salen


def partes_de(z: zipfile.ZipFile, parte: str, tipo: str) -> list[str]:
    """Las tablas o los dibujos de una hoja."""
    relaciones = posixpath.join(posixpath.dirname(parte), "_rels", posixpath.basename(parte) + ".rels")
    if relaciones not in z.namelist():
        return []
    return [destino(parte, r.get("Target")) for r in etree.fromstring(z.read(relaciones)) if r.get("Type", "").endswith(f"/{tipo}")]


def poner(raiz: etree._Element, nombre: str, orden: list[str]) -> etree._Element:
    """El elemento con ese nombre. Si no está, lo crea donde lo pide el esquema."""
    hijo = raiz.find(f"{NS}{nombre}")
    if hijo is None:
        hijo, siguen = etree.Element(f"{NS}{nombre}"), {f"{NS}{x}" for x in orden[orden.index(nombre) + 1 :]}
        conocidos = {f"{NS}{x}" for x in orden}
        # Algunas partes vienen dentro de un mc:AlternateContent, y valen por la primera que llevan.
        raiz.insert(next((i for i, x in enumerate(raiz) if next((y.tag for y in x.iter() if y.tag in conocidos), None) in siguen), len(raiz)), hijo)
    return hijo


def poner_valores(raiz: etree._Element, valores: dict[tuple[int, int], Crudo]) -> None:
    faltan = dict(valores)
    datos = raiz.find(f"{NS}sheetData")
    filas = {int(f.get("r")): f for f in datos} if valores else {}
    orden = sorted(filas)
    for fila in {f for f, _ in valores} & set(filas):
        for c in filas[fila].iterfind(f"{NS}c"):
            if nuevo := faltan.pop(coordinate_to_tuple(c.get("r")), None):
                poner_valor(c, nuevo)
    # Una fórmula matricial hecha con openpyxl solo trae su primera celda, y puede llenar filas que no estaban.
    for (fila, columna), nuevo in faltan.items():
        if fila not in filas:
            filas[fila] = etree.Element(f"{NS}row", r=str(fila))
            sigue = bisect_left(orden, fila)
            if sigue < len(orden):
                filas[orden[sigue]].addprevious(filas[fila])
            else:
                datos.append(filas[fila])
            orden.insert(sigue, fila)
        c = etree.Element(f"{NS}c", r=celda(fila, columna))
        filas[fila].insert(sum(coordinate_to_tuple(x.get("r"))[1] < columna for x in filas[fila].iterfind(f"{NS}c")), c)
        poner_valor(c, nuevo)


def poner_valor(c: etree._Element, nuevo: Crudo) -> None:
    for viejo in [*c.findall(f"{NS}v"), *c.findall(f"{NS}is")]:
        c.remove(viejo)
    c.set("t", nuevo[0])
    valor = etree.Element(f"{NS}v")
    valor.text = nuevo[1]
    formula = c.find(f"{NS}f")
    c.insert(0 if formula is None else c.index(formula) + 1, valor)


def extender(raiz: etree._Element, que: str, vieja: Rango, nueva: Rango) -> None:
    antes, ahora = nombre_de(vieja), nombre_de(nueva)
    etiqueta, atributo = ("autoFilter", "ref") if que == "el filtro" else ("conditionalFormatting" if que == "el formato condicional" else "dataValidation", "sqref")
    for el in raiz.iter(f"{NS}{etiqueta}"):
        trozos = el.get(atributo).replace("$", "").split()
        if antes not in trozos:
            continue
        el.set(atributo, " ".join(ahora if t == antes else t for t in trozos))
        correr_orden(el, vieja, nueva)
        # Sus fórmulas se leen desde la primera celda: si empieza más arriba, se corren con ella.
        desde, hasta = antes.split(":")[0], ahora.split(":")[0]
        for f in el.iter(f"{NS}formula", f"{NS}formula1", f"{NS}formula2") if desde != hasta else ():
            f.text = Translator(f"={f.text}", origin=desde).translate_formula(hasta)[1:]


def correr_orden(el: etree._Element, vieja: Rango, nueva: Rango) -> None:
    """Lo ordenado con un filtro o una tabla va hasta la misma fila que ellos."""
    for o in el.iter(f"{NS}sortState", f"{NS}sortCondition"):
        c1, f1, c2, f2 = range_boundaries(o.get("ref"))
        o.set("ref", nombre_de((None, f1 + nueva[1] - vieja[1], c1, f2 + nueva[3] - vieja[3], c2)))


def sin_totales(tabla: etree._Element) -> bool:
    """Saca del filtro de una tabla su fila de totales, que es de la tabla y no del filtro. Con los dos iguales, como los deja openpyxl, Excel repara el archivo y quita la tabla."""
    filtro, totales = tabla.find(f"{NS}autoFilter"), int(tabla.get("totalsRowCount", 0))
    if filtro is None or not totales or filtro.get("ref") != tabla.get("ref"):
        return False
    c1, f1, c2, f2 = range_boundaries(tabla.get("ref"))
    filtro.set("ref", nombre_de((None, f1, c1, f2 - totales, c2)))
    return True


def ancho(raiz: etree._Element, columnas: int) -> float:
    formato = raiz.find(f"{NS}sheetFormatPr")
    normal = float(formato.get("defaultColWidth", ANCHO_NORMAL)) if formato is not None else ANCHO_NORMAL
    total = normal * columnas
    for c in raiz.iterfind(f"{NS}cols/{NS}col"):
        cuantas = max(0, min(int(c.get("max")), columnas) - int(c.get("min")) + 1)
        total += cuantas * ((0 if c.get("hidden") in ("1", "true") else float(c.get("width", normal))) - normal)
    return total


def ajustar_pagina(raiz: etree._Element, columnas: int) -> None:
    propiedades, pagina = raiz.find(f"{NS}sheetPr"), raiz.find(f"{NS}pageSetup")
    ajuste = propiedades.find(f"{NS}pageSetUpPr") if propiedades is not None else None
    # Una escala de 100 es la de siempre: así la escribe LibreOffice sin que nadie la haya pedido.
    escala = pagina is not None and pagina.get("scale", "100") != "100"
    cortes = any(raiz.find(f"{NS}{x}") is not None for x in ("rowBreaks", "colBreaks"))
    if escala or cortes or (ajuste is not None and ajuste.get("fitToPage") in ("1", "true")):
        return
    poner(poner(raiz, "sheetPr", ORDEN_HOJA), "pageSetUpPr", ORDEN_PROPIEDADES).set("fitToPage", "1")
    pagina = poner(raiz, "pageSetup", ORDEN_HOJA)
    for que, valor in (("paperSize", "1"), ("orientation", "landscape" if ancho(raiz, columnas) > ANCHA else "portrait"), ("fitToWidth", "1"), ("fitToHeight", "0")):
        if pagina.get(que) is None:
            pagina.set(que, valor)


def encabezado(raiz: etree._Element, h: Hoja) -> str | None:
    """Las filas del encabezado, si el script las marcó con el filtro, una sola tabla o el panel fijo."""
    marcas = [r[1] for que, r in h.areas if que == "el filtro"] or [r[1] for que, r in h.areas if que.startswith("la tabla ")]
    panel = raiz.find(f"{NS}sheetViews/{NS}sheetView/{NS}pane")
    fijas = int(float(panel.get("ySplit", 0))) if panel is not None and panel.get("state", "").startswith("frozen") else 0
    fila = marcas[0] if len(marcas) == 1 else fijas
    if len(h.por_fila.get(fila, [])) < 2:
        return None
    # Un encabezado de dos pisos tiene celdas unidas que vienen de la fila de arriba.
    unidas = [range_boundaries(m.get("ref")) for m in raiz.iterfind(f"{NS}mergeCells/{NS}mergeCell")]
    return f"${min([fila, *(f1 for _, f1, _, f2 in unidas if f1 <= fila <= f2)])}:${fila}"


def soltar_notas(raiz: etree._Element, h: Hoja) -> None:
    """La nota de una columna angosta, de una palabra por renglón, toma el ancho de la tabla si está sola en su fila. Una celda vacía con borde o color es un espacio por llenar."""
    ocupadas = [*(range_boundaries(m.get("ref"))[1::2] for m in raiz.iterfind(f"{NS}mergeCells/{NS}mergeCell")), *(r[1::2] for _, r in h.areas)]
    for f, c in sorted(h.ajustados):
        fila, (antes, propio, total) = raiz.find(f"{NS}sheetData/{NS}row[@r='{f}']"), (ancho(raiz, x) for x in (c - 1, c, h.ancho))
        if len(fila.findall(f"{NS}c")) == 1 and propio - antes < 20 and total - antes >= 2 * (propio - antes) and not any(a <= f <= b for a, b in ocupadas):
            unidas = poner(raiz, "mergeCells", ORDEN_HOJA)
            etree.SubElement(unidas, f"{NS}mergeCell", ref=f"{celda(f, c)}:{celda(f, h.ancho)}")
            unidas.set("count", str(len(unidas)))
            fila.attrib.update({"ht": str(15 * sum(ceil(1.1 * max(1, len(x)) / (total - antes)) for x in h.datos[f, c].split("\n"))), "customHeight": "1"})


def mostrar_decimales(estilos: etree._Element, raiz: etree._Element, celdas: dict[tuple[int, int], tuple[int, str]]) -> None:
    """Cada celda queda con su mismo estilo y los decimales que le faltaban."""
    formatos, estilo = estilos.find(f"{NS}numFmts"), estilos.find(f"{NS}cellXfs")
    if formatos is None:
        formatos = etree.Element(f"{NS}numFmts")
        estilos.insert(0, formatos)
    hechos: dict[tuple[str, int, str], str] = {}
    for c in raiz.iter(f"{NS}c") if celdas else ():
        if not (pide := celdas.get(coordinate_to_tuple(c.get("r")))):
            continue
        clave = (c.get("s", "0"), *pide)
        if clave not in hechos:
            numero = str(max([163, *(int(x.get("numFmtId")) for x in formatos)]) + 1)
            # Lo que va entre comillas, escapado o entre corchetes no es la cifra.
            codigo = re.sub(r'("[^"]*"|\\.|_.|\*.|\[[^\]]*\])|([#0?](?:[#0?,]*[#0?])?)(?:\.[#0?]*)?', lambda m: m[1] or f"{m[2]}.{'0' * pide[0]}", pide[1])
            etree.SubElement(formatos, f"{NS}numFmt", numFmtId=numero, formatCode=codigo)
            nuevo = deepcopy(estilo[int(clave[0])])
            nuevo.set("numFmtId", numero)
            nuevo.set("applyNumberFormat", "1")
            estilo.append(nuevo)
            hechos[clave] = str(len(estilo) - 1)
        c.set("s", hechos[clave])
    for x in (formatos, estilo):
        x.set("count", str(len(x)))


def ano_en_espanol(estilos: etree._Element) -> bool:
    """Cambia «dd/mm/aaaa» por «dd/mm/yyyy». Dentro del archivo el formato va en inglés y ahí «aaaa» es el día de la semana: se vería 04/07/Sunday."""
    cambio = False
    for x in estilos.iter(f"{NS}numFmt"):
        codigo = x.get("formatCode", "")
        suelto = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", codigo)
        if re.search(r"[dm]", suelto, re.I) and not re.search(r"y", suelto, re.I):
            nuevo = re.sub(r'("[^"]*"|\\.|\[[^\]]*\])|(?<!a)(aaaa|aa)(?!a)', lambda m: m[1] or "y" * len(m[2]), codigo, flags=re.I)
            if nuevo != codigo:
                x.set("formatCode", nuevo)
                cambio = True
    return cambio


def quitar_decimal(ruta: Path, codigos: set[str]) -> None:
    """Deja «215000592694.0» en «215000592694» donde está escrito: en los textos, en lo que guardó el script de una fórmula y en el encabezado de una tabla."""
    donde = re.compile(rb'(<(?:si|is)>\s*<t(?: [^>]*)?>|<v>|<tableColumn [^>]*?name=")(\d+)\.0(?=</t>\s*</(?:si|is)>|</v>|")')
    temporal = ruta.with_name(f".{ruta.name}.tmp")
    try:
        with zipfile.ZipFile(ruta) as z, zipfile.ZipFile(temporal, "w", zipfile.ZIP_DEFLATED) as s:
            for i in z.infolist():
                b = z.read(i)
                s.writestr(i, donde.sub(lambda m: m[1] + m[2] if f"{m[2].decode()}.0" in codigos else m[0], b) if re.match(r"xl/(sharedStrings|worksheets/|tables/)", i.filename) else b)
        temporal.replace(ruta)
    finally:
        temporal.unlink(missing_ok=True)


def nombrar(libro: etree._Element, hoja: str, nombre: str, lugar: str, reemplaza: bool) -> None:
    """Un nombre de los que Excel usa por dentro, como el de las filas que se repiten al imprimir."""
    indice = next(str(i) for i, h in enumerate(libro.iterfind(f"{NS}sheets/{NS}sheet")) if h.get("name") == hoja)
    nombres = poner(libro, "definedNames", ORDEN_LIBRO)
    puesto = next((n for n in nombres if (n.get("name"), n.get("localSheetId")) == (nombre, indice)), None)
    if puesto is None or reemplaza:
        puesto = etree.SubElement(nombres, f"{NS}definedName", name=nombre, localSheetId=indice) if puesto is None else puesto
        puesto.text = f"'{hoja.replace(chr(39), chr(39) * 2)}'!{lugar}"


def escribir(ruta: Path, libro: Libro, valores: Valores, areas: Areas, es_nuevo: bool, decimales: dict[str, dict[tuple[int, int], tuple[int, str]]]) -> None:
    temporal = ruta.with_name(f".{ruta.name}.tmp")
    try:
        with zipfile.ZipFile(ruta) as z, zipfile.ZipFile(temporal, "w", zipfile.ZIP_DEFLATED) as s:
            raiz_libro = etree.fromstring(z.read("xl/workbook.xml"))
            partes = {"xl/workbook.xml": raiz_libro}
            if libro.formulas:
                poner(raiz_libro, "calcPr", ORDEN_LIBRO).set("fullCalcOnLoad", "1")
            for nombre, parte in hojas_xml(z).items():
                h = libro.hojas.get(nombre)
                if h is None or not (es_nuevo or valores.get(nombre) or areas.get(nombre) or decimales.get(nombre)):
                    continue
                raiz = partes[parte] = leer_hoja(z, parte)
                poner_valores(raiz, valores.get(nombre, {}))
                if decimales.get(nombre):
                    estilos = partes.setdefault("xl/styles.xml", etree.fromstring(z.read("xl/styles.xml")))
                    mostrar_decimales(estilos, raiz, decimales[nombre])
                for que, vieja, nueva in areas.get(nombre, []):
                    extender(raiz, que, vieja, nueva)
                    if que == "el filtro":
                        nombrar(raiz_libro, nombre, "_xlnm._FilterDatabase", absolute_coordinate(nombre_de(nueva)), True)
                    for t in partes_de(z, parte, "table") if que.startswith("la tabla ") else ():
                        tabla = partes.get(t)
                        tabla = partes[t] = etree.fromstring(z.read(t)) if tabla is None else tabla
                        if f"la tabla {tabla.get('displayName')}" == que:
                            for el in (tabla, *tabla.iterfind(f"{NS}autoFilter")):
                                el.set("ref", nombre_de(nueva))
                            correr_orden(tabla, vieja, nueva)
                if es_nuevo:
                    # Las gráficas y las imágenes también tienen que caber.
                    dibujos = [int(c.text) + 1 for d in partes_de(z, parte, "drawing") for c in etree.fromstring(z.read(d)).iterfind(f"*/{DIBUJO}to/{DIBUJO}col")]
                    soltar_notas(raiz, h)
                    ajustar_pagina(raiz, max([h.ancho, *dibujos]))
                    if filas := encabezado(raiz, h):
                        nombrar(raiz_libro, nombre, "_xlnm.Print_Titles", filas, False)
            for t in (n for n in z.namelist() if n.startswith("xl/tables/")):
                tabla = etree.fromstring(z.read(t)) if t not in partes else partes[t]
                if sin_totales(tabla):
                    partes[t] = tabla
            for e in (n for n in z.namelist() if n == "xl/styles.xml"):
                estilos = partes[e] if e in partes else etree.fromstring(z.read(e))
                if ano_en_espanol(estilos):
                    partes[e] = estilos
            for i in z.infolist():
                raiz = partes.get(i.filename)
                s.writestr(i, z.read(i) if raiz is None else etree.tostring(raiz, xml_declaration=True, encoding="UTF-8", standalone=True))
        temporal.replace(ruta)
    finally:
        # Si se acabó el tiempo a mitad de camino, la copia no queda entre lo que se entrega.
        temporal.unlink(missing_ok=True)
