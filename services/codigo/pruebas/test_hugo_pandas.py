import datetime as dt
import re
import tempfile
import unittest
from pathlib import Path

import openpyxl
import pandas as pd

MOTORES = ("openpyxl", "calamine")


class TextoQueSigueSiendoTexto(unittest.TestCase):
    def setUp(self) -> None:
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.ruta = Path(carpeta.name) / "l.xlsx"
        libro = openpyxl.Workbook()
        hoja = libro.active
        for fila in (
            ["DANE", "Matrícula", "Aulas", "Área", "Visita", "Internet", "Nota", "Sede"],
            ["063001052445", "1.204", 4, 10.5, dt.datetime(2027, 2, 1), True, None, "La Mesa"],
            ["063001052446", 87, 6, 8, dt.datetime(2027, 3, 1), False, "N/A", "Canaán"],
            ["063001052447", 40, None, 7, None, True, "", "Navarco"],
        ):
            hoja.append(fila)
        libro.create_sheet("Otra").append(["A"])
        libro["Otra"].append(["007"])
        libro.save(self.ruta)

    def test_el_texto_no_se_vuelve_numero(self) -> None:
        for motor in MOTORES:
            with self.subTest(motor):
                t = pd.read_excel(self.ruta, engine=motor)
                self.assertEqual(t["DANE"].tolist(), ["063001052445", "063001052446", "063001052447"])
                self.assertEqual(t["Matrícula"].tolist(), ["1.204", 87, 40])
                with self.assertRaises(TypeError):
                    t["Matrícula"].sum()

    def test_lo_demas_conserva_su_tipo(self) -> None:
        for motor in MOTORES:
            with self.subTest(motor):
                t = pd.read_excel(self.ruta, engine=motor)
                self.assertEqual([t[c].dtype.kind for c in ("Aulas", "Área", "Visita", "Internet")], ["f", "f", "M", "b"])
                self.assertEqual((t["Aulas"].sum(), t["Área"].sum()), (10, 25.5))
                self.assertEqual(int(t["Nota"].isna().sum()), 3)
                self.assertTrue(t["Sede"].str.startswith("La").iloc[0])

    def test_varias_hojas_y_excelfile(self) -> None:
        self.assertEqual(pd.read_excel(self.ruta, sheet_name=None)["Otra"]["A"].tolist(), ["007"])
        with pd.ExcelFile(self.ruta) as libro:
            self.assertEqual(libro.parse("Otra")["A"].tolist(), ["007"])

    def test_respeta_lo_que_pide_el_script(self) -> None:
        self.assertEqual(pd.read_excel(self.ruta, dtype=str)["Aulas"].iloc[0], "4")
        t = pd.read_excel(self.ruta, dtype={"Aulas": str})
        self.assertEqual((t["Aulas"].iloc[0], t["Matrícula"].iloc[0]), ("4", "1.204"))
        self.assertEqual(pd.read_excel(self.ruta, thousands=".")["Matrícula"].sum(), 1331)
        self.assertEqual(pd.read_excel(self.ruta, converters={"DANE": lambda v: v[-1]})["DANE"].tolist(), ["5", "6", "7"])
        self.assertEqual(pd.read_excel(self.ruta, index_col=0, usecols="A:C").loc["063001052446", "Aulas"], 6)

    def test_el_texto_que_es_un_numero_llano_se_lee_como_siempre(self) -> None:
        libro = openpyxl.Workbook()
        for fila in (["DANE", "Cupos", "Área", "Código", "Acta"], ["163001052445", "45", 10, "007", 1], ["163001052446", 50, "12", "12", None], ["163001052447", " 8 ", 3.5, "31", "2"]):
            libro.active.append(fila)
        libro.save(self.ruta)
        for motor in MOTORES:
            with self.subTest(motor):
                t = pd.read_excel(self.ruta, engine=motor)
                self.assertEqual([t[c].dtype.kind for c in ("DANE", "Cupos", "Área", "Acta")], ["i", "i", "f", "f"])
                self.assertEqual((t["Cupos"].sum(), t["Área"].sum()), (103, 25.5))
                self.assertEqual(t["Código"].tolist(), ["007", "12", "31"])
                self.assertEqual(pd.read_excel(self.ruta, engine=motor, dtype={"DANE": str})["DANE"].iloc[0], "163001052445")

    def test_sumar_o_multiplicar_texto_falla_con_explicacion(self) -> None:
        libro = openpyxl.Workbook()
        for fila in (["Municipio", "Matrícula"], ["Salento", "1.204"], ["Salento", "87"], ["Filandia", "1.050"]):
            libro.active.append(fila)
        libro.save(self.ruta)
        t = pd.read_excel(self.ruta)
        for cuenta in (lambda: t["Matrícula"].sum(), lambda: t.groupby("Municipio")["Matrícula"].sum(), lambda: t.pivot_table(index="Municipio", values="Matrícula", aggfunc="sum"), lambda: t["Matrícula"] * 3):
            with self.assertRaisesRegex(TypeError, "números escritos como texto"):
                cuenta()
        self.assertEqual((t["Municipio"] + ", Quindío").iloc[0], "Salento, Quindío")
        convertida = t["Matrícula"].map(lambda v: float(v.replace(".", "").replace(",", ".")) if isinstance(v, str) else v)
        self.assertEqual(convertida.sum(), 2341)

    def test_la_receta_no_dana_los_decimales_y_una_suma_de_dos_columnas_no_las_pega(self) -> None:
        t = pd.DataFrame({"Toneladas": ["0.500", "1.250"], "Giro 1": ["1.200", "800"], "Giro 2": ["2.300", "450"], "Mixta": [131, "1.187"], "Área": ["10.5", "12.5"]})
        for cuenta in (lambda: t["Toneladas"].sum(), lambda: t["Giro 1"] + t["Giro 2"], lambda: t["Mixta"] * 2, lambda: t["Área"].sum(), lambda: t[["Giro 1", "Giro 2"]].sum(axis=1)):
            with self.assertRaisesRegex(TypeError, "números escritos como texto") as error:
                cuenta()
        recetas = {}
        for columna in ("Toneladas", "Giro 1"):
            with self.assertRaises(TypeError) as error:
                t[columna].sum()
            recetas[columna] = t[columna].map(eval(re.search("lambda.*", str(error.exception))[0])).tolist()
        self.assertEqual({"Toneladas": [0.5, 1.25], "Giro 1": [1200, 800]}, recetas)

    def test_sumar_una_tabla_con_nombres_y_codigos_no_falla(self) -> None:
        t = pd.DataFrame({"Municipio": ["Salento", "Salento", "Filandia"], "Sede": ["Boquía", None, "El Paraíso"], "Ítem": ["1.1.1", "1.1.2", "2.1"], "DANE": ["063690000113", "163690000113", "063272000051"], "Piso": ["1", "Segundo", "Sótano"], "Actividad": ["1.1", "1.2", "2.1"], "Vigencia": ["2026", "2027", "2026"], "Documento": ["24991540", "1004773209", "4512880"], "Cupos": [10, 20, 30]})
        self.assertEqual(60, t.sum()["Cupos"])
        self.assertEqual([30, 30], t.groupby("Municipio").sum()["Cupos"].tolist())
        self.assertEqual("BoquíaBoquía", (t["Sede"] * 2)[0])
        depto, municipio = pd.Series(["63", "63"]), pd.Series(["690", "272"])
        self.assertEqual(["63690", "63272"], (depto + municipio).tolist())
        self.assertEqual("1.200 cupos", (pd.Series(["1.200"]) + " cupos")[0])

    def test_cruzar_codigos_de_texto_con_numeros_falla_con_explicacion(self) -> None:
        sedes = pd.read_excel(self.ruta)[["DANE", "Sede"]]
        kits = pd.DataFrame({"DANE": [63001052445, 63001052447], "Kits": [3, 5]})
        for cruce in (
            lambda: sedes["DANE"].isin(kits["DANE"]),
            lambda: kits["DANE"].isin(set(sedes["DANE"])),
            lambda: sedes["DANE"].map(kits.set_index("DANE")["Kits"]),
            lambda: sedes["DANE"].map(dict(zip(kits["DANE"], kits["Kits"]))),
            lambda: sedes.set_index("DANE").join(kits.set_index("DANE")),
            lambda: sedes.set_index("DANE").join(kits.set_index("DANE"), how="inner"),
        ):
            with self.assertRaisesRegex(TypeError, r"como «06300105244\d», y el otro como números.*zfill\(12\)"):
                cruce()
        with self.assertRaisesRegex(TypeError, r"zfill\(12\)"):
            (sedes["DANE"] + " ").isin(kits["DANE"])
        kits["DANE"] = kits["DANE"].map(lambda v: str(int(v)).zfill(12))
        self.assertEqual(sedes["DANE"].map(kits.set_index("DANE")["Kits"]).fillna(0).tolist(), [3, 0, 5])

    def test_los_cruces_que_si_pueden_dar_vacio_no_fallan(self) -> None:
        t = pd.DataFrame({"DANE": ["063", "064"], "Sede": ["A", "B"], "Cupos": [1, 2]})
        self.assertEqual(t["Cupos"].isin(["N/A", "", "-"]).sum(), 0)
        self.assertEqual(t["Sede"].isin([1, 2]).sum(), 0)
        self.assertEqual(t["DANE"].isin([]).sum(), 0)
        self.assertEqual(t["DANE"].isin(["063", 64]).sum(), 1)
        self.assertEqual(t["Sede"].map({1: "x"}).isna().sum(), 2)
        self.assertEqual(t["DANE"].iloc[:0].isin(t["Cupos"]).sum(), 0)
        self.assertEqual(len(pd.concat([t.set_index("DANE"), t.set_index("Cupos")])), 4)


if __name__ == "__main__":
    unittest.main()
