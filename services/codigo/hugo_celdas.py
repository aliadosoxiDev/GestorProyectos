"""Dos arreglos a xlsxwriter, que se enganchan en el Dockerfile y también sirven por medio de pandas.

Nota cuando el rótulo y la cifra de un total caen encima de una fila de datos. xlsxwriter lo permite en silencio: la fila
desaparece del archivo y Hugo la cuenta en su respuesta como si estuviera. Al guardar, el script falla y dice qué fila fue.
Reemplazar cualquier otra cosa es normal: encabezados, plantillas, correcciones.

Y acepta los nombres de formato de CSS y de openpyxl, como text_color. Con xlsxwriter solo, un nombre que no existe
tumba el script entero, y repetirlo por un color cuesta medio minuto.
"""

import re

TOTAL = re.compile(r"\s*(sub ?total|gran total|total|suma)\b", re.I)


class FilaPisada(ValueError):
    pass


class _Fila(dict):
    """Una fila de xlsxwriter que recuerda el primer dato de cada celda que se reemplaza."""

    def __init__(self) -> None:
        self.previas: dict = {}

    def __setitem__(self, columna, celda) -> None:
        # La celda en blanco de xlsxwriter solo lleva su formato.
        if columna in self and self[columna]._fields != ("format",):
            self.previas.setdefault(columna, self[columna])
        super().__setitem__(columna, celda)


class _Tabla(dict):
    def __missing__(self, numero: int) -> _Fila:
        self[numero] = _Fila()
        return self[numero]


def _pisadas(hoja):
    textos = {i: t for t, i in hoja.str_table.string_table.items()}
    texto = lambda celda: textos.get(celda.string, "") if celda._fields[0] == "string" else ""
    for numero, fila in hoja.table.items():
        rotulo = next((c for c, antes in fila.previas.items() if texto(antes) and not TOTAL.match(texto(antes)) and TOTAL.match(texto(fila[c]))), None)
        cifra = next((c for c, antes in fila.previas.items() if antes._fields[0] == "number" and fila[c]._fields[0] in ("formula", "number") and fila[c][0] != antes[0]), None)
        if rotulo is not None and cifra is not None:
            yield f"- Hoja «{hoja.get_name()}», fila {numero + 1}: tenía «{texto(fila.previas[rotulo])[:60]}» con {fila.previas[cifra][0]} y quedó «{texto(fila[rotulo])[:60]}»"


# Cómo se llaman en CSS, en openpyxl o por costumbre, y cómo en xlsxwriter.
OTROS_NOMBRES = {
    "font_color": "text_color colour font_colour fontcolor text_colour",
    "bg_color": "background background_color bgcolor bg fill fill_color fillcolor cell_color start_color bg_colour",
    "bold": "font_bold font_weight text_bold",
    "italic": "font_italic font_style italics text_italic",
    "underline": "font_underline text_decoration",
    "font_strikeout": "strike strikethrough strikeout font_strike font_strikethrough",
    "font_size": "fontsize text_size font_sz",
    "font_name": "fontname font_face",
    "align": "text_align horizontal horizontal_align horizontal_alignment halign h_align alignment text_h_alignment",
    "valign": "vertical vertical_align vertical_alignment v_align text_valign",
    "text_wrap": "wrap wrap_text word_wrap textwrap white_space",
    "num_format": "number_format numformat numfmt num_fmt number_fmt date_format datetime_format time_format currency_format money_format percent_format percentage_format decimal_format format_code format_string",
    "border": "borders border_style border_width",
    "rotation": "text_rotation rotate",
    "shrink": "shrink_to_fit",
    **{lado: f"border_{lado} {lado}_border" for lado in ("top", "bottom", "left", "right")},
    **{f"{lado}_color": f"border_{lado}_color {lado}_border_color" for lado in ("top", "bottom", "left", "right")},
}
DE_OTRO = {otro: nombre for nombre, otros in OTROS_NOMBRES.items() for otro in otros.split()}
LADOS = ("border", "top", "bottom", "left", "right")
# El número de cada línea de openpyxl es su puesto en la lista.
# Lo que dice cómo se lee una cifra o una fecha: ignorarlo entrega 46419 en vez de una fecha.
DE_CIFRA = re.compile("format|fmt|date|fecha|currency|money|moneda|percent|decimal|thousand|number|precision")
# Las fechas como las escribe Python.
FECHA = {"%d": "dd", "%m": "mm", "%Y": "yyyy", "%y": "yy", "%H": "hh", "%M": "mm", "%S": "ss", "%B": "mmmm", "%b": "mmm"}
LINEAS = ("none", "thin", "medium", "dashed", "dotted", "thick", "double", "hair")


def _valor(nombre: str, valor):
    """El valor como lo espera xlsxwriter: «thin» es la línea 1, y «center» en vertical es «vcenter»."""
    if nombre == "bold" and str(valor).isdigit():
        # En CSS 400 es la letra normal y 700 la negrita.
        return int(valor) == 1 or int(valor) >= 600
    if nombre == "num_format" and isinstance(valor, bool):
        raise ValueError
    if not isinstance(valor, str):
        return valor
    texto = valor.lower()
    if nombre == "num_format":
        return re.sub("|".join(FECHA), lambda m: FECHA[m[0]], valor)
    if nombre in LADOS:
        return LINEAS.index(texto) if texto in LINEAS else int(texto) if texto.isdigit() else 1
    if nombre == "valign":
        return "vcenter" if texto in ("center", "centre", "middle") else valor
    if nombre == "font_size":
        return float(re.sub(r"\s*p[tx]$", "", texto))
    return False if nombre in ("bold", "italic", "underline", "text_wrap") and texto in ("normal", "none", "nowrap") else valor


def _otro_formato(nombre: str, avisados: set[str]):
    """El método de Format para una propiedad que no tiene: el de su equivalente o, si no hay, uno que la ignora y lo dice."""

    def poner(self, valor=True):
        try:
            if nombre in DE_OTRO:
                de = DE_OTRO[nombre]
                return getattr(self, f"set_{de}")(_valor(de, valor))
        except (TypeError, ValueError):
            pass
        if DE_CIFRA.search(nombre):
            raise ValueError(f"xlsxwriter no tiene el formato «{nombre}»={valor!r}, y sin él la cifra o la fecha se lee distinto. Usa num_format con el código de Excel, como '$ #,##0', '0.0%' o 'dd/mm/yyyy'.")
        if nombre not in avisados:
            avisados.add(nombre)
            print(f"Formato ignorado: xlsxwriter no tiene «{nombre}» o no entiende su valor.")

    return poner


def _con_otros_valores(nombre: str, original):
    return lambda self, valor=1: original(self, _valor(nombre, valor))


def enganchar_xlsxwriter() -> None:
    from xlsxwriter.format import Format
    from xlsxwriter.workbook import Workbook
    from xlsxwriter.worksheet import Worksheet

    iniciar, cerrar = Worksheet.__init__, Workbook.close

    def __init__(self, *args, **kwargs):
        iniciar(self, *args, **kwargs)
        self.table = _Tabla()

    def close(self):
        pisadas = [] if self.fileclosed else [x for h in self.worksheets() if isinstance(getattr(h, "table", None), _Tabla) for x in _pisadas(h)]
        if pisadas:
            raise FilaPisada("El Excel no se guardó porque un total quedó encima de una fila de datos, que se perdió:\n" + "\n".join(pisadas[:8]) + "\nRevisa en qué fila terminan los datos: el total va en la siguiente.")
        return cerrar(self)

    avisados: set[str] = set()

    def __getattr__(self, nombre):
        # Solo llega aquí lo que Format no tiene.
        if nombre.startswith("set_"):
            return _otro_formato(nombre[4:], avisados).__get__(self)
        raise AttributeError(f"{type(self).__name__!r} object has no attribute {nombre!r}")

    for nombre in (*LADOS, "valign", "num_format"):
        setattr(Format, f"set_{nombre}", _con_otros_valores(nombre, getattr(Format, f"set_{nombre}")))
    Worksheet.__init__, Workbook.close, Format.__getattr__ = __init__, close, __getattr__
