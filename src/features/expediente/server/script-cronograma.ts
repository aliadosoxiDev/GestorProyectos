import "server-only";
import type { InstruccionesDeCronograma } from "../domain/cambio-de-cronograma";

export type TextoDeCelda = { celda: string; texto: string };

/** Lo que recibe el script. `pedido` es la llamada de Hugo: queda en el archivo para repetirla con un cambio. */
type Entrada = { archivo: string; salida: string; textos: readonly TextoDeCelda[]; acomodarTextos: boolean; instrucciones: InstruccionesDeCronograma };

const PYTHON = String.raw`
import datetime, json, math, re
from copy import copy
import openpyxl
from openpyxl.cell.cell import MergedCell
from openpyxl.styles import Alignment
from openpyxl.utils import get_column_letter, range_boundaries

d = json.loads(DATOS)
plan = d["instrucciones"]
libro = openpyxl.load_workbook("expediente/" + d["archivo"])
hoja = libro[plan["hoja"]]

CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
MES = re.compile(r"(?<![a-záéíóú])((?:" + "|".join(CORTOS + ["jan", "apr", "aug", "set", "dec"]) + r")[a-z]*)(\.?[\s/.'’-]*(?:del? )?)(20\d{2}|\d{2})(?!\d)", re.I)


def rotulo(valor, ano, mes, corrido=0):
    if isinstance(valor, (datetime.datetime, datetime.date)):
        return valor.replace(year=ano, month=mes, day=1)
    def cambiar(m):
        nombre = (LARGOS if len(m[1]) > 4 or m[1].lower() in LARGOS else CORTOS)[mes - 1]
        nombre = nombre.upper() if m[1].isupper() else nombre.capitalize() if m[1][0].isupper() else nombre
        return nombre + m[2] + (str(ano) if len(m[3]) == 4 else str(ano)[2:])
    texto = MES.sub(cambiar, str(valor), count=1)
    # «MES 16 (NOV/27)» sigue con «MES 17 (DIC/27)».
    return re.sub(r"(?i)(mes\s*)(\d+)", lambda m: m[1] + str(int(m[2]) + corrido), texto, count=1) if corrido else texto


def primera(fila, columna):
    """En unas celdas combinadas, el valor y el color son los de la primera."""
    celda = hoja.cell(fila, columna)
    if isinstance(celda, MergedCell):
        for r in hoja.merged_cells.ranges:
            if celda.coordinate in r:
                return hoja.cell(r.min_row, r.min_col)
    return celda


# Excel guarda el ancho por grupos de columnas y openpyxl solo lo da en la primera de cada grupo.
grupos = [(g.min or 0, g.max or 0, g.width) for g in hoja.column_dimensions.values() if g.width]


def ancho_columna(c):
    return next((w for a, b, w in grupos if a <= c <= b), hoja.sheet_format.defaultColWidth or 8.43)


for m in plan["meses"]:
    celda = primera(m["fila"], m["columna"])
    celda.value = rotulo(celda.value, m["ano"], m["mes"])

agregar = plan["agregar"]
if agregar:
    desde, hasta = agregar["desde"], agregar["hasta"]
    ancho = hasta - desde + 1
    fila_meses = plan["meses"][-1]["fila"]
    # Un grupo que sigue hacia la derecha se corta en el último mes: lo que viene tiene su propio ancho.
    for g in hoja.column_dimensions.values():
        if g.min and g.max and g.min <= hasta < g.max:
            g.max = hasta
    combinadas = [range_boundaries(str(r)) for r in hoja.merged_cells.ranges]
    formas = {(f, c): (copy(primera(f, c)._style), hoja.cell(f, c).value) for f in range(1, hoja.max_row + 1) for c in range(desde, hasta + 1)}
    encabezado = primera(fila_meses, desde).value
    for k, m in enumerate(agregar["meses"], start=1):
        for (f, c), (estilo, valor) in formas.items():
            nueva = hoja.cell(f, c + ancho * k)
            nueva._style = copy(estilo)
            if f == fila_meses and c == desde:
                nueva.value = rotulo(encabezado, m["ano"], m["mes"], k)
            elif f == fila_meses + 1:
                nueva.value = valor
        for c in range(desde, hasta + 1):
            hoja.column_dimensions[get_column_letter(c + ancho * k)].width = ancho_columna(c)
        for c1, f1, c2, f2 in combinadas:
            if c1 >= desde and c2 <= hasta:
                hoja.merge_cells(start_row=f1, end_row=f2, start_column=c1 + ancho * k, end_column=c2 + ancho * k)
    # Un título o una franja que llegaba hasta el último mes sigue llegando.
    for c1, f1, c2, f2 in combinadas:
        if c1 < desde and c2 == hasta:
            hoja.unmerge_cells(start_row=f1, end_row=f2, start_column=c1, end_column=c2)
            hoja.merge_cells(start_row=f1, end_row=f2, start_column=c1, end_column=c2 + ancho * len(agregar["meses"]))

columnas = plan["columnas"]
modelos = {}
for f in plan["filas"]:
    for b in f["barras"]:
        m = primera(b["modelo"]["fila"], b["modelo"]["columna"])
        modelos[(b["modelo"]["fila"], b["modelo"]["columna"])] = (copy(m.fill), copy(m.font), copy(m.alignment), m.value)
for f in plan["filas"]:
    for r in [r for r in hoja.merged_cells.ranges if r.min_row <= f["fila"] <= r.max_row and r.max_col >= columnas[0]]:
        hoja.unmerge_cells(str(r))
    for c in f["marcadas"]:
        hoja.cell(f["fila"], c).value = None
    if f["vacia"]:
        vacia = copy(hoja.cell(f["fila"], f["vacia"]).fill)
        for c in columnas:
            hoja.cell(f["fila"], c).fill = copy(vacia)
    for b in f["barras"]:
        relleno, letra, alineacion, marca = modelos[(b["modelo"]["fila"], b["modelo"]["columna"])]
        for c in b["columnas"]:
            celda = hoja.cell(f["fila"], c)
            if f["vacia"]:
                celda.fill = copy(relleno)
            if b["modelo"]["marca"]:
                celda.value, celda.font, celda.alignment = marca, copy(letra), copy(alineacion)

cambiadas = set()
for t in d["textos"]:
    f, c = openpyxl.utils.cell.coordinate_to_tuple(t["celda"])
    celda = primera(f, c)
    celda.value = t["texto"]
    cambiadas.add(celda.coordinate)


def ancho_de(celda):
    fin = next((r.max_col for r in hoja.merged_cells.ranges if (r.min_row, r.min_col) == (celda.row, celda.column)), celda.column)
    return sum(ancho_columna(c) for c in range(celda.column, fin + 1))


def acomodar(celda):
    """Deja la fila tan alta como necesita el texto. Nunca la encoge."""
    letra = celda.font.sz or 11
    por_renglon = max(4, ancho_de(celda) * 11 / letra * 0.9)
    renglones = sum(max(1, math.ceil(len(r) / por_renglon)) for r in str(celda.value).split("\n"))
    alto = renglones * letra * 1.36 + 3
    fin = next((r.max_row for r in hoja.merged_cells.ranges if (r.min_row, r.min_col) == (celda.row, celda.column)), celda.row)
    tiene = sum(hoja.row_dimensions[f].height or 15 for f in range(celda.row, fin + 1))
    if renglones > 1 and not celda.alignment.wrap_text:
        a = copy(celda.alignment)
        a.wrap_text = True
        celda.alignment = a
    if alto > tiene:
        hoja.row_dimensions[fin].height = (hoja.row_dimensions[fin].height or 15) + alto - tiene


actividades = {f["fila"] for f in plan["filas"]}
for fila in hoja.iter_rows():
    for celda in fila:
        if isinstance(celda, MergedCell) or not isinstance(celda.value, str) or celda.data_type == "f":
            continue
        if celda.coordinate in cambiadas or (d["acomodarTextos"] and celda.row in actividades and celda.column < columnas[0]):
            acomodar(celda)

libro.save("salida/" + d["salida"])
`;

/** El script completo, con sus datos adentro: el archivo guardado se puede volver a hacer solo con él. */
export function scriptDeCronograma(entrada: Entrada, pedido: unknown): string {
  // JSON dentro de una cadena JSON: Python la lee como una cadena suya, con cualquier comilla o tilde.
  return `# Hecho con cambiarCronograma. Para corregirlo, repite la llamada completa con el cambio:\n# ${JSON.stringify(pedido)}\nDATOS = ${JSON.stringify(JSON.stringify(entrada))}\n${PYTHON}`;
}
