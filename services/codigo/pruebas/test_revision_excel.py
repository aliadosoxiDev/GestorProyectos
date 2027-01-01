"""Los controles de un Excel antes de entregarlo. Cómo se corren: ver pruebas/__init__.py."""

import datetime
import io
import os
import re
import tempfile
import unittest
import zipfile
from xml.etree.ElementTree import canonicalize
from pathlib import Path

import openpyxl
import revision_excel
import xlsxwriter
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Font, PatternFill
from openpyxl.utils.datetime import CALENDAR_MAC_1904
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.formula import ArrayFormula
from openpyxl.worksheet.filters import AutoFilter
from openpyxl.worksheet.table import Table
from pruebas.esquema import faltas

ENTORNO = {"PATH": os.environ["PATH"], "HOME": "/tmp", "TZ": "<-05>5"}


# Cuándo se creó cada libro. Con la hora del momento, un original armado dos veces en segundos distintos parecería otro libro.
CREADO, DE_CERO = datetime.datetime(2026, 11, 3, 8), datetime.datetime(2026, 12, 30, 10)


def guardar(w) -> bytes:
    b = io.BytesIO()
    if w.properties.created != DE_CERO:
        w.properties.created = CREADO
    w.save(b)
    return b.getvalue()


def revisar(nuevo: bytes, *originales: bytes, como: str = "nuevo.xlsx", otros: dict[str, bytes] = {}) -> tuple[dict, bytes]:
    with tempfile.TemporaryDirectory() as t:
        ruta = Path(t) / como
        ruta.write_bytes(nuevo)
        r = revision_excel.revisar([ruta], {f"original {i}.xlsx": b for i, b in enumerate(originales, 1)} | otros, Path(t), ENTORNO)
        salio = ruta.read_bytes()
    # Todo libro que escribimos, el de cualquier prueba, cumple lo que pide Excel.
    if zipfile.is_zipfile(io.BytesIO(nuevo)):
        assert not faltas(salio) - faltas(nuevo), faltas(salio) - faltas(nuevo)
    return r[0], salio


def valores(contenido: bytes, hoja: str | None = None):
    w = openpyxl.load_workbook(io.BytesIO(contenido), data_only=True)
    return w[hoja] if hoja else w.active


def editar(original: bytes, cambio) -> bytes:
    w = openpyxl.load_workbook(io.BytesIO(original))
    cambio(w)
    return guardar(w)


def en_el_xml(libro: bytes, esto: bytes, por: bytes) -> bytes:
    b = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(libro)) as a, zipfile.ZipFile(b, "w") as z:
        for i in a.infolist():
            z.writestr(i, a.read(i).replace(esto, por))
    return b.getvalue()


def de_cero(w) -> bytes:
    """Un libro que no es el original guardado con cambios: su fecha de creación es otra."""
    w.properties.created = DE_CERO
    return guardar(w)


OBRA = [
    ("1", "Preliminares", [("1.1", "Descapote a máquina", 320, 9800), ("1.2", "Localización y replanteo", 540, 4200), ("1.3", "Cerramiento en yute", 180, 21500)]),
    ("2", "Estructura", [("2.1", "Concreto de 21 MPa", 64, 712000), ("2.2", "Acero de refuerzo", 7200, 6900)]),
    ("3", "Cubierta", [("3.1", "Teja termoacústica", 410, 88000), ("3.2", "Canal en lámina", 96, 54000), ("3.3", "Correas metálicas", 520, 31500)]),
]


def obra(capitulos=OBRA, extra=None) -> bytes:
    """Un presupuesto por capítulos, con subtotales, AIU, IVA, un nombre definido y una hoja que lo resume."""
    w = openpyxl.Workbook()
    h = w.active
    h.title = "Presupuesto"
    h["A1"] = "PLACA HUELLA VEREDA EL SALITRE"
    h.append([])
    h.append(["Ítem", "Actividad", "Cantidad", "Valor unitario", "Valor total"])
    f, subtotales = 4, []
    for codigo, nombre, items in capitulos:
        h.cell(f, 1, codigo), h.cell(f, 2, nombre.upper())
        inicio = f = f + 1
        for fila in items:
            for c, v in enumerate(fila, 1):
                h.cell(f, c, v)
            h.cell(f, 5, f"=C{f}*D{f}")
            f += 1
        h.cell(f, 2, f"Subtotal {nombre}").font = Font(bold=True)
        h.cell(f, 5, f"=SUM(E{inicio}:E{f - 1})")
        subtotales.append(f)
        f += 1
    d = f + 1
    h.cell(d, 2, "Costo directo"), h.cell(d, 5, "=" + "+".join(f"E{s}" for s in subtotales))
    h.cell(d + 1, 2, "AIU"), h.cell(d + 1, 4, 0.3), h.cell(d + 1, 5, f"=E{d}*D{d + 1}")
    h.cell(d + 2, 2, "IVA sobre utilidad"), h.cell(d + 2, 4, 0.19), h.cell(d + 2, 5, f"=E{d}*0.05*D{d + 2}")
    h.cell(d + 3, 2, "VALOR DEL PROYECTO"), h.cell(d + 3, 5, f"=SUM(E{d}:E{d + 2})")
    w.defined_names["VALOR"] = DefinedName("VALOR", attr_text=f"Presupuesto!$E${d + 3}")
    r = w.create_sheet("Resumen")
    r.append(["Capítulo", "Valor", "Peso"])
    for i, ((_, nombre, _), s) in enumerate(zip(capitulos, subtotales), 2):
        r.append([nombre, f"=Presupuesto!E{s}", f"=B{i}/SUM(B$2:B${len(capitulos) + 1})"])
    r.append([])
    r.append(["Valor del proyecto", "=VALOR"])
    if extra:
        extra(w)
    return guardar(w)


OTRO_ITEM = ("1.4", "Retiro de sobrantes", 95, 32000)
CON_OTRO_ITEM = [(c, n, [*items, OTRO_ITEM] if c == "1" else items) for c, n, items in OBRA]

SEDES = [("Sogamoso", "El Crucero", 212, 9), ("Sogamoso", "Morcá", 88, 4), ("Tunja", "Runta", 143, 6), ("Tunja", "Pirgua", 61, 3), ("Paipa", "Palermo", 97, 5), ("Paipa", "El Rosal", 75, 4)]


def inventario(sedes=SEDES, hasta: int | None = None) -> bytes:
    """Un listado con tabla de Excel, validación, formato condicional y filtro, y una hoja que cuenta por municipio."""
    w = openpyxl.Workbook()
    h = w.active
    h.title = "Sedes"
    h.append(["Municipio", "Sede", "Estudiantes", "Docentes", "Por docente"])
    for i, s in enumerate(sedes, 2):
        h.append([*s, f"=C{i}/D{i}"])
    fin = hasta or len(sedes) + 1
    h.add_table(Table(displayName="TablaSedes", ref=f"A1:E{fin}"))
    v = DataValidation(type="list", formula1='"Sogamoso,Tunja,Paipa"')
    h.add_data_validation(v)
    v.add(f"A2:A{fin}")
    h.conditional_formatting.add(f"C2:C{fin}", CellIsRule(operator="lessThan", formula=["80"], fill=PatternFill("solid", bgColor="FFC7CE")))
    r = w.create_sheet("Municipios")
    r.append(["Municipio", "Sedes", "Estudiantes"])
    for i, m in enumerate(dict.fromkeys(s[0] for s in sedes), 2):
        r.append([m, f"=COUNTIFS(Sedes!$A$2:$A${fin},A{i})", f"=SUMIFS(Sedes!$C$2:$C${fin},Sedes!$A$2:$A${fin},A{i})"])
    return guardar(w)


def nuevo(llenar) -> bytes:
    """Un libro de una hoja hecho con xlsxwriter."""
    b = io.BytesIO()
    w = xlsxwriter.Workbook(b)
    w.set_properties({"created": CREADO})
    llenar(w.add_worksheet("Cuentas"))
    w.close()
    return b.getvalue()


class Base(unittest.TestCase):
    maxDiff = None

    def limpio(self, nuevo: bytes, *originales: bytes) -> bytes:
        r, salio = revisar(nuevo, *originales)
        self.assertEqual([], r["graves"] + r["problemas"] + r["avisos"])
        return salio

    def problema(self, texto: str, nuevo: bytes, *originales: bytes) -> dict:
        r, _ = revisar(nuevo, *originales)
        self.assertTrue(any(texto in p for p in r["problemas"]), f"{texto!r} no está en {r}")
        self.assertEqual([], r["graves"])
        return r

    def aviso(self, texto: str, nuevo: bytes, *originales: bytes) -> dict:
        r, _ = revisar(nuevo, *originales)
        self.assertEqual([], r["graves"] + r["problemas"])
        self.assertTrue(any(texto in p for p in r["avisos"]), f"{texto!r} no está en {r}")
        return r


class Valores(Base):
    def test_completa_los_valores_que_openpyxl_no_guarda(self) -> None:
        salio = self.limpio(editar(obra(), lambda w: w["Presupuesto"].__setitem__("C5", 400)), obra())
        self.assertEqual(400 * 9800, valores(salio, "Presupuesto")["E5"].value)
        self.assertEqual("=C5*D5", openpyxl.load_workbook(io.BytesIO(salio))["Presupuesto"]["E5"].value)
        self.assertEqual(valores(salio, "Presupuesto")["E22"].value, valores(salio, "Resumen")["B6"].value)

    def test_solo_cambia_los_valores_dentro_del_archivo(self) -> None:
        antes = editar(inventario(), lambda w: None)
        _, salio = revisar(antes, inventario())
        with zipfile.ZipFile(io.BytesIO(antes)) as a, zipfile.ZipFile(io.BytesIO(salio)) as b:
            self.assertEqual(a.namelist(), b.namelist())
            for parte in a.namelist():
                # En el libro solo se pide a Excel que recalcule al abrir.
                if parte != "xl/workbook.xml" and not parte.startswith("xl/worksheets/sheet"):
                    self.assertEqual(a.read(parte), b.read(parte), parte)
            sin_valores = lambda z: re.sub(r'<v>[^<]*</v>|<v></v>| t="n"', "", canonicalize(z.read("xl/worksheets/sheet1.xml").decode()))
            self.assertEqual(sin_valores(a), sin_valores(b))

    def test_conserva_el_tipo_de_cada_valor(self) -> None:
        w = openpyxl.Workbook()
        w.epoch = CALENDAR_MAC_1904
        h = w.active
        for celda, formula in {"A1": "=DATE(2027,1,15)", "A2": "=2>1", "A3": '="#34"', "A4": '=IF(1>2,"x","")', "A5": "=C9", "A6": '="Año "&2027'}.items():
            h[celda] = formula
        h["A1"].number_format = "yyyy-mm-dd"
        v = valores(self.limpio(guardar(w)))
        self.assertEqual(datetime.datetime(2027, 1, 15), v["A1"].value)
        self.assertEqual([True, "#34", None, 0, "Año 2027"], [v[f"A{i}"].value for i in range(2, 7)])

    def test_las_formulas_matriciales_tambien_se_revisan(self) -> None:
        w = openpyxl.Workbook()
        h = w.active
        for i in range(1, 4):
            h.cell(i, 2, i)
        h["C1"] = ArrayFormula("C1:C3", "=B1:B3*2")
        v = valores(self.limpio(guardar(w)))
        self.assertEqual([2, 4, 6], [v.cell(i, 3).value for i in range(1, 4)])
        h["C2"] = 99
        self.problema("Sheet!C2 es =B1:B3*2 y da 4, pero el script le había guardado 99", guardar(w))
        # El error está en una celda que openpyxl ni siquiera escribe.
        h["C2"], h["C1"] = None, ArrayFormula("C1:C3", "=6/(B1:B3-2)")
        self.assertIn("Sheet!C2 es =6/(B1:B3-2) y da #DIV/0!", revisar(guardar(w))[0]["graves"][0])
        con_xlsxwriter = nuevo(lambda h: (h.write_column("B1", [1, 2, 3]), h.write_array_formula("C1:C3", "{=6/(B1:B3-2)}")))
        self.assertIn("C2 es =6/(B1:B3-2) y da #DIV/0!", revisar(con_xlsxwriter)[0]["graves"][0])

    def test_un_valor_guardado_que_no_cuadra_se_dice_y_se_corrige(self) -> None:
        b = io.BytesIO()
        w = xlsxwriter.Workbook(b)
        w.set_properties({"created": CREADO})
        h = w.add_worksheet("Cuentas")
        h.write_column(0, 0, [300, 602])
        h.write_formula(2, 0, "=SUM(A1:A2)", None, 926)
        # Sin valor, xlsxwriter guarda un 0: es un valor que falta, no una contradicción.
        h.write_formula(3, 0, "=A3*2")
        # Con menos decimales es la misma cifra: se escribe completa sin decir nada.
        h.write_formula(4, 0, "=A3+0.5", None, 902)
        h.write_formula(5, 0, "=A1/2400", None, 0.13)
        h.write_formula(6, 0, "=A1*100000000+7000", None, 30000000000)
        w.close()
        r, salio = revisar(b.getvalue())
        self.assertIn("da 902, pero el script le había guardado 926", r["problemas"][0])
        self.assertIn("Corrige la fórmula o la cuenta del script. Pasa igual en 1 más, hasta A7.", r["problemas"][0])
        self.assertEqual((1, []), (len(r["problemas"]), r["graves"] + r["avisos"]))
        self.assertEqual([902, 1804, 902.5, 0.125, 30000007000], [valores(salio)[f"A{i}"].value for i in range(3, 8)])

    def test_excel_vuelve_a_calcular_al_abrir(self) -> None:
        pide = lambda libro: b'fullCalcOnLoad="1"' in zipfile.ZipFile(io.BytesIO(libro)).read("xl/workbook.xml")
        sin_pedirlo = en_el_xml(obra(), b' fullCalcOnLoad="1"', b"")
        self.assertEqual((False, True), (pide(sin_pedirlo), pide(self.limpio(sin_pedirlo))))

    def test_el_xml_puede_estar_escrito_de_otra_forma(self) -> None:
        self.assertEqual(3136000, valores(self.limpio(en_el_xml(obra(), b"<f>", b"<f\n>")), "Presupuesto")["E5"].value)
        con_error = en_el_xml(obra(extra=lambda w: w["Resumen"].__setitem__("D2", "=1/0")), b"<f>", b"<f\n>")
        self.assertIn("Resumen!D2 («Preliminares») es =1/0 y da #DIV/0!", revisar(con_error)[0]["graves"][0])

    def test_libros_que_no_son_de_excel(self) -> None:
        # Google, WPS y otros pueden dejar las filas y las celdas sin su lugar, o escribir las rutas de otra forma.
        libro = guardar(self.cuenta())
        for esto, por in ((b'<row r="2"', b"<row"), (b'<c r="B2"', b"<c")):
            with self.subTest(por):
                distinto = en_el_xml(libro, esto, por)
                self.assertNotEqual(libro, distinto)
                self.assertEqual(15, valores(self.limpio(distinto))["B2"].value)
        self.aviso("Sheet!B2 («Equipos») es =A2*3 y no la pude recalcular", en_el_xml(libro, b'Target="/xl/worksheets', b'Target="./worksheets'))
        # Un texto escrito dentro de la celda de una fórmula.
        dentro = en_el_xml(libro, b'<c r="B2"><f>A2*3</f><v></v></c>', b'<c r="B2" t="inlineStr"><f>A2*3</f><is><t>quince</t></is></c>')
        self.assertIn(b"quince", zipfile.ZipFile(io.BytesIO(dentro)).read("xl/worksheets/sheet1.xml"))
        r, salio = revisar(dentro)
        self.assertEqual(15, valores(salio)["B2"].value)
        self.assertIn("da 15, pero el script le había guardado «quince»", r["problemas"][0])

    def test_una_matriz_llena_filas_que_no_estaban(self) -> None:
        w = self.cuenta()
        w.active["A6"] = "Nota"
        w.active["D1"] = ArrayFormula("D1:D5", "=ROW(A1:A5)*10")
        h = valores(self.limpio(guardar(w)))
        self.assertEqual([10, 20, 30, 40, 50], [h.cell(f, 4).value for f in range(1, 6)])

    def cuenta(self) -> openpyxl.Workbook:
        w = openpyxl.Workbook()
        w.active.append(["Aulas", "Equipos"])
        w.active.append([5, "=A2*3"])
        return w

    def test_es_lo_mismo_con_menos_decimales(self) -> None:
        iguales = [("0.0421", 0.0420741006548847), ("1105591667", 1105591666.66667), ("1105591668", 1105591666.66667), ("0.38", 0.375), ("0.3333333333333333", 1 / 3), ("2346033000.0000005", 2346033000), ("0.3", 0.1 + 0.2), ("0", 0.0), ("800", 800.5), ("0.13", 0.125), ("559146668.8", 559146666.666667), ("27", 27.2), ("1E+10", 1e10)]
        distintos = [("926", 902), ("10000009000", 1e10), ("20000000000", 20000000100), ("350000009", 350000000), ("0.25", 0.28), ("0", 902), ("800", 801), ("10", 9), ("0.3", 0.24), ("1001", 1000), ("None", 3)]
        for guardado, real in iguales:
            self.assertTrue(revision_excel.es_lo_mismo(("n", guardado), ("n", repr(real))), guardado)
        for guardado, real in distintos:
            self.assertFalse(revision_excel.es_lo_mismo(("n", guardado), ("n", repr(real))), guardado)
        self.assertFalse(revision_excel.es_lo_mismo(("str", "1"), ("b", "0")))

    def test_lo_que_solo_calcula_excel_se_queda_como_estaba(self) -> None:
        def hoja(h) -> None:
            h.write_column("A1", [4, 9, 6])
            # En Excel llena también B2, y el archivo no lo dice.
            h.write_dynamic_array_formula("B1:B1", "=_xlfn._xlws.FILTER(A1:A3,A1:A3>5)", None, 9)
            h.write_formula("C5", "=SUM(B1:B2)", None, 15)
            h.write_formula("D5", "=C5*2", None, 30)
            h.write_formula("A6", '=TEXT(DATE(2026,3,5),"[$-es-CO]dddd d")', None, "jueves 5")
            h.write_formula("A7", "=DATE(1900,5,1)-DATE(1900,1,31)", None, 91)
            h.write_formula("A8", "=YEAR(Z90)", None, 1900)
            # No depende de ninguna: se completa como siempre.
            h.write_formula("A9", "=SUM(A1:A3)")

        r, salio = revisar(nuevo(hoja))
        v = valores(salio)
        self.assertEqual([9, 15, 30, "jueves 5", 91, 1900, 19], [v[x].value for x in ("B1", "C5", "D5", "A6", "A7", "A8", "A9")])
        self.assertEqual([], r["graves"] + r["problemas"])
        self.assertEqual(1, len(r["avisos"]))
        self.assertIn("No comprobé su valor ni lo escribí", r["avisos"][0])


class Errores(Base):
    def con_error(self, extra=None) -> bytes:
        w = openpyxl.load_workbook(io.BytesIO(inventario()))
        w["Sedes"]["D4"] = 0
        if extra:
            extra(w)
        return guardar(w)

    def test_un_error_nuevo_es_grave(self) -> None:
        r, _ = revisar(self.con_error(), inventario())
        self.assertIn("Sedes!E4 («Runta») es =C4/D4 y da #DIV/0!.", r["graves"])

    def test_el_que_ya_venia_se_avisa_aunque_su_fila_se_corra(self) -> None:
        self.aviso("Ya venía en el original: Sedes!E4", self.con_error(lambda w: w["Sedes"].__setitem__("C2", 215)), self.con_error())
        w = openpyxl.load_workbook(io.BytesIO(inventario([("Duitama", "La Trinidad", 90, 5), *SEDES])))
        w["Sedes"]["D5"] = 0
        self.aviso("Ya venía en el original: Sedes!E5", guardar(w), self.con_error())

    def test_lo_que_guardaba_el_original_dice_si_el_error_ya_estaba(self) -> None:
        def libro(formula: str, valor: object) -> bytes:
            b = io.BytesIO()
            w = xlsxwriter.Workbook(b)
            w.set_properties({"created": CREADO})
            h = w.add_worksheet("Avance")
            for i, fila in enumerate([["Frente", "Meta", "Hecho"], ["Zanja", 0, 3], ["Tubería", 8, 2]]):
                h.write_row(i, 0, fila)
            h.write_formula("D2", formula, None, valor)
            w.close()
            return b.getvalue()

        for formula, valor, dice in (("=C2/B2", "#DIV/0!", "Ya venía en el original"), ("=FUNCIONPROPIA(C2)", 4, "No comprobé su valor ni lo escribí")):
            with self.subTest(formula):
                original = libro(formula, valor)
                self.aviso(dice, editar(original, lambda w: w.active.__setitem__("C3", 5)), original)

    def test_el_error_de_otro_libro_no_lo_disculpa(self) -> None:
        w = openpyxl.Workbook()
        w.active.title = "Sedes"
        w.active["E4"] = "=C4/D4"
        r, _ = revisar(guardar(w), self.con_error())
        self.assertEqual(["Sedes!E4 es =C4/D4 y da #DIV/0!."], r["graves"])
        # En el libro del que salió, otra celda u otro tipo de error tampoco estaban.
        for cambio in ({"D6": 0}, {"D4": "sin dato"}):
            r, _ = revisar(self.con_error(lambda w: [w["Sedes"].__setitem__(*x) for x in cambio.items()]), self.con_error())
            self.assertEqual(1, len(r["graves"]), cambio)

    def test_el_que_ya_venia_sigue_ahi_aunque_le_cambien_el_nombre(self) -> None:
        self.aviso("Ya venía en el original: Sedes!E4 («Runta, sede principal»)", self.con_error(lambda w: w["Sedes"].__setitem__("B4", "Runta, sede principal")), self.con_error())

    def test_una_funcion_en_espanol_se_explica(self) -> None:
        r, _ = revisar(nuevo(lambda h: (h.write_column("A1", [3.2, 4.1]), h.write_formula("A3", "=REDONDEAR.MAS(SUM(A1:A2),0)"), h.write_formula("B3", "=SUMA(A1:A2)"))))
        self.assertIn("da #NAME?. En el código las funciones van en inglés y con coma, como ROUNDUP y SUM, y REDONDEAR.MAS no lo está.", r["graves"][0])
        self.assertIn("SUMA no lo está", r["graves"][1])

    def test_una_suma_que_se_incluye_a_si_misma(self) -> None:
        r, _ = revisar(nuevo(lambda h: (h.write_column("A1", [3, 4]), h.write_formula("A3", "=SUM(A1:A3)"))))
        self.assertIn("A3 es =SUM(A1:A3) y da", r["graves"][0])

    def test_un_texto_con_numeral_no_es_un_error(self) -> None:
        self.limpio(editar(inventario(), lambda w: w["Sedes"].__setitem__("F2", '="#"&34')), inventario())


class AlEditar(Base):
    def test_agregar_filas_bien_no_molesta(self) -> None:
        self.limpio(obra(CON_OTRO_ITEM), obra())
        self.limpio(inventario([*SEDES, ("Tunja", "Chorro Blanco", 54, 3)]), inventario())
        self.limpio(inventario([("Tunja", "Chorro Blanco", 54, 3), *SEDES]), inventario())
        self.aviso("En la hoja «Sedes» ya no están estas filas del original, y no comparé sus fórmulas: «El Rosal».", inventario(SEDES[:-1]), inventario())
        self.limpio(inventario(sorted(SEDES)), inventario())
        self.limpio(obra([*OBRA, ("4", "Aseo", [("4.1", "Aseo general", 1, 900000), ("4.2", "Retiro final", 2, 150000)])]), obra())

    def test_cambios_normales_no_molestan(self) -> None:
        def textos(w) -> None:
            h = w["Presupuesto"]
            h["A1"], h["B5"], h["C10"], h["D20"] = "PLACA HUELLA, VERSIÓN 2", "Descapote con retroexcavadora", 70, 0.28
            h.cell(5, 6, "Cambió la cantidad")
            w.create_sheet("Cambios").append(["Versión", "Qué cambió"])

        self.limpio(editar(obra(), textos), obra())
        self.limpio(editar(obra(), lambda w: w["Resumen"].__setitem__("B6", "=Presupuesto!E22")), obra())
        self.limpio(editar(obra(), lambda w: setattr(w["Resumen"], "title", "Resumen por capítulo")), obra())

    def test_una_columna_nueva_con_formulas_no_molesta(self) -> None:
        self.limpio(editar(obra(), lambda w: [w["Presupuesto"].cell(f, 6, v) for f, v in ((3, "Con IVA"), (5, "=E5*1.19"), (6, "=E6*1.19"), (7, "=E7*1.19"))]), obra())

    def test_corregir_una_formula_mala_no_es_un_dano(self) -> None:
        mala = editar(obra(), lambda w: w["Presupuesto"].__setitem__("E16", "=C16*D15"))
        self.aviso("no seguía a las de su columna: era =C16*D15 y ahora es =C16*D16", editar(mala, lambda w: w["Presupuesto"].__setitem__("E16", "=C16*D16")), mala)
        corta = editar(obra(), lambda w: w["Presupuesto"].__setitem__("E17", "=SUM(E14:E15)"))
        self.limpio(editar(corta, lambda w: w["Presupuesto"].__setitem__("E17", "=SUM(E14:E16)")), corta)
        escrita = editar(obra(), lambda w: w["Presupuesto"].__setitem__("E6", 2268001))
        self.limpio(editar(escrita, lambda w: w["Presupuesto"].__setitem__("E6", "=C6*D6")), escrita)

    def test_formula_que_pasa_a_numero(self) -> None:
        self.problema("Presupuesto!E5 («Descapote a máquina») era la fórmula =C5*D5 y ahora es 3.136.000 escrito a mano.", editar(obra(), lambda w: w["Presupuesto"].__setitem__("E5", 3136000)), obra())

        def todas(w) -> None:
            for h in w:
                for fila in h.iter_rows():
                    for c in fila:
                        c.value = 7 if c.data_type == "f" else c.value

        r = self.problema("Pasa igual en", editar(obra(), todas), obra())
        self.assertLessEqual(len(r["problemas"]), 4)

    def test_termino_que_desaparece_o_cambia_de_columna(self) -> None:
        for celda, formula, falta in (("E5", "=C5*C5", "D5 («Valor unitario»)"), ("E5", "=D5*D6", "C5"), ("E19", "=E8+E17", "E12 («Subtotal Estructura»)"), ("E8", "=SUM(E5)", "E7 («Cerramiento en yute»)"), ("E22", "=SUM(E19:E21)+E5-E20*0-E19", None)):
            nuevo = editar(obra(), lambda w: w["Presupuesto"].__setitem__(celda, formula))
            if falta:
                self.problema(f"ya no usa {falta}", nuevo, obra())
            else:
                self.aviso("ahora tiene", nuevo, obra())

    def test_un_numero_metido_en_la_formula_se_avisa(self) -> None:
        self.aviso("tenía la fórmula =C5*D5 y ahora tiene =C5*D5*2", editar(obra(), lambda w: w["Presupuesto"].__setitem__("E5", "=C5*D5*2")), obra())
        self.aviso("ahora tiene =E8+E12+E17+E5", editar(obra(), lambda w: w["Presupuesto"].__setitem__("E19", "=E8+E12+E17+E5")), obra())
        self.aviso("ahora tiene =SUM(E5:E7)+3000", editar(obra(), lambda w: w["Presupuesto"].__setitem__("E8", "=SUM(E5:E7)+3000")), obra())

    def test_fila_insertada_sin_correr_las_formulas(self) -> None:
        def insertar(w) -> None:
            h = w["Presupuesto"]
            h.insert_rows(8)
            for c, v in enumerate([*OTRO_ITEM, "=C8*D8"], 1):
                h.cell(8, c, v)

        r = self.problema("Resumen!B2 («Preliminares») es =Presupuesto!E8 y ya no usa Presupuesto!E9 («Subtotal Preliminares»), que en el original sí.", editar(obra(), insertar), obra())
        self.assertTrue(any("El nombre definido VALOR" in p for p in r["problemas"]))
        self.assertTrue(any("deja por fuera la fila 8 («Retiro de sobrantes»)" in p for p in r["problemas"]))

    def test_columna_insertada_sin_correr_las_formulas(self) -> None:
        def insertar(w) -> None:
            w["Presupuesto"].insert_cols(3)
            for f in (3, 5, 6, 7):
                w["Presupuesto"].cell(f, 3, "Unidad" if f == 3 else "m2")

        r, _ = revisar(editar(obra(), insertar), obra())
        self.assertTrue(any("ya no usa E5" in p for p in r["problemas"]), r)
        self.assertTrue(any("da #VALUE!" in p for p in r["graves"]))

    def test_la_lista_los_colores_el_filtro_y_la_tabla_llegan_a_la_fila_nueva(self) -> None:
        otra = ("Tunja", "Chorro Blanco", 54, 3, "=C8/D8")
        r, salio = revisar(editar(inventario(), lambda w: w["Sedes"].append(otra)), inventario())
        # Las fórmulas de la otra hoja sí las corrige Hugo.
        self.assertEqual([True] * len(r["problemas"]), ["deja por fuera la fila 8 de «Sedes»" in p for p in r["problemas"]])
        self.assertEqual([], r["graves"] + r["avisos"])
        h = openpyxl.load_workbook(io.BytesIO(salio))["Sedes"]
        self.assertEqual(("A1:E8", "A1:E8"), (h.tables["TablaSedes"].ref, h.tables["TablaSedes"].autoFilter.ref))
        self.assertEqual("A2:A8", str(h.data_validations.dataValidation[0].sqref))
        self.assertEqual(["C2:C8"], [str(x.sqref) for x in h.conditional_formatting])

    def test_un_color_con_formula_se_corre_si_la_fila_nueva_va_arriba(self) -> None:
        def con_filtro(w) -> None:
            h = w["Sedes"]
            del h.tables["TablaSedes"]
            h.auto_filter.ref = "A1:E7"
            h.conditional_formatting.add("B2:B7", FormulaRule(formula=["$D2<4"], font=Font(bold=True)))

        original = editar(inventario(), con_filtro)
        filas = [("Tunja", "Chorro Blanco", 54, 3), *SEDES]

        def arriba(w) -> None:
            for f, fila in enumerate(filas, 2):
                for c, v in enumerate([*fila, f"=C{f}/D{f}"], 1):
                    w["Sedes"].cell(f, c, v)
            reglas = w["Sedes"].conditional_formatting
            w["Sedes"].conditional_formatting = type(reglas)()
            w["Sedes"].conditional_formatting.add("B3:B8", FormulaRule(formula=["$D3<4"], font=Font(bold=True)))

        _, salio = revisar(editar(original, arriba), original)
        w = openpyxl.load_workbook(io.BytesIO(salio))
        self.assertEqual("A1:E8", w["Sedes"].auto_filter.ref)
        regla = next(iter(w["Sedes"].conditional_formatting))
        self.assertEqual(("B2:B8", ["$D2<4"]), (str(regla.sqref), regla.rules[0].formula))
        with zipfile.ZipFile(io.BytesIO(salio)) as z:
            self.assertIn("$A$1:$E$8", z.read("xl/workbook.xml").decode())

    def test_partir_o_juntar_grupos_no_es_perder_una_fila(self) -> None:
        # El total viejo pasa a ser un subtotal, y abajo van un grupo más y el total nuevo.
        con_total = editar(inventario(), lambda w: w["Sedes"].append(["Total", None, "=SUM(C2:C7)", "=SUM(D2:D7)"]))

        def otro_grupo(w) -> None:
            h = w["Sedes"]
            h["A8"] = "Subtotal centro"
            for fila in (["Yopal", "La Campiña", 130, 6, "=C9/D9"], ["Yopal", "El Morro", 40, 2, "=C10/D10"], ["Subtotal llanos", None, "=SUM(C9:C10)", "=SUM(D9:D10)"], ["Total", None, "=C8+C11", "=D8+D11"]):
                h.append(fila)

        r, _ = revisar(editar(con_total, otro_grupo), con_total)
        self.assertEqual([], r["graves"] + r["problemas"])
        junto = editar(obra(), lambda w: w["Resumen"].__setitem__("E2", "=SUM(Presupuesto!C5:C7)"))
        partido = editar(junto, lambda w: [w["Resumen"].__setitem__(*x) for x in (("E2", "=SUM(Presupuesto!C5:C6)"), ("E3", "=SUM(Presupuesto!C7:C7)"))])
        self.aviso("tenía la fórmula =SUM(Presupuesto!C5:C7) y ahora tiene =SUM(Presupuesto!C5:C6)", partido, junto)

    def con_tabla_de_totales(self) -> bytes:
        def tabla(w) -> None:
            h = w["Sedes"]
            h.append(["Total", None, "=SUBTOTAL(109,C2:C7)", "=SUBTOTAL(109,D2:D7)", "=C8/D8"])
            h.tables["TablaSedes"].ref = "A1:E8"
            h.tables["TablaSedes"].totalsRowCount = 1
            h.tables["TablaSedes"].autoFilter = AutoFilter(ref="A1:E7")
            h.tables["TablaSedes"].autoFilter.add_sort_condition("C2:C7")

        return editar(inventario(), tabla)

    def rangos_de_la_tabla(self, contenido: bytes) -> list[str]:
        with zipfile.ZipFile(io.BytesIO(contenido)) as z:
            return re.findall(r'(?<= )ref="([^"]+)"', z.read("xl/tables/table1.xml").decode())

    def test_la_tabla_con_fila_de_totales_crece_sin_danarse(self) -> None:
        def antes_del_total(w) -> None:
            h = w["Sedes"]
            for c, v in enumerate(["Paipa", "Cruz de Murcia", 52, 3, "=C8/D8"], 1):
                h.cell(8, c, v)
            h.append(["Total", None, "=SUBTOTAL(109,C2:C8)", "=SUBTOTAL(109,D2:D8)", "=C9/D9"])
            for c in "ABC":
                for f in range(2, 5):
                    w["Municipios"][f"{c}{f}"] = str(w["Municipios"][f"{c}{f}"].value).replace("$7", "$8")

        r, salio = revisar(editar(self.con_tabla_de_totales(), antes_del_total), self.con_tabla_de_totales())
        self.assertEqual([], r["graves"] + r["problemas"] + r["avisos"])
        self.assertEqual(["A1:E9", "A1:E8", "A1:E8", "C2:C8"], self.rangos_de_la_tabla(salio))

        # Debajo del total no se puede extender: la fila nueva quedaría como total.
        r, salio = revisar(editar(self.con_tabla_de_totales(), lambda w: w["Sedes"].append(["Paipa", "Cruz de Murcia", 52, 3, "=C9/D9"])), self.con_tabla_de_totales())
        self.assertIn("la tabla TablaSedes tiene su propia fila de totales y ya no es la última", str(r["avisos"]))
        self.assertEqual(["A1:E8", "A1:E7"], self.rangos_de_la_tabla(salio)[:2])

    def test_una_tabla_hecha_con_openpyxl_no_filtra_su_total(self) -> None:
        def tabla(w) -> None:
            w["Sedes"].append(["Total", None, "=SUM(C2:C7)", "=SUM(D2:D7)", "=C8/D8"])
            w["Sedes"].tables["TablaSedes"].ref = "A1:E8"
            w["Sedes"].tables["TablaSedes"].autoFilter = AutoFilter(ref="A1:E8")
            w["Sedes"].tables["TablaSedes"].totalsRowCount = 1

        _, salio = revisar(editar(inventario(), tabla))
        self.assertEqual(["A1:E8", "A1:E7"], self.rangos_de_la_tabla(salio))

    def test_lo_ordenado_llega_a_la_fila_nueva(self) -> None:
        def ordenado(w) -> None:
            del w["Sedes"].tables["TablaSedes"]
            w["Sedes"].auto_filter.ref = "A1:E7"
            w["Sedes"].auto_filter.add_sort_condition("C2:C7")

        original = editar(inventario(), ordenado)
        _, salio = revisar(editar(original, lambda w: w["Sedes"].append(["Paipa", "Cruz de Murcia", 52, 3, "=C8/D8"])), original)
        filtro = openpyxl.load_workbook(io.BytesIO(salio))["Sedes"].auto_filter
        self.assertEqual(("A1:E8", "C2:C8"), (filtro.ref, filtro.sortState.sortCondition[0].ref))

    def test_quitar_una_columna_con_su_total_se_avisa(self) -> None:
        def sin_docentes(w) -> None:
            w["Sedes"].delete_cols(4, 2)
            del w["Sedes"].tables["TablaSedes"]

        self.aviso("ya no están estas columnas del original, y no comparé sus fórmulas: «Docentes», «Por docente».", editar(inventario(), sin_docentes), inventario())

    def test_cambiar_el_orden_el_signo_o_repetir_se_avisa(self) -> None:
        con_resta = editar(obra(), lambda w: w["Resumen"].__setitem__("E1", "=Presupuesto!E22-Presupuesto!E19"))
        self.aviso("ahora tiene =Presupuesto!E19-Presupuesto!E22", editar(con_resta, lambda w: w["Resumen"].__setitem__("E1", "=Presupuesto!E19-Presupuesto!E22")), con_resta)
        self.aviso("ahora tiene =SUM(E5:E7,E6)", editar(obra(), lambda w: w["Presupuesto"].__setitem__("E8", "=SUM(E5:E7,E6)")), obra())
        # Sumar en otro orden da lo mismo.
        self.limpio(editar(obra(), lambda w: w["Presupuesto"].__setitem__("E19", "=E17+E8+E12")), obra())

    def test_notas_y_totales_bajo_la_tabla_no_son_filas_nuevas(self) -> None:
        self.limpio(editar(inventario(), lambda w: w["Sedes"].__setitem__("A8", "Fuente: SIMAT, corte de noviembre")), inventario())
        self.limpio(editar(inventario(), lambda w: w["Sedes"].append(["Total", None, "=SUM(C2:C7)", "=SUM(D2:D7)", "=C8/D8"])), inventario())

    def test_lo_que_no_pudo_comparar_se_dice(self) -> None:
        self.aviso("«Costo directo», «AIU», «IVA sobre utilidad» y 1 más, hasta «VALOR DEL PROYECTO»", editar(obra(), lambda w: w["Presupuesto"].delete_rows(18, 5) or w["Resumen"].delete_rows(6) or w.defined_names.pop("VALOR") and None or w.defined_names.add(DefinedName("VALOR", attr_text="Presupuesto!$E$17"))), obra())

        def indirecta(w) -> None:
            w["Resumen"]["D1"], w["Resumen"]["D2"] = "Directo", '=INDIRECT("Presupuesto!E5")'

        self.aviso("INDIRECTO", obra(CON_OTRO_ITEM, indirecta), obra(extra=indirecta))
        r, _ = revisar(inventario(), b"esto no es un libro")
        self.assertIn("No pude abrir «original 1.xlsx»", r["avisos"][0])

    def test_entre_dos_versiones_compara_con_la_que_salio(self) -> None:
        vieja = obra([(c, n, [(i, a, q + 1, v) for i, a, q, v in items]) for c, n, items in OBRA], lambda w: w["Presupuesto"].__setitem__("E5", "=C5*D5*1.1"))
        r, _ = revisar(editar(obra(), lambda w: w["Presupuesto"].__setitem__("C5", 1)), vieja, obra())
        self.assertEqual(("original 2.xlsx", [], []), (r["original"], r["problemas"], r["avisos"]))

    def test_una_fila_borrada_no_se_esconde_en_una_nota_ni_en_otra_medida(self) -> None:
        lista = lambda *filas: nuevo(lambda h: [h.write_row(f, 0, x) for f, x in enumerate([("Sede", "Cupos", "Observación"), *filas])])
        quedan = [("El Crucero", 212, "Con internet"), ("Runta", 143, "Sin cerca"), ("Pirgua", 61, "Con cerca")]
        self.aviso("ya no están estas filas del original, y no comparé sus fórmulas: «Morcá»", lista(*quedan, ("Florencia", 51, "Morcá")), lista(quedan[0], ("Morcá", 88, "Bien"), *quedan[1:]))
        # Un ítem que se renumera sigue siendo el mismo, y 100 m2 de placa no son 200.
        medidas = lambda *filas: nuevo(lambda h: [h.write_row(f, 0, x) for f, x in enumerate([("Actividad", "Cantidad"), *filas])])
        antes = medidas(("1. Descapote", 5), ("100 m2 de placa", 8), ("2. Cerramiento", 3), ("3. Aseo", 1))
        self.aviso("«100 m2 de placa»", medidas(("1. Descapote", 5), ("2. Cerramiento", 3), ("200 m2 de placa", 9), ("3. Poda", 2), ("4. Aseo", 1)), antes)
        self.limpio(medidas(("1. Descapote", 5), ("100 m2 de placa", 8), ("1.1. Poda", 2), ("3. Cerramiento", 3), ("4. Aseo", 1)), antes)

    def test_un_libro_sin_texto_se_asocia_por_sus_numeros(self) -> None:
        def numeros(nombre: str = "Hoja") -> bytes:
            w = openpyxl.Workbook()
            w.active.title = nombre
            for i in range(1, 8):
                w.active.append([i * 13, i * 7.5, f"=A{i}*B{i}"])
            return guardar(w)

        self.limpio(editar(numeros(), lambda w: w.active.__setitem__("A2", 99)), numeros())
        self.problema("era la fórmula =A2*B2", editar(numeros(), lambda w: w.active.__setitem__("C2", 390)), numeros())
        self.aviso("no tiene texto y no pude saber", numeros("Otra"), numeros())

    def test_dos_hojas_que_solo_cambian_en_una_tilde(self) -> None:
        def sedes(*nombres: str) -> bytes:
            w = openpyxl.Workbook()
            w.remove(w.active)
            for n in nombres:
                h = w.create_sheet(n)
                for fila in (["Sede", "Cupos"], [f"{n} norte", len(n.encode()) * 10], [f"{n} sur", 20], ["Total", "=SUM(B2:B3)" if n == "Bogotá" else "=B2"]):
                    h.append(fila)
            return guardar(w)

        self.limpio(sedes("Bogota", "Bogotá"), sedes("Bogotá", "Bogota"))

    def test_un_libro_nuevo_hecho_con_datos_de_otro_no_es_una_edicion(self) -> None:
        def libro(hoja: str, sedes: list, corrido: int = 0) -> bytes:
            w = openpyxl.Workbook()
            w.active.title = hoja
            for f, fila in enumerate([("Municipio", "Sede", "Estudiantes", "Docentes", "Por docente")[: len(sedes[0])], *sedes], 1 + corrido):
                for c, v in enumerate(fila, 1 + corrido):
                    w.active.cell(f, c, v)
            return de_cero(w)

        # Con pocas de sus filas, o con todas en otra hoja y en otro lugar.
        for nuevo_libro in (libro("Sedes", [s for s in SEDES if s[0] == "Tunja"]), libro("Comparativo", SEDES, 3)):
            r, salio = revisar(nuevo_libro, inventario())
            self.assertIsNone(r["original"])
            self.assertEqual([], r["problemas"] + r["avisos"])
            self.assertTrue(openpyxl.load_workbook(io.BytesIO(salio)).active.sheet_properties.pageSetUpPr.fitToPage)
        # El que lo copia sí se compara: ahí es donde se pierden las fórmulas.
        con_total = editar(inventario(), lambda w: w.remove(w["Municipios"]))
        con_valores = [(*s, round(s[2] / s[3], 2)) for s in SEDES]
        for copia in (libro("Sedes", con_valores), libro("Sedes", con_valores, 2), libro("Sheet1", con_valores)):
            r, _ = revisar(copia, con_total)
            self.assertEqual("original 1.xlsx", r["original"])
            self.assertIn("era la fórmula =C2/D2", r["problemas"][0])

    def test_un_libro_que_se_hizo_de_nuevo_dice_lo_que_perdio(self) -> None:
        def libro(hoja: str, filas: list, titulo: bool = False) -> bytes:
            w = openpyxl.Workbook()
            w.active.title = hoja
            for fila in [["PLACA HUELLA, VERSIÓN FINAL"], *filas] if titulo else filas:
                w.active.append(fila)
            return de_cero(w)

        def solo(*quitar: str) -> bytes:
            return editar(obra(), lambda w: [w.remove(w[n]) for n in quitar])

        con_notas = editar(obra(), lambda w: [w.create_sheet(n).append(["Revisó", "Fecha"]) for n in ("Control", "Bitácora")])
        filas = [list(x) for x in valores(revisar(obra())[1], "Presupuesto").iter_rows(values_only=True)]
        n = sum(str(c.value).startswith("=") for x in openpyxl.load_workbook(io.BytesIO(obra()))["Presupuesto"] for c in x)
        pierde = f"no trae las hojas «Resumen», «Control», «Bitácora» ni las fórmulas de «Presupuesto» (quedan 0 de {n}). Si debía reemplazar"
        r, _ = revisar(libro("Presupuesto", filas), con_notas)
        self.assertEqual((None, 1), (r["original"], len(r["avisos"])))
        self.assertTrue(all("escrito a mano" in x for x in r["problemas"]))
        self.assertIn(pierde, r["avisos"][0])
        # Con otro nombre y un título encima lo delatan sus encabezados.
        r, _ = revisar(libro("Final", filas, True), solo("Resumen"))
        self.assertIn(f"no trae las fórmulas de «Final» (quedan 0 de {n})", r["avisos"][0])
        # Con otros encabezados no se sabe, aunque la hoja o el archivo se llamen igual.
        otros = [["N.º", "Descripción", "Cant.", "Vr. unitario", "Vr. total"] if x[0] == "Ítem" else x for x in filas]
        self.assertEqual([], revisar(libro("Presupuesto", otros), con_notas)[0]["avisos"])
        self.assertEqual([], revisar(libro("Final", otros[3:], True), con_notas, como="Original_1.xlsx")[0]["avisos"])
        # La hoja copiada no tenía fórmulas, pero la que falta sí.
        sedes = [["Municipio", "Sede", "Estudiantes"], *(["Tunja", f"Sede {i}", 40 + i] for i in range(12))]
        w = openpyxl.Workbook()
        w.active.title = "Listado"
        for f in sedes:
            w.active.append(f)
        w.create_sheet("Por municipio").append(["Tunja", "=SUMIF(Listado!A2:A13,A1,Listado!C2:C13)"])
        listado = guardar(w)
        r, _ = revisar(libro("Listado", [[*f, "Sí"] for f in sedes]), listado)
        self.assertIn("no trae la hoja «Por municipio». Si debía reemplazar", "".join(r["avisos"]))
        # Unas cuantas filas, otra tabla con esos datos o un informe que los cita no vienen a reemplazarlo.
        for otro in (libro("Cubierta", filas[2:3] + filas[10:15]), libro("Sin cubierta", filas[:13]), libro("Cantidades", [[x[1], x[2]] for x in filas[2:]]), libro("Informe", [["Actividad", "Responsable"], *([x[1], "Interventoría"] for x in filas[3:] if x[1])])):
            self.assertEqual([], revisar(otro, con_notas)[0]["avisos"])

    def test_un_libro_nuevo_no_es_el_original_porque_una_hoja_se_llame_igual(self) -> None:
        def libro(cero: bool, **hojas: list) -> bytes:
            w = openpyxl.Workbook()
            w.remove(w.active)
            for nombre, filas in hojas.items():
                h = w.create_sheet(nombre.replace("_", " "))
                for fila in filas:
                    h.append(fila)
            return de_cero(w) if cero else guardar(w)

        obras = [["Obra", "Inicio", "Semanas"], ["Cerramiento", 1, 2], ["Zapatas", 2, 5], ["Columnas", 6, 4], ["Cubierta", 10, 3]]
        personas = [[f"Persona {c}{i}", f"Vereda {c}"] for c in "ABC" for i in range(20)]
        listas = {f"Jornada_{k + 1}": [["Asistente", "Vereda"], *personas[20 * k : 20 * k + 20], ["Asistentes", "=COUNTA(A2:A21)"]] for k in range(3)}
        # La misma hoja con las semanas al lado, un libro que solo trae unas sedes y unas columnas, y tres listas en una, con o sin su cuenta.
        self.limpio(libro(True, Obras=[["CRONOGRAMA"], [*obras[0], *range(1, 6)], *([*x, *range(5)] for x in obras[1:])]), libro(False, Obras=obras, Convenciones=[["X", "En ejecución"]]))
        self.limpio(libro(True, Sedes=[[*s[:3], ""] for s in [("Municipio", "Sede", "Estudiantes"), *SEDES[:5]]], Reparto=[["Municipio", "Tabletas"], ["Tunja", 31]]), inventario())
        for cuantas, cuenta in ((3, None), (3, -1), (2, None)):
            junta = libro(True, Consolidado=[["Asistente", "Vereda", "Jornada"], *([*p, i // 20 + 1] for i, p in enumerate(personas[: 20 * cuantas]))])
            self.limpio(junta, libro(False, **{n: x[:cuenta] for n, x in [*listas.items()][:cuantas]}))

    def test_un_rotulo_con_el_porcentaje_de_antes(self) -> None:
        def presupuesto() -> bytes:
            w = openpyxl.Workbook()
            h = w.active
            h.title = "Obra"
            for fila in (["Concepto", "Base", "Valor"], ["Excavación", 100, 900000], ["Administración (22%)", None, "=C2*Datos!B1"], ["Imprevistos 3,5 %", 0.035, "=C2*B4"], ["Utilidad (5 %)", None, "=C2*5%"], ["Acta 1 (25 %)", None, "=C2*0.3"], ["Concreto al 60 % de humedad", None, "=C2*Datos!B2"]):
                h.append(fila)
            w.create_sheet("Datos").append(["Administración", 0.22])
            w["Datos"].append(["Otro", 0.19])
            return guardar(w)

        def dice(**cambios: object) -> list[str]:
            def cambiar(w) -> None:
                for lugar, v in cambios.items():
                    w["Datos" if lugar.startswith("D_") else "Obra"][lugar.removeprefix("D_")] = v
            return [x for x in revisar(editar(presupuesto(), cambiar), presupuesto())[0]["problemas"] if "Cambia el texto" in x]

        self.assertEqual(["Obra!A3 dice «Administración (22%)», pero la cuenta de C3 ya no usa 22 %, sino 18 %. Cambia el texto."], dice(D_B1=0.18))
        self.assertEqual(["Obra!A4 dice «Imprevistos 3,5 %», pero la cuenta de C4 ya no usa 3,5 %, sino 2 %. Cambia el texto."], dice(B4=0.02))
        self.assertEqual(["Obra!A5 dice «Utilidad (5 %)», pero la cuenta de C5 ya no usa 5 %, sino 7 %. Cambia el texto."], dice(C5="=C2*7%"))
        # Con el rótulo cambiado, con otro dato de la fila, o si el porcentaje del texto nunca fue el de la cuenta.
        for cambios in ({"D_B1": 0.18, "A3": "Administración (18%)"}, {"D_B1": 0.18, "A3": "Administración"}, {"C2": 950000}, {"D_B2": 0.05}, {"C6": "=C2*0.4"}):
            self.assertEqual([], dice(**cambios))

    def test_un_original_sin_fecha_se_reconoce_por_sus_colores(self) -> None:
        # Como los que exporta Google: sin propiedades y con su propio tema.
        b = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(obra())) as a, zipfile.ZipFile(b, "w") as z:
            for i in a.infolist():
                if not i.filename.startswith("docProps/"):
                    z.writestr(i, re.sub(rb"<(?:Override|Relationship) [^>]*docProps/[^>]*>", b"", a.read(i)).replace(b'name="Office Theme"', b'name="Sheets"'))
        google = b.getvalue()

        def aparte(w) -> None:
            w.remove(w["Resumen"])
            w["Presupuesto"].title = "Precios"
            w["Precios"].insert_rows(1, 2)

        self.assertEqual("original 1.xlsx", revisar(editar(google, aparte), google)[0]["original"])
        self.assertIsNone(revisar(editar(obra(), aparte), google)[0]["original"])

    def test_quitar_un_capitulo_y_renumerar(self) -> None:
        def por_numero(w) -> None:
            n = 0
            for (celda,) in w["Presupuesto"].iter_rows(min_col=2, max_col=2):
                if str(celda.value).startswith("Subtotal"):
                    n += 1
                    celda.value = f"Subtotal capítulo {n}"

        def con_letras(w) -> None:
            por_numero(w)
            # La última actividad se llama igual en todos los capítulos.
            for _, nombre, _, _, total in w["Presupuesto"].iter_rows(min_row=5):
                if str(total.value).startswith("=SUM(E"):
                    nombre.offset(-1).value = "Retiro de sobrantes"
            for (celda,) in w["Presupuesto"].iter_rows(min_row=4, max_col=1):
                if celda.value:
                    celda.value = f"{'ABC'[int(celda.value[0]) - 1]}{celda.value[1:]}"

        def en_la_misma_celda(w) -> None:
            for item, nombre in w["Presupuesto"].iter_rows(min_row=4, max_col=2):
                if item.value:
                    nombre.value, item.value = f"{item.value}. {nombre.value}", None

        for quitado in (0, 1):
            quedan = [(c, n, [(f"{c}.{j}", a, q + 5 * (j == 1), v) for j, (_, a, q, v) in enumerate(items, 1)]) for c, (_, n, items) in zip("12", [x for i, x in enumerate(OBRA) if i != quitado])]
            _, nombre, items = OBRA[quitado]
            for rotulos in (None, por_numero, con_letras, en_la_misma_celda):
                with self.subTest(nombre, rotulos=rotulos):
                    r, _ = revisar(obra(quedan, rotulos), obra(extra=rotulos))
                    self.assertEqual([], r["graves"] + r["problemas"])
                    perdidas = [a for a in r["avisos"] if "Presupuesto" in a and "ya no están" in a]
                    self.assertEqual(1, len(perdidas), r)
                    self.assertRegex(perdidas[0], f"«(.. )?{nombre.upper()}», «(.... )?{items[0][1]}», .* y {len(items) - 1} más, hasta «Subtotal")

    def test_una_fila_que_sigue_ahi_no_se_perdio(self) -> None:
        # Dos filas iguales que cambian a la vez de lugar y de datos: no se sabe cuál es cuál.
        doble = [(c, n, [*items, ("1.4", "Acarreo", 10, 500), ("1.5", "Acarreo", 20, 700)] if c == "1" else items) for c, n, items in OBRA]
        otra = [(c, n, [("1.0", "Acarreo", 30, 900), *items] if c == "1" else [*items, ("3.9", "Acarreo", 40, 950)] if c == "3" else items) for c, n, items in OBRA]
        r, _ = revisar(obra(otra), obra(doble))
        self.assertFalse(any("ya no están" in a for a in r["avisos"]), r)
        self.assertTrue(any("no supe a cuáles filas del original corresponden estas, y no comparé sus fórmulas: «Acarreo», «Acarreo»." in a for a in r["avisos"]), r)


class Rangos(Base):
    def listado(self, fin: int = 7, inicio: int = 2, extra=None) -> bytes:
        w = openpyxl.Workbook()
        h = w.active
        h.title = "Detalle"
        h.append(["Sede", "Municipio", "Equipos"])
        for s in SEDES:
            h.append([s[1], s[0], s[3]])
        r = w.create_sheet("Resumen")
        r["A1"], r["B1"] = "Equipos", f"=SUM(Detalle!C{inicio}:C{fin})"
        r["A2"], r["B2"] = "En Tunja", f'=COUNTIF(Detalle!B{inicio}:B{fin},"Tunja")'
        if extra:
            extra(w)
        return guardar(w)

    def test_rango_que_deja_por_fuera_una_fila(self) -> None:
        r = self.problema("Resumen!B1 («Equipos») es =SUM(Detalle!C2:C6) y deja por fuera la fila 7 de «Detalle» («El Rosal»)", self.listado(fin=6))
        self.assertIn("Pasa igual en 1 más, hasta B2", r["problemas"][0])
        self.problema("deja por fuera la fila 2 de «Detalle»", self.listado(inicio=3))

    def test_el_que_ya_venia_corto_se_avisa(self) -> None:
        corto = self.listado(fin=6)
        self.aviso("Ya venía en el original: Resumen!B1", editar(corto, lambda w: w["Detalle"].__setitem__("C2", 12)), corto)
        # Si además se queda por fuera una fila nueva, ya no es lo que venía.
        r, _ = revisar(editar(self.listado(), lambda w: w["Detalle"].append(["Otra", "Tunja", 3])), self.listado())
        self.assertEqual(1, len(r["problemas"]))

    def test_rangos_buenos_de_otras_formas(self) -> None:
        def acumulado(w) -> None:
            h = w["Detalle"]
            h["D1"], h["E1"] = "Acumulado", "Media móvil"
            for f in range(2, 8):
                h.cell(f, 4, f"=SUM(C$2:C{f})")
            for f in range(3, 7):
                h.cell(f, 5, f"=AVERAGE(C{f - 1}:C{f + 1})")

        def por_municipio(w) -> None:
            for i, (m, a, b) in enumerate((("Sogamoso", 2, 3), ("Tunja", 4, 5), ("Paipa", 6, 7)), 5):
                w["Resumen"].append([m, f"=SUM(Detalle!C{a}:C{b})"])

        def al_pie(w) -> None:
            h = w["Detalle"]
            h.append(["Total", None, "=SUM(C2:C7)"])
            h.append(["Promedio", None, "=AVERAGE(C2:C7)"])
            h.append(["Repuestos", "(10 %)", "=SUM(C2:C7)*0.1"])

        def anos(w) -> None:
            h = w.create_sheet("Años")
            for fila in (["Sede", 2025, 2026], ["Runta", 3, 4], ["Pirgua", 5, 6], ["Suma", "=SUM(B2:B3)", "=SUM(C2:C3)"]):
                h.append(fila)

        def nota(w) -> None:
            w["Detalle"]["B8"] = "Corte: 30 de noviembre"

        def las_primeras(w) -> None:
            w["Resumen"].append(["Equipos de las 4 sedes priorizadas", "=SUM(Detalle!C2:C5)"])

        for extra in (None, acumulado, por_municipio, al_pie, anos, nota, las_primeras):
            with self.subTest(getattr(extra, "__name__", "solo el listado")):
                self.limpio(self.listado(extra=extra))
        with self.subTest("más allá de los datos"):
            self.limpio(self.listado(fin=200))


class SumasYColumnas(Base):
    def test_un_total_que_suma_tambien_el_subtotal(self) -> None:
        def doble(w) -> None:
            w["Presupuesto"]["E19"] = "=SUM(E4:E17)"

        dice = "Presupuesto!E19 («Costo directo») es =SUM(E4:E17) y suma dos veces las filas 5 a 7: incluye también su subtotal, E8 («Subtotal Preliminares»)"
        self.problema(dice, obra(extra=doble))
        r, _ = revisar(editar(obra(extra=doble), lambda w: w["Presupuesto"].__setitem__("C5", 1)), obra(extra=doble))
        self.assertEqual(([], True), (r["problemas"], any(f"Ya venía en el original: {dice}" in a for a in r["avisos"])))

    def test_otras_formas_de_sumar_con_subtotales(self) -> None:
        for formula in ("=SUM(E4:E17)/2", "=SUBTOTAL(9,E5:E7)+E12+E17", "=SUM(E8,E12,E17)", "=MAX(E4:E17)", "=SUM(C5:C7)"):
            with self.subTest(formula):
                self.limpio(obra(extra=lambda w: w["Presupuesto"].__setitem__("E19", formula)))

    def columna(self, cambio=None) -> bytes:
        w = openpyxl.Workbook()
        w.active.title = "Nómina"
        w.active.append(["Cargo", "Meses", "Honorarios", "Total"])
        for f, cargo in enumerate(("Directora", "Residente", "Topógrafa", "Inspector", "Almacenista", "Auxiliar", "Conductora"), 2):
            w.active.append([cargo, f + 3, f * 900000, f"=B{f}*C{f}"])
        if cambio:
            w.active[cambio[0]] = cambio[1]
        w.create_sheet("Tarifas")["B9"] = 7
        return guardar(w)

    def test_un_numero_escrito_como_texto_no_suma(self) -> None:
        def sedes(**cambios: object) -> bytes:
            w = openpyxl.load_workbook(io.BytesIO(inventario()))
            w["Sedes"].append(["Total", None, "=SUM(C2:C7)", "=SUBTOTAL(9,D2:D7)", "=C8/D8"])
            w["Sedes"]["G8"] = "=SUBTOTAL(103,A2:G7)"
            for lugar, v in cambios.items():
                w["Sedes"][lugar] = v
            return guardar(w)

        dice = "Sedes!C8 («Total») es =SUM(C2:C7) y no cuenta C3 («Morcá»), que es el texto «1.204» y no un número."
        self.problema(f"{dice} Escríbelo como número. Pasa igual en 2 más, hasta C6.", sedes(C3="1.204", C4="87", C6="$ 3.500"))
        self.problema("es =SUBTOTAL(9,D2:D7) y no cuenta D4", sedes(D4="6"))
        self.aviso(f"Ya venía en el original: {dice}", editar(sedes(C3="1.204"), lambda w: w["Sedes"].__setitem__("B2", "El Alto")), sedes(C3="1.204"))
        # También lo que suma por municipio y lo que multiplica antes de sumar.
        for formula, dice in (
            ('=SUMIFS(C2:C7,A2:A7,"Tunja")', "no cuenta C4"), ('=SUMIF(A2:A7,"Tunja",C2:C7)', "no cuenta C4"), ('=ROUND(AVERAGEIFS(C2:C7,A2:A7,"Tunja"),1)', "no cuenta C4"), ("=SUMPRODUCT(C2:C7,D2:D7)", "no cuenta C4"),
            ("=SUMPRODUCT(C2:C7*D2:D7)", "usa C4"), ('=SUMPRODUCT((A2:A7="Tunja")*(C2:C7))', "usa C4"),
        ):
            with self.subTest(formula):
                self.problema(f"H2 («El Crucero») es {formula} y {dice} («Runta»), que es el texto «1.430»", editar(inventario(), lambda w: [w["Sedes"].__setitem__("C4", "1.430"), w["Sedes"].__setitem__("H2", formula)]))
        for cifra in ("COP 3.500.000", "1'200.000", "1 200 000", "$1.200", "(1.200)"[1:-1], "85 %"):
            self.problema(f"que es el texto «{cifra}»", sedes(F4=cifra, F8="=SUM(F2:F7)"))
        # En una fila que se agrega es nuevo, aunque el original ya trajera otros.
        r, _ = revisar(editar(sedes(C3="1.204"), lambda w: w["Sedes"].__setitem__("C5", "61")), sedes(C3="1.204"))
        self.assertEqual((1, 2), (len(r["problemas"]), len(r["avisos"])))
        self.assertIn("Ya venía en el original: Sedes!E3", r["avisos"][1])
        # Un código, una nota o un año dentro de lo que se suma no son una cifra perdida.
        self.limpio(sedes(G2="063001052445", G3="Pendiente", G4="2026", G5="3-4", H9="=SUM(G2:G7)", I9="=COUNTIF(G2:G7,G4)"))
        self.limpio(sedes(F4="12"))
        # Ni el ítem, el código o el teléfono cuando el rango los coge de paso, ni un criterio.
        self.limpio(nuevo(lambda h: [h.write_row(0, 0, ["Ítem", "Código DANE", "Teléfono", "No.", "Valor", "Estrato"]), *(h.write_row(f, 0, [f"1.{f}", f"21500016238{f}", f"310555123{f}", str(f), f * 7, str(f % 3 + 1)]) for f in range(1, 5)), h.write_formula("G1", "=SUM(A2:E5)", None, 70), h.write_formula("G2", '=SUMIFS(E2:E5,F2:F5,"2")', None, 35), h.write_formula("G3", '=SUMPRODUCT((F2:F5="2")*E2:E5)', None, 35)]))

    def test_una_cuenta_entre_celdas_con_un_numero_en_texto(self) -> None:
        def rutas(litros: object, formula: str, otra: object = 6) -> bytes:
            filas = [("Ruta", "Litros", "Viajes", "Por viaje"), ("El Tablazo", 840, 7), ("La Ceja", litros, otra), ("San José", 455, 5)]
            return nuevo(lambda h: [h.write_row(f, 0, x) for f, x in enumerate(filas)] + [h.write_formula("D3", formula)])

        miles = 'IF(ISNUMBER(B3),B3,VALUE(SUBSTITUTE(B3,".","")))'
        decimal = 'IF(ISNUMBER(B3),B3,_xlfn.NUMBERVALUE(B3,",","."))'
        for litros, formula, sirve in (
            ("1.320", "=ROUND(B3/C3,1)", f"=ROUND({miles}/C3,1)"), ("1.320", '=IF($B3/C3>200,"Sí","No")', f'=IF({miles.replace("B3", "$B3")}/C3>200,"Sí","No")'), ("12,5", "=B3*C3+B33", f"={decimal}*C3+B33"),
            ("0.750", "=B3-C3", '=IF(ISNUMBER(B3),B3,_xlfn.NUMBERVALUE(B3,".",","))-C3'), ("$ 4.000", "=C3+Cuentas!B3", '=C3+IF(ISNUMBER(Cuentas!B3),Cuentas!B3,VALUE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(Cuentas!B3,"$","")," ",""),".","")))'),
            ("14", "=IF(B3>30,1,0)", f"=IF({miles}>30,1,0)"),
        ):
            with self.subTest(litros, formula=formula):
                r, _ = revisar(rutas(litros, formula))
                self.assertTrue(any(f"Cuentas!D3 («La Ceja») es {formula} y usa" in x for x in r["problemas"]), r["problemas"])
                self.assertTrue(any(f"Usa {sirve} y la misma forma" in x for x in r["problemas"]), r["problemas"])
                # La que propone da lo que debe y no se vuelve a señalar.
                self.limpio(rutas(litros, sirve))
        # Convertir una celda no arregla la otra.
        self.problema("usa C3, que es el texto «1.005»", rutas("1.320", '=VALUE(SUBSTITUTE(B3,".",""))/C3', "1.005"))
        # Lo que se lee igual en todas partes, lo ya convertido, lo que no opera con la celda y un código que se busca.
        for litros, formula in (("14", "=B3/C3"), ("85 %", "=B3*C3"), ("1.320", '=VALUE(SUBSTITUTE(B3,".",""))/C3'), ("1.320", "=IF(ISTEXT(B3),0,B3/C3)"), ("1.320", "=B3"), ("1.320", '=B3&" litros"'), ("1.320", '=IF(B3="1.320",C3,0)'), ("Sin dato", "=IF(C3>5,C3*2,0)")):
            with self.subTest(litros, formula=formula):
                self.limpio(rutas(litros, formula))

    def test_una_fila_con_cuentas_que_no_dice_que_es(self) -> None:
        def frentes(*filas: tuple, **mas: str) -> bytes:
            return nuevo(lambda h: [*(h.write_row(f, 0, x) for f, x in enumerate([("Frente", "Jornales", "Costo"), ("Vía", 30, 2700000), ("Muros", 18, 1710000), *filas], 2)), *(h.write_formula(lugar, x) for lugar, x in mas.items())])

        self.problema("En la hoja «Cuentas», la fila 7 no tiene nombre y suma la 6, que se llama «Total». ¿El nombre quedó una fila arriba?", frentes(("Total", 9, 800000), B7="=SUM(B4:B6)", C7="=SUM(C4:C6)"))
        # El IVA sí es de la fila de encima: el que falta es el nombre de esta.
        self.problema("la fila 7 no tiene nombre y resume otras con =SUM(C4:C6) en C7", frentes(("IVA", "", 837900), C7="=SUM(C4:C6)"))
        self.problema("la fila 7 no tiene nombre y resume otras con =C6*1.19 en C7", frentes(("Total", "", 4410000), C7="=C6*1.19"))
        sin_nombre = frentes(B6="=SUM(B4:B5)", C6="=SUM(C4:C5)")
        r = self.problema("la fila 6 no tiene nombre y resume otras con =SUM(B4:B5) en B6. Ponle nombre en A6.", sin_nombre)
        self.assertEqual(1, len(r["problemas"]))
        # Si venía así en el original, no se devuelve. En una hoja que Hugo agrega, sí.
        self.limpio(editar(sin_nombre, lambda w: w["Cuentas"].__setitem__("B4", 33)), sin_nombre)

        def otra_hoja(w) -> None:
            for fila in (["Mes", "Pago"], ["Enero", 10], ["Febrero", 20], [None, "=SUM(B2:B3)"]):
                (w["Pagos"] if "Pagos" in w.sheetnames else w.create_sheet("Pagos")).append(fila)

        r = self.problema("En la hoja «Pagos», la fila 4 no tiene nombre", editar(sin_nombre, otra_hoja), sin_nombre)
        self.assertEqual(1, len(r["problemas"]))
        # Con nombre, con un nombre que sale de una fórmula, las filas listas para llenar y una tabla de solo cifras.
        self.limpio(frentes(("Total",), B6="=SUM(B4:B5)", C6="=SUM(C4:C5)"))
        self.limpio(frentes(A6='="Total "&2', B6="=SUM(B4:B5)", C6="=SUM(C4:C5)"))
        self.limpio(frentes((None, 7, 90000), D4="=B4", D5="=D4+B5", D6="=D5+B6"))
        # Un dato al que le falta el nombre no es un resumen.
        self.limpio(frentes((None, 7, 90000), D5="=B5*2", D6="=C6/B6"))
        self.limpio(nuevo(lambda h: [*(h.write_row(f, 0, [f, f * 7]) for f in range(4)), h.write_formula("B5", "=SUM(B1:B4)")]))

    def test_la_tarifa_del_iva_dividida_o_multiplicada_de_mas(self) -> None:
        def compra(titulo: str, *iva: tuple, formato: str = "0%") -> bytes:
            w = openpyxl.Workbook()
            for fila in (["Insumo", "Costo", titulo], *([f"Insumo {i}", i * 4100, v] for i, v in enumerate(iva, 1))):
                w.active.append(fila)
            for (celda,) in w.active.iter_rows(min_row=2, min_col=3, max_col=3):
                celda.number_format = formato
            return guardar(w)

        r = self.problema("Sheet!C3 («Insumo 2») es 0,0019 en la columna «IVA»: eso es 0,19 %, y la tarifa es 19 %. Va 0,19 con formato de porcentaje. Pasa igual en 1 más, hasta C5.", compra("IVA", 0, 0.0019, "Excluido", 0.0005))
        self.assertEqual(1, len(r["problemas"]))
        self.problema("es 5 en la columna «Tarifa IVA»: eso es 500 %, y la tarifa es 5 %. Va 0,05", compra("Tarifa IVA", 0.19, 5))
        self.problema("es 0,0019 en la columna «% de IVA»", compra("% de IVA", 0.0019, formato="0.00"))
        mala = compra("IVA (%)", 0.19, 0.0019)
        self.aviso("Ya venía en el original: Sheet!C3", editar(mala, lambda w: w.active.__setitem__("B2", 5000)), mala)
        # La tarifa bien escrita de las tres formas, el IVA en pesos y otra columna con esa cifra.
        for bien in (compra("IVA", 0.19, 0, 0.05), compra("IVA %", 19, 5, 0, formato="General"), compra("IVA", 19, 5, formato='0"%"'), compra("IVA", 779, 19, 1558, formato="#,##0"), compra("IVA incluido en el costo", 0.0019), compra("Desperdicio", 0.0019, 19)):
            self.limpio(bien)

    def test_un_titulo_cambiado_no_es_una_fila_perdida(self) -> None:
        def plan(*encima: str) -> bytes:
            return nuevo(lambda h: [*(h.write(f, 0, x) for f, x in enumerate(encima)), *(h.write_row(f, 0, x) for f, x in enumerate([("Meta", "Valor"), ("Aulas", 8), ("Baños", 3), ("Cocina", 1)], len(encima) + 1))])

        nota = "Los valores salen de la visita de noviembre y no incluyen las obras que la alcaldía ya contrató con otros recursos."
        original = plan("PLAN DE OBRAS. SEDE EL ROSARIO")
        self.limpio(plan("Obras por meta", "Corte: enero de 2027"), original)
        # Si no hay otro en su lugar, o si es una nota larga, sí se perdió.
        self.aviso("ya no están estas filas del original, y no comparé sus fórmulas: «PLAN DE OBRAS. SEDE EL ROSARIO»", plan(), original)
        self.aviso("«Los valores salen de la visita", plan("Obras por meta", "Corte: enero de 2027", "Sede El Rosario"), plan("PLAN DE OBRAS", nota))

    def test_una_columna_escrita_a_mano_que_sale_de_otras_dos(self) -> None:
        sedes = [*SEDES, ("Duitama", "San Lorenzo", 31, 1), ("Duitama", "Tocogua", 118, 7), ("Duitama", "Higueras", 45, 8)]

        def con(titulo: str, cuenta, hasta: int = 9):
            def poner(w) -> None:
                w["Sedes"]["F1"] = titulo
                for f, s in enumerate(sedes[:hasta], 2):
                    w["Sedes"].cell(f, 6, cuenta(*s[2:]))

            return poner

        original = inventario(sedes)
        r = self.problema("Sedes!F2 («El Crucero») es 23,6 escrito a mano, como las demás de «Alumnos por profe». En cada fila da lo mismo que C2/D2, y no cambia", editar(original, con("Alumnos por profe", lambda a, d: round(a / d, 1))), original)
        self.assertEqual(1, len(r["problemas"]))
        self.problema("da lo mismo que C2+D2", editar(original, con("Personas", lambda a, d: a + d)), original)
        # También en un libro nuevo, si el resultado va después de sus datos, y aunque falte un dato.
        propio = [("Ítem", "Cantidad", "Precio", "Total"), *((f"Ítem {i}", i * 3 + 2, i * 1750, (i * 3 + 2) * i * 1750) for i in range(1, 8)), ("Ítem 8", None, 900, 4500)]
        self.problema("Cuentas!D2 («Ítem 1») es 8.750 escrito a mano, como las demás de «Total». En cada fila da lo mismo que B2*C2", nuevo(lambda h: [h.write_row(f, 0, x) for f, x in enumerate(propio)]))
        # Un precio nuevo siempre cuadra con el total que se calcula con él.
        self.limpio(editar(original, lambda w: [con("Precio del kit", lambda a, d: a * 130 % 971 + 1000)(w), w["Sedes"].__setitem__("G1", "Costo"), *(w["Sedes"].__setitem__(f"G{f}", f"=C{f}*F{f}") for f in range(2, 11))]), original)
        # Lo que ya venía así, un dato que no sale de otros, pocas filas, o uno que no cuadra en todas.
        ya = editar(original, con("Personas", lambda a, d: a + d))
        self.limpio(editar(ya, lambda w: w["Sedes"].__setitem__("B2", "El Alto")), ya)
        for titulo, cuenta, hasta in (("Kits", lambda a, d: a * 7 % 31, 9), ("Personas", lambda a, d: a + d, 4), ("Aulas", lambda a, d: 1, 9), ("Cupos", lambda a, d: a + d if d != 8 else 90, 9), ("Matrícula", lambda a, d: a, 9)):
            with self.subTest(titulo):
                self.limpio(editar(original, con(titulo, cuenta, hasta)), original)

    def test_la_que_no_sigue_a_su_columna(self) -> None:
        for valor, es in (("=B5*C4", "es =B5*C4 y"), (31500000, "es 31.500.000 escrito a mano y")):
            with self.subTest(es):
                self.problema(f"Nómina!D5 («Inspector») {es} no sigue a sus vecinas, como =B4*C4", self.columna(("D5", valor)))
                venia = self.columna(("D5", valor))
                self.aviso("Ya venía en el original: Nómina!D5", editar(venia, lambda w: w.active.__setitem__("B2", 11)), venia)

    def test_columnas_normales_con_formulas_distintas(self) -> None:
        def otras(w) -> None:
            h = w.active
            h["E1"], h["F1"], h["E2"], h["F2"] = "Acumulado", "Peso", "=D2", "=D2/SUM(D$2:D$8)"
            for f in range(3, 9):
                h.cell(f, 5, f"=E{f - 1}+D{f}"), h.cell(f, 6, f"=D{f}/SUM(D$2:D$8)")
            h.append(["Total", None, None, "=SUM(D2:D8)", None, "=SUM(F2:F8)"])

        self.limpio(editar(self.columna(), otras))
        # En una hoja que hizo el script, otra cuenta es a propósito: la última cuota, una cita a otra hoja o un mes sin pagos.
        # En una que ya venía, sí se dice.
        for valor in ("=C5*12-SUM(D2:D4)", "=Tarifas!B9", "=ROUND(B5*C5,0)", 0):
            def aparte(w) -> None:
                for f in range(2, 9):
                    w["Nómina"].cell(f, 5, f"=D{f}*2")
                w["Nómina"]["E5"] = valor

            with self.subTest(valor):
                self.limpio(self.columna(("D5", valor)))
                self.problema("Nómina!E5 («Inspector»)", editar(self.columna(), aparte), self.columna())
        # La última puede ser distinta a propósito, y un bloque corto no dice cuál es la regla.
        self.limpio(self.columna(("D8", "=B8*C8+162000")))
        self.limpio(obra())

    def test_muchos_casos_dicen_el_primero_y_el_ultimo(self) -> None:
        r, _ = revisar(nuevo(lambda h: [h.write_formula(f, 0, f"=B{f + 1}/0", None, 1) for f in range(30)]))
        self.assertEqual(["Cuentas!A1 es =B1/0 y da #DIV/0!. Pasa igual en 29 más, hasta A30."], r["graves"])


class OtrosControles(Base):
    def sedes(self, titulo: str, codigos: list[str]) -> bytes:
        w = openpyxl.Workbook()
        w.active.append([titulo, "Sede"])
        for i, c in enumerate(codigos):
            w.active.append([c, f"Sede {i}"])
        return guardar(w)

    def test_el_dane_de_la_institucion_no_va_como_el_de_la_sede(self) -> None:
        repetidos = ["115759000011", "115759000011", "115001000020"]
        self.problema("repite 115759000011 en 2 sedes distintas", self.sedes("Código DANE", repetidos))
        self.aviso("Ya venía en el original", editar(self.sedes("Código DANE", repetidos), lambda w: w.active.__setitem__("C1", "Visitada")), self.sedes("Código DANE", repetidos))

    def test_el_dane_del_municipio_si_se_repite(self) -> None:
        for titulo in ("DANE municipio", "Código DANE del municipio", "DANE departamento", "Código DANE de la institución"):
            self.limpio(self.sedes(titulo, ["15759", "15759", "15001"]))

    def test_las_piezas_que_se_pierden(self) -> None:
        b = io.BytesIO()
        w = xlsxwriter.Workbook(b)
        w.set_properties({"created": CREADO})
        h = w.add_worksheet("Formato")
        for i, fila in enumerate((["Requisito", "Ene", "Feb", "Mar"], ["Visitas", 3, 5, 8], ["Actas firmadas", 1, 2, 2], ["Equipos", 4, 4, 9])):
            h.write_row(i, 0, fila)
        h.insert_textbox("F2", "Excluye predios sin acta")
        h.add_sparkline("E2", {"range": "Formato!B2:D2"})
        w.close()
        original = b.getvalue()
        r = self.aviso("1 cuadro de texto o forma, 1 minigráfico", editar(original, lambda w: w.active.__setitem__("B2", 6)), original)
        self.assertEqual(1, len(r["avisos"]))
        with_macros = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(obra())) as a, zipfile.ZipFile(with_macros, "w") as z:
            for i in a.infolist():
                z.writestr(i, a.read(i))
            z.writestr("xl/vbaProject.bin", b"inerte")
        self.aviso("El original tiene macros", editar(obra(), lambda w: w["Presupuesto"].__setitem__("C5", 1)), with_macros.getvalue())

    def test_un_libro_danado_o_que_no_alcanza_se_dice(self) -> None:
        r, _ = revisar(b"PK\x03\x04 no es un libro")
        self.assertIn("no se pudo abrir", r["problemas"][0])
        previo = revision_excel.LIMITE_REVISION
        self.addCleanup(setattr, revision_excel, "LIMITE_REVISION", previo)
        revision_excel.LIMITE_REVISION = 0
        r, _ = revisar(obra())
        self.assertIn("No alcancé a revisar completo", r["avisos"][0])


if __name__ == "__main__":
    unittest.main()
