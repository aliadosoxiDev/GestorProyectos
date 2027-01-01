"""Cómo queda la impresión de un libro nuevo, y lo que se arregla solo al escribirlo. Cómo se corren: ver pruebas/__init__.py."""

import io
import unittest
from datetime import datetime

import openpyxl
import xlsxwriter
from pruebas.test_revision_excel import CREADO, de_cero, editar, en_el_xml, guardar, revisar


def listado(columnas: int, filas: int = 90, extra=None) -> bytes:
    """Un título, el encabezado en la fila 3, y los datos. `extra` recibe el libro, la hoja y la última fila."""
    b = io.BytesIO()
    w = xlsxwriter.Workbook(b)
    w.set_properties({"created": CREADO})
    h = w.add_worksheet("Sedes d'Oriente")
    h.write(0, 0, "LISTADO DE SEDES")
    h.write_row(2, 0, [f"Dato {c}" for c in range(columnas)])
    for f in range(filas):
        h.write_row(3 + f, 0, [f"Sede {f}", *range(f, f + columnas - 1)])
    h.set_column(0, columnas - 1, 14)
    if extra:
        extra(w, h, 2 + filas)
    w.close()
    return b.getvalue()


def quedo(contenido: bytes, *originales: bytes):
    r, salio = revisar(contenido, *originales)
    assert not r["graves"] + r["problemas"] + r["avisos"], r
    return openpyxl.load_workbook(io.BytesIO(salio)).worksheets[0]


class Impresion(unittest.TestCase):
    def pagina(self, h) -> tuple:
        return h.sheet_properties.pageSetUpPr.fitToPage, h.page_setup.orientation, h.page_setup.fitToWidth, h.page_setup.fitToHeight

    def test_una_pagina_de_ancho_y_acostada_si_la_tabla_es_ancha(self) -> None:
        self.assertEqual((True, "landscape", 1, 0), self.pagina(quedo(listado(11))))
        self.assertEqual((True, "portrait", 1, 0), self.pagina(quedo(listado(4))))
        # Las columnas ocultas no se imprimen, y una gráfica al lado sí.
        self.assertEqual("portrait", quedo(listado(11, extra=lambda w, h, u: h.set_column(3, 9, None, None, {"hidden": True}))).page_setup.orientation)

        def grafica(w, h, u) -> None:
            g = w.add_chart({"type": "bar"})
            g.add_series({"values": [h.get_name(), 3, 1, 9, 1]})
            h.insert_chart("H4", g)

        self.assertEqual("landscape", quedo(listado(4, extra=grafica)).page_setup.orientation)

    def test_repite_el_encabezado_que_marco_el_script(self) -> None:
        marcas = {
            "filtro": (lambda w, h, u: h.autofilter(2, 0, u, 10), "$3:$3"),
            "panel": (lambda w, h, u: h.freeze_panes(3, 1), "$3:$3"),
            "tabla": (lambda w, h, u: h.add_table(2, 0, u, 1, {"columns": [{"header": "Dato 0"}, {"header": "Dato 1"}]}), "$3:$3"),
            "encabezado de dos pisos": (lambda w, h, u: (h.freeze_panes(3, 0), h.merge_range("A2:A3", "Dato 0")), "$2:$3"),
            "nada": (None, None),
            "panel bajo el título": (lambda w, h, u: h.freeze_panes(1, 0), None),
        }
        for nombre, (extra, filas) in marcas.items():
            with self.subTest(nombre):
                self.assertEqual(filas, quedo(listado(11, extra=extra)).print_title_rows)

    def test_respeta_lo_que_puso_el_script(self) -> None:
        h = quedo(listado(11, extra=lambda w, h, u: (h.set_portrait(), h.set_paper(5), h.freeze_panes(3, 0), h.repeat_rows(0, 2))))
        self.assertEqual((True, "portrait", 1, 0), self.pagina(h))
        self.assertEqual(("5", "$1:$3"), (str(h.page_setup.paperSize), h.print_title_rows))
        for extra in (lambda w, h, u: h.set_print_scale(70), lambda w, h, u: h.set_h_pagebreaks([40])):
            self.assertFalse(self.pagina(quedo(listado(11, extra=extra)))[0])
        self.assertEqual((True, "portrait", 2, 3), self.pagina(quedo(listado(11, extra=lambda w, h, u: h.fit_to_pages(2, 3)))))

    def test_un_libro_cambiado_se_imprime_como_el_original(self) -> None:
        original = listado(11, extra=lambda w, h, u: h.freeze_panes(3, 0))
        h = quedo(editar(original, lambda w: w.active.__setitem__("B4", 5)), original)
        self.assertEqual((None, None), (h.page_setup.orientation, h.print_title_rows))

    def test_tambien_con_openpyxl_y_varias_hojas(self) -> None:
        w = openpyxl.Workbook()
        w.active.append(["Solo", "dos"])
        g = w.create_sheet("Detalle")
        for f in range(60):
            g.append([f"Sede {f}", *range(f, f + 12)])
        g.auto_filter.ref = "A1:M60"
        _, salio = revisar(guardar(w))
        r = openpyxl.load_workbook(io.BytesIO(salio))
        self.assertEqual(("portrait", None, "landscape", "$1:$1"), (r.active.page_setup.orientation, r.active.print_title_rows, r["Detalle"].page_setup.orientation, r["Detalle"].print_title_rows))

    def test_la_pagina_va_antes_del_logo_del_encabezado(self) -> None:
        # El esquema pone pageSetup antes de drawingHF, y de lo que venga dentro de un AlternateContent.
        for despues in (b'<drawingHF r:id="rId9"/>', b'<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x14"><controls/></mc:Choice></mc:AlternateContent>'):
            with self.subTest(despues):
                h = quedo(en_el_xml(listado(4), b"</worksheet>", despues + b"</worksheet>"))
                self.assertEqual("portrait", h.page_setup.orientation)


class Arreglos(unittest.TestCase):
    """Lo que se corrige solo al escribir el archivo, sin devolvérselo a Hugo."""

    def test_el_ano_escrito_en_espanol_se_ve_como_ano(self) -> None:
        def nacimientos(formato: str) -> bytes:
            w = openpyxl.Workbook()
            w.active.append(["Persona", "Nacimiento", "Factor"])
            w.active.append(["Persona 1", datetime(1965, 7, 4), 1.63])
            w.active["B2"].number_format = formato
            w.active["C2"].number_format = "#,##0"
            return guardar(w)

        for formato, queda in (
            ("dd/mm/aaaa", "dd/mm/yyyy"), ("DD-MM-AA", "DD-MM-yy"), ('d "de" mmmm "de" aaaa', 'd "de" mmmm "de" yyyy'), ("mmm\\ aaaa;@", "mmm\\ yyyy;@"),
            # Con el año puesto, «aaaa» sí es el día de la semana. Entre comillas es un letrero, y AM/PM no es un año.
            ("aaaa dd/mm/yyyy", "aaaa dd/mm/yyyy"), ('dd/mm "aaaa"', 'dd/mm "aaaa"'), ("dd/mm h:mm AM/PM", "dd/mm h:mm AM/PM"),
        ):
            with self.subTest(formato):
                h = quedo(nacimientos(formato))
                self.assertEqual((queda, datetime(1965, 7, 4), "#,##0.00"), (h["B2"].number_format, h["B2"].value, h["C2"].number_format))

    def test_un_numero_que_se_ve_como_otro_muestra_sus_decimales(self) -> None:
        def equipo(formato: str, *factores: object, fila: int = 2) -> bytes:
            w = openpyxl.Workbook()
            w.active.append(["Cargo", "Factor"])
            for i, v in enumerate(factores):
                w.active.append([f"Cargo {i}", v])
                w.active.cell(i + 2, 2).number_format = formato
                w.active.cell(i + 2, 2).font = openpyxl.styles.Font(bold=True)
            return guardar(w)

        def formatos(h, columna: str = "B") -> list[str]:
            return [c.number_format for c in h[columna][1:]]

        # Toda la columna queda igual, aunque 1,98 se viera bien. Lo entero no cambia.
        h = quedo(equipo("#,##0", 1.63, 1.98, 3, 1.5))
        self.assertEqual(["#,##0.00", "#,##0.00", "#,##0", "#,##0.00"], formatos(h))
        self.assertEqual([1.63, 1.98, 3, 1.5], [c.value for c in h["B"][1:]])
        self.assertTrue(h["B2"].font.b)
        for formato, v, queda in (
            ("0%", 0.004, "0.0%"), ("0.0", 0.04, "0.00"), ('"$"#,##0" x 1"', 1.4, '"$"#,##0.0" x 1"'), ('_-* #,##0_-;-* #,##0_-;_-* "-"??_-;_-@_-', -0.75, '_-* #,##0.00_-;-* #,##0.00_-;_-* "-"??.00_-;_-@_-'),
            # Lo que se acerca, un promedio calculado, lo que se ve en miles o en fracción, y las fechas.
            ("0", 21.4, "0"), ("0", 5 / 3, "0"), ("0%", 0.196, "0%"), ("0,", 1.6, "0,"), ("# ?/?", 1.5, "# ?/?"), ("dd/mm/yyyy", 1.5, "DD/MM/YYYY"), ("General", 1.63, "General"), ("@", 1.63, "@"),
        ):
            with self.subTest(formato, v=v):
                self.assertEqual([queda.lower()], [x.lower() for x in formatos(quedo(equipo(formato, v)))])
        # En un libro cambiado, solo en la columna que agregó Hugo.
        original = equipo("0", 1.63, 2.25)

        def columna(w) -> None:
            for f, v in enumerate(("Dedicación", 0.5, 1), 1):
                w.active.cell(f, 3, v).number_format = "0"

        h = quedo(editar(original, columna), original)
        self.assertEqual((["0", "0"], ["0.0", "0"]), (formatos(h), formatos(h, "C")))

    def test_una_nota_en_una_columna_angosta_toma_el_ancho_de_la_tabla(self) -> None:
        nota = "Los precios son de diciembre y no incluyen el transporte hasta la vereda, que se cotiza aparte con cada proveedor."

        def con(extra=None, ancho: float = 7, texto: str = nota) -> bytes:
            def poner(w, h, u) -> None:
                h.set_column(0, 0, ancho)
                h.write(u + 2, 0, texto, w.add_format({"text_wrap": True}))
                if extra:
                    extra(w, h, u + 2)

            return listado(5, 6, poner)

        h = quedo(con())
        self.assertEqual((["A11:E11"], 30), ([str(m) for m in h.merged_cells.ranges], h.row_dimensions[11].height))
        self.assertEqual(60, quedo(con(texto=f"{nota}\nSin AIU\n30 días")).row_dimensions[11].height)
        # En una columna ancha, con algo al lado, con un espacio por llenar, en una fila ya unida o si es corta, queda como estaba.
        for que, libro in {
            "ancha": con(ancho=40), "casi todo el ancho": con(lambda w, h, f: h.set_column(1, 4, 2), 18), "sin ajuste": con(lambda w, h, f: h.write(f, 0, nota)), "algo al lado": con(lambda w, h, f: h.write(f, 3, "Sí")), "por llenar": con(lambda w, h, f: h.write_blank(f, 2, None, w.add_format({"border": 1}))),
            "corta": con(texto="Precios de diciembre"), "en la tabla": con(lambda w, h, f: h.autofilter(2, 0, f, 4)),
        }.items():
            with self.subTest(que):
                self.assertEqual(0, len(quedo(libro).merged_cells.ranges))
        self.assertEqual(["A11:A13"], [str(m) for m in quedo(con(lambda w, h, f: h.merge_range(f, 0, f + 2, 0, nota, w.add_format({"text_wrap": True})))).merged_cells.ranges])

    def test_un_codigo_que_paso_por_decimal_pierde_el_punto_cero(self) -> None:
        def codigos(titulo: str, *escritos: object) -> bytes:
            w = openpyxl.Workbook()
            for fila in ([titulo, "Nombre"], *([x, f"Registro {i}"] for i, x in enumerate(escritos))):
                w.active.append(fila)
            return de_cero(w)

        def columna(h) -> list:
            return [c.value for c in h["A"][1:]]

        # Con xlsxwriter, en una tabla, con una fórmula que trae el código y un pivote que lo puso de encabezado.
        def dane(w, h, u) -> None:
            for f, x in enumerate(("215000592694.0", "115000592811.0", "73168.0"), 3):
                h.write_string(f, 3, x)
            h.write_formula("H4", "=D4", None, "215000592694.0")
            h.add_table(2, 9, 4, 10, {"columns": [{"header": "73168.0"}, {"header": "Otro"}]})

        h = quedo(listado(5, 3, dane))
        self.assertEqual(["215000592694", "115000592811", "73168"], [h.cell(f, 4).value for f in (4, 5, 6)])
        self.assertEqual(("73168", "73168"), (h["J3"].value, next(iter(h.tables.values())).tableColumns[0].name))
        # Con openpyxl, una cédula y un BPIN. Un ítem, un año, una versión y un código dentro de una frase quedan como están.
        self.assertEqual(["41718223", "2024004150087"], columna(quedo(codigos("Documento", "41718223.0", "2024004150087.0"))))
        otros = ["1.0", "12.0", "2026.0", "v2.0", "10001.05", "BPIN 2024004150087.0"]
        self.assertEqual(otros, columna(quedo(codigos("Numeral", *otros))))
        # Lo que ya venía así en el original no se toca.
        original = codigos("Cédula", "41718223.0", "52900114.0")
        self.assertEqual(["41718223.0", "52900114.0", "1020733551"], columna(quedo(editar(original, lambda w: w.active.append(["1020733551.0", "Nueva"])), original)))

    def test_un_codigo_que_perdio_el_cero_dice_cual_era(self) -> None:
        def sedes(*escritos: object) -> bytes:
            return listado(2, 3, lambda w, h, u: [h.write(f, 6, x) for f, x in enumerate(escritos, 3)])

        r, salio = revisar(sedes("73168017952.0", "73168017960.0"), sedes("073168017952", "073168017960"))
        self.assertEqual(1, len(r["problemas"]))
        self.assertIn("!G4 («Sede 0») es el código 73168017952 y en el original es 073168017952: perdió el cero", r["problemas"][0])
        self.assertIn("Pasa igual en 1 más, hasta G5.", r["problemas"][0])
        r, _ = revisar(sedes("41001.0", "05001.0", "5002.0"), otros={"sedes.csv": "Código;Sede\n041001;Ñame\n".encode("latin-1")})
        self.assertEqual(["es el código 41001 y en el original es 041001"], [x[x.index("es el") : x.index(":")] for x in (y.split("») ")[1] for y in r["problemas"])])
        # Si en el original está sin cero, o no está, no se inventa.
        for original in (sedes(73168017952), sedes("73168017952", "073168017952"), sedes("Otro")):
            self.assertEqual("73168017952", quedo(sedes("73168017952.0"), original)["G4"].value)


if __name__ == "__main__":
    unittest.main()
