"""Un total escrito encima de una fila de datos, y los nombres de formato que no son de xlsxwriter. Cómo se corren: ver pruebas/__init__.py."""

import contextlib
import io
import os
import tempfile
import unittest

import openpyxl
import pandas as pd
import xlsxwriter
from hugo_celdas import FilaPisada

DATOS = [[i, f"Sede {i}", i * 1010, i * 3.512] for i in range(1, 9)]
TITULOS = ["No.", "Sede", "Matrícula", "Peso"]


class EscribirEncima(unittest.TestCase):
    def setUp(self) -> None:
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(carpeta.name)

    def libro(self, extra, encabezado: int = 3) -> None:
        """Un listado de ocho sedes con xlsxwriter. `extra` recibe el libro, la hoja y la última fila de datos."""
        w = xlsxwriter.Workbook("a.xlsx")
        h = w.add_worksheet("Listado")
        h.write(0, 0, "LISTADO")
        h.write_row(encabezado, 0, TITULOS)
        for i, fila in enumerate(DATOS, 1):
            h.write_row(encabezado + i, 0, fila)
        extra(w, h, encabezado + len(DATOS))
        w.close()

    def test_el_total_cae_sobre_la_ultima_fila_de_datos(self) -> None:
        with self.assertRaises(FilaPisada) as e:
            self.libro(lambda w, h, u: (h.write(u, 1, "Total"), h.write_formula(u, 2, f"=SUM(C5:C{u})", None, 28280)))
        self.assertIn("Hoja «Listado», fila 12: tenía «Sede 8» con 8080 y quedó «Total»", str(e.exception))
        self.assertFalse(os.path.exists("a.xlsx"))

    def test_tambien_con_pandas(self) -> None:
        with self.assertRaises(FilaPisada), pd.ExcelWriter("p.xlsx", engine="xlsxwriter") as x:
            pd.DataFrame(DATOS, columns=TITULOS).to_excel(x, sheet_name="S", index=False)
            x.sheets["S"].write_row(8, 1, ["TOTAL", 36360])

    def test_lo_normal_con_xlsxwriter_no_molesta(self) -> None:
        normales = {
            "el total en su fila": lambda w, h, u: (h.write(u + 1, 1, "Total"), h.write_formula(u + 1, 2, f"=SUM(C5:C{u + 1})", None, 36360)),
            "renombra el encabezado": lambda w, h, u: h.write_row(3, 0, ["N°", "Nombre de la sede", "Estudiantes", "Kilos"], w.add_format({"bold": 1})),
            "llena un formato en blanco": lambda w, h, u: ([h.write_blank(u + 1, c, None, w.add_format({"border": 1})) for c in range(4)], h.write(u + 1, 1, "Total")),
            "repite la fila con color": lambda w, h, u: h.write_row(u, 0, DATOS[-1], w.add_format({"bg_color": "red"})),
            "pasa la matrícula a texto": lambda w, h, u: [h.write_string(4 + i, 2, f"{d[2]:,}".replace(",", ".")) for i, d in enumerate(DATOS)],
            "cambia el cálculo por su fórmula": lambda w, h, u: [h.write_formula(4 + i, 3, f"=A{5 + i}*3.512", None, round(d[3], 1)) for i, d in enumerate(DATOS)],
            "corrige una cifra": lambda w, h, u: h.write(u, 2, 9999),
            "cambia una sede por otra": lambda w, h, u: h.write_row(u, 1, ["Sede 12", 9999, 4.1]),
            "llena la fila de una plantilla": lambda w, h, u: [h.write(u + 2, c, v) for fila in (["Total", 0], ["Total general", 36360]) for c, v in enumerate(fila, 1)],
            "combina celdas sobre el título": lambda w, h, u: h.merge_range(0, 0, 0, 3, "LISTADO DE SEDES 2026"),
            "reescribe una columna entera": lambda w, h, u: [h.write(4 + i, 1, f"Institución {i}") for i in range(8)],
        }
        for nombre, extra in normales.items():
            with self.subTest(nombre):
                self.libro(extra)
        with self.subTest("renombra el encabezado pegado al título"):
            self.libro(lambda w, h, u: h.write_row(1, 0, ["Ítem", "Nombre", "Estudiantes", "Kilos"]), encabezado=1)
        with self.subTest("encabezados propios sobre los de pandas"), pd.ExcelWriter("p.xlsx", engine="xlsxwriter") as x:
            pd.DataFrame(DATOS, columns=["no", "sede", "mat", "peso"]).to_excel(x, sheet_name="S", index=False, startrow=2)
            x.sheets["S"].write_row(2, 0, ["No.", "Sede educativa", "Matrícula 2026", "Kilos"])


class Formatos(unittest.TestCase):
    def celda(self, **formato):
        """Cómo queda una celda con ese formato, y lo que el script imprimió."""
        libro, salida = io.BytesIO(), io.StringIO()
        with contextlib.redirect_stdout(salida):
            w = xlsxwriter.Workbook(libro)
            h = w.add_worksheet()
            h.write(0, 0, 1.5, w.add_format(formato))
            h.write(1, 0, 1.5, w.add_format(formato))
            w.close()
        return openpyxl.load_workbook(libro).active["A1"], salida.getvalue()

    def test_los_nombres_de_css_y_de_openpyxl_funcionan(self) -> None:
        c, salida = self.celda(text_color="#555555", font_italic=True, font_weight="bold", text_align="right", vertical="center", wrap_text=True, number_format="#,##0", background_color="#D9E1F2", border_style="thin", fontsize=14, strikethrough=True)
        self.assertEqual("", salida)
        self.assertEqual(("FF555555", True, True, True, 14), (c.font.color.rgb, c.font.i, c.font.b, c.font.strike, c.font.sz))
        self.assertEqual(("right", "center", True), (c.alignment.horizontal, c.alignment.vertical, c.alignment.wrap_text))
        self.assertEqual(("#,##0", "FFD9E1F2", "thin", "thin"), (c.number_format, c.fill.fgColor.rgb, c.border.left.style, c.border.top.style))
        c, _ = self.celda(border_bottom="double", border_bottom_color="#FF0000", font_style="normal", white_space="nowrap")
        self.assertEqual(("double", "FFFF0000", None, False), (c.border.bottom.style, c.border.bottom.color.rgb, c.border.top.style, c.font.i))

    def test_los_valores_de_openpyxl_funcionan_con_el_nombre_de_xlsxwriter(self) -> None:
        c, _ = self.celda(border="medium", valign="center")
        self.assertEqual(("medium", "center", None), (c.border.left.style, c.alignment.vertical, c.alignment.horizontal))
        c, _ = self.celda(border=2, top=6, valign="vcenter", align="center")
        self.assertEqual(("medium", "double", "center", "center"), (c.border.left.style, c.border.top.style, c.alignment.vertical, c.alignment.horizontal))

    def test_como_se_lee_una_cifra_o_una_fecha_se_traduce_o_no_se_entrega(self) -> None:
        for nombre, valor, queda in (("date_format", "yyyy-mm-dd", "yyyy-mm-dd"), ("date_format", "%d/%m/%Y", "dd/mm/yyyy"), ("currency_format", "$ #,##0", "$ #,##0"), ("percent_format", "0.0%", "0.0%"), ("num_format", 3, "#,##0"), ("num_format", "%B de %Y", "mmmm de yyyy")):
            with self.subTest(nombre, valor=valor):
                c, salida = self.celda(**{nombre: valor})
                self.assertEqual((queda, ""), (c.number_format, salida))
        for nombre, valor in (("decimal_places", 2), ("thousands_separator", True), ("currency", "COP"), ("date_format", True)):
            with self.subTest(nombre), self.assertRaisesRegex(ValueError, f"no tiene el formato «{nombre}».*Usa num_format"):
                self.celda(**{nombre: valor})

    def test_el_tamano_y_el_grosor_como_en_css(self) -> None:
        for formato, queda in (({"fontsize": "12pt", "font_weight": "400"}, (12, False)), ({"font_size": 9, "font_weight": 700}, (9, True)), ({"font_bold": True}, (11, True))):
            c, salida = self.celda(**formato)
            self.assertEqual((*queda, ""), (c.font.sz, bool(c.font.b), salida))

    def test_lo_que_no_existe_se_ignora_y_se_dice_una_vez(self) -> None:
        c, salida = self.celda(bold=True, padding_izquierdo=4, font_color="#00FF00")
        self.assertEqual("Formato ignorado: xlsxwriter no tiene «padding_izquierdo» o no entiende su valor.\n", salida)
        self.assertEqual((True, "FF00FF00"), (c.font.b, c.font.color.rgb))

    def test_por_metodo_tambien_y_lo_demas_sigue_fallando(self) -> None:
        w = xlsxwriter.Workbook(io.BytesIO())
        f = w.add_format()
        f.set_font_italic()
        f.set_text_color("#555555")
        self.assertTrue(f.italic)
        with self.assertRaises(AttributeError):
            f.negrilla
        w.close()


if __name__ == "__main__":
    unittest.main()
