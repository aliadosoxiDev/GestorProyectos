"""Lo que Excel exige de un libro y LibreOffice y openpyxl perdonan. Si falta, Excel dice que lo reparó y puede quitar una tabla.

Las listas se copiaron del estándar ECMA-376, parte 1, y no del código: así una que se quede corta allá se nota aquí.
"""

import io
import re
import zipfile

from lxml import etree
from openpyxl.utils import range_boundaries
from openpyxl.utils.cell import coordinate_to_tuple

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
ORDEN = {
    # 18.3.1.99
    "worksheet": """sheetPr dimension sheetViews sheetFormatPr cols sheetData sheetCalcPr sheetProtection protectedRanges scenarios
        autoFilter sortState dataConsolidate customSheetViews mergeCells phoneticPr conditionalFormatting dataValidations hyperlinks
        printOptions pageMargins pageSetup headerFooter rowBreaks colBreaks customProperties cellWatches ignoredErrors smartTags drawing
        legacyDrawing legacyDrawingHF drawingHF picture oleObjects controls webPublishItems tableParts extLst""",
    # 18.2.27
    "workbook": """fileVersion fileSharing workbookPr workbookProtection bookViews sheets functionGroups externalReferences definedNames
        calcPr oleSize customWorkbookViews pivotCaches smartTagPr smartTagTypes webPublishing fileRecoveryPr webPublishObjects extLst""",
    # 18.5.1.2, 18.3.1.82, 18.3.1.73 y 18.3.1.4
    "table": "autoFilter sortState tableColumns tableStyleInfo extLst",
    "sheetPr": "tabColor outlinePr pageSetUpPr",
    "row": "c extLst",
    "c": "f v is extLst",
}


def _faltas(raiz: etree._Element) -> set[str]:
    salen = set()
    for el in raiz.iter(*(f"{NS}{x}" for x in ORDEN)):
        nombre = etree.QName(el).localname
        orden = ORDEN[nombre].split()
        # Una parte puede venir dentro de un mc:AlternateContent: cuenta la primera conocida.
        puestos = [next((orden.index(x) for y in hijo.iter(f"{NS}*") if (x := etree.QName(y).localname) in orden), None) for hijo in el]
        puestos = [p for p in puestos if p is not None]
        if puestos != sorted(puestos):
            salen.add(f"{nombre} tiene sus partes en otro orden: {' '.join(orden[p] for p in dict.fromkeys(puestos))}")
        if nombre == "c":
            tipo, valor = el.get("t", "n"), el.find(f"{NS}v")
            if (tipo == "inlineStr" and valor is not None) or (tipo in ("n", "b", "s", "e") and valor is not None and not valor.text):
                salen.add(f"la celda {el.get('r')} es {tipo} y su valor no")
        if nombre == "table" and int(el.get("totalsRowCount", 0)) and (filtro := el.find(f"{NS}autoFilter")) is not None:
            if range_boundaries(filtro.get("ref"))[3] != range_boundaries(el.get("ref"))[3] - int(el.get("totalsRowCount")):
                salen.add(f"el filtro de la tabla {el.get('displayName')} incluye su fila de totales")
    filas = [int(f.get("r")) for f in raiz.iterfind(f"{NS}sheetData/{NS}row") if f.get("r")]
    lugares = [[coordinate_to_tuple(c.get("r")) for c in f.iterfind(f"{NS}c") if c.get("r")] for f in raiz.iterfind(f"{NS}sheetData/{NS}row")]
    if any(x != sorted(set(x)) for x in (filas, *lugares)):
        salen.add("las filas o las celdas no van en orden")
    return salen


def faltas(libro: bytes) -> set[str]:
    with zipfile.ZipFile(io.BytesIO(libro)) as z:
        partes = [n for n in z.namelist() if re.fullmatch(r"xl/(workbook|worksheets/[^/]+|tables/[^/]+)\.xml", n)]
        return {f"{n}: {x}" for n in partes for x in _faltas(etree.fromstring(z.read(n)))}
