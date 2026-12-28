"""Corre un script de Hugo dentro del sandbox desechable.

Entrada (stdin): {"codigo": "...", "limiteSegundos": 60, "archivos": {"matriz.xlsx": "<base64>"}}
Salida (stdout): {"estado": "ok" | "error" | "tiempo", "salida": "...", "error": "...",
                  "archivos": {"resultado.xlsx": "<base64>"}, "omitidos": ["..."]}

Los archivos quedan en expediente/. De lo que el script deje en salida/ vuelven los Excel, los PDF y los PNG.
Un Excel cuyas fórmulas no dan los valores guardados no se entrega: se vería bien y cambiaría al abrirlo.
El aislamiento (sin red, sin privilegios, memoria y procesos) lo pone quien lo abre: `docker run` o la microVM de Vercel.
"""

import base64
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import unicodedata
from pathlib import Path

import openpyxl

RAIZ = Path("/trabajo")
MAX_TEXTO = 20_000
MAX_ARCHIVOS = 6
MAX_BYTES_ARCHIVO = 10 * 1024 * 1024
MAX_BYTES_TOTAL = 30 * 1024 * 1024
# Cómo empieza cada tipo que se entrega: la extensión sola no dice qué hay adentro.
FIRMAS = {".xlsx": b"PK", ".pdf": b"%PDF-", ".png": b"\x89PNG\r\n\x1a\n"}
ESTILO_GRAFICAS = Path("/app/matplotlib")
ENTORNO = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": "/trabajo", "TMPDIR": "/trabajo", "LC_ALL": "C.UTF-8", "OPENBLAS_NUM_THREADS": "2", "PYTHONWARNINGS": "ignore", "MPLCONFIGDIR": "/trabajo/.matplotlib"}


SIN_MEMORIA = (
    "\nEl script se quedó sin memoria. Suele pasar con una hoja que declara miles de columnas vacías. "
    "Ábrela con openpyxl.load_workbook y recorre solo las celdas con valor: for (fila, columna), celda in hoja._cells.items()."
)


# LibreOffice confía en los valores guardados del archivo si no se le pide recalcular siempre.
PERFIL_CALC = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>"""
LIMITE_RECALCULO = 25


def celdas_con_formula(ruta: Path) -> list[tuple[str, str, str]]:
    libro = openpyxl.load_workbook(ruta)
    return [
        (hoja.title, celda.coordinate, celda.value)
        for hoja in libro.worksheets
        for celda in hoja._cells.values()
        if celda.data_type == "f" and isinstance(celda.value, str)
    ]


def coincide(guardado: object, real: object) -> bool:
    if isinstance(guardado, (int, float)) and isinstance(real, (int, float)):
        # Un peso de redondeo no es una fórmula mala, pero 0,5 en vez de 0,9 sí.
        return abs(guardado - real) <= max(1e-6, abs(real) * 1e-6) or (abs(real) >= 1000 and abs(guardado - real) <= 1)
    return guardado == real or (guardado in (None, "") and real in (None, ""))


def revisar_formulas(rutas: list[Path]) -> str:
    """Recalcula los Excel con LibreOffice y describe las fórmulas que no dan el valor guardado."""
    formulas = {ruta: celdas_con_formula(ruta) for ruta in rutas}
    con_formulas = [ruta for ruta in rutas if formulas[ruta]]
    if not con_formulas:
        return ""
    perfil, destino = RAIZ / ".calc", RAIZ / ".recalculo"
    (perfil / "user").mkdir(parents=True, exist_ok=True)
    (perfil / "user" / "registrymodifications.xcu").write_text(PERFIL_CALC, encoding="utf-8")
    subprocess.run(
        ["soffice", "--headless", "--norestore", f"-env:UserInstallation=file://{perfil}", "--convert-to", "xlsx", "--outdir", str(destino), *map(str, con_formulas)],
        cwd=RAIZ, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENTORNO, timeout=LIMITE_RECALCULO, check=True,
    )
    malas = []
    for ruta in con_formulas:
        guardado = openpyxl.load_workbook(ruta, data_only=True)
        real = openpyxl.load_workbook(destino / ruta.name, data_only=True)
        for hoja, celda, formula in formulas[ruta]:
            antes, ahora = guardado[hoja][celda].value, real[hoja][celda].value
            if not coincide(antes, ahora) or (isinstance(ahora, str) and ahora.startswith("#")):
                malas.append(f"{ruta.name}, hoja {hoja}, celda {celda}: {formula} da {ahora} y el valor guardado es {antes}")
    if not malas:
        return ""
    resto = f"\n... y {len(malas) - 15} más." if len(malas) > 15 else ""
    return (
        f"\nEl Excel no se entregó: {len(malas)} fórmulas no dan el valor que les guardaste, y al abrirlo mostrarían otra cifra.\n"
        + "\n".join(malas[:15]) + resto
        + "\nRevisa que cada total quede en la columna que suma, que el rango vaya de la primera a la última fila de datos "
        "y que una suma sobre otra hoja no incluya su fila de total."
    )


def plano(valor: object) -> str:
    texto = unicodedata.normalize("NFKD", str(valor or "")).encode("ascii", "ignore").decode()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", texto.lower()).split())


def revisar_codigos_dane(rutas: list[Path]) -> str:
    """Un código DANE repetido en sedes distintas es el de la institución: no puede ir como el de la sede."""
    malas = []
    for ruta in rutas:
        for hoja in openpyxl.load_workbook(ruta, data_only=True).worksheets:
            filas: dict[int, dict[int, object]] = {}
            for (fila, columna), celda in hoja._cells.items():
                if celda.value is not None:
                    filas.setdefault(fila, {})[columna] = celda.value
            for fila in sorted(filas):
                titulos = {c: plano(v) for c, v in filas[fila].items()}
                sede = next((c for c, t in titulos.items() if t in ("sede", "sede educativa", "nombre sede", "nombre de la sede")), None)
                codigos = [c for c, t in titulos.items() if "dane" in t.split() and "institucion" not in t and "ie" not in t.split()]
                if sede is None or not codigos:
                    continue
                for codigo in codigos:
                    sedes: dict[str, set[str]] = {}
                    for f in filas:
                        if f > fila and filas[f].get(codigo) and filas[f].get(sede):
                            sedes.setdefault(str(filas[f][codigo]), set()).add(plano(filas[f][sede]))
                    repetidos = [k for k, v in sedes.items() if len(v) > 1]
                    if repetidos:
                        malas.append(f"{ruta.name}, hoja {hoja.title}, columna {filas[fila][codigo]}: {repetidos[0]} está en {len(sedes[repetidos[0]])} sedes distintas")
                break
    if not malas:
        return ""
    return (
        "\nEl Excel no se entregó: la columna del código DANE repite el mismo código en sedes distintas, así que es el de la institución.\n"
        + "\n".join(malas[:5])
        + "\nPon el código propio de cada sede, que en los cuadros del expediente está en otra columna (por ejemplo DANE_ANTERIOR) y no se repite. "
        "Si quieres dejar también el de la institución, titúlalo Código DANE de la institución."
    )


def leer(ruta: Path) -> str:
    """El texto, sin su parte central si es muy largo: el error de Python va al final."""
    with ruta.open("rb") as f:
        tamano = ruta.stat().st_size
        if tamano <= MAX_TEXTO:
            return f.read().decode("utf-8", "replace")
        inicio = f.read(MAX_TEXTO // 2)
        f.seek(-MAX_TEXTO // 2, os.SEEK_END)
        fin = f.read()
    return f"{inicio.decode('utf-8', 'replace')}\n[... salida recortada: {tamano} bytes en total ...]\n{fin.decode('utf-8', 'replace')}"


def entregables(salida: Path) -> tuple[list[Path], list[str]]:
    """Lo que se entrega de salida/ y los nombres de lo que no."""
    buenos, omitidos, total = [], [], 0
    for ruta in sorted(salida.iterdir()):
        firma = FIRMAS.get(ruta.suffix.lower())
        # Un enlace simbólico podría apuntar fuera de salida/: solo archivos de verdad.
        valido = firma is not None and ruta.is_file() and not ruta.is_symlink() and ruta.stat().st_size <= MAX_BYTES_ARCHIVO
        if valido:
            with ruta.open("rb") as f:
                valido = f.read(len(firma)) == firma
        if valido and len(buenos) < MAX_ARCHIVOS and total + ruta.stat().st_size <= MAX_BYTES_TOTAL:
            buenos.append(ruta)
            total += ruta.stat().st_size
        else:
            omitidos.append(ruta.name)
    return buenos, omitidos


def main() -> None:
    solicitud = json.load(sys.stdin)
    entrada, salida = RAIZ / "expediente", RAIZ / "salida"
    entrada.mkdir()
    salida.mkdir()
    # matplotlib necesita poder escribir en su carpeta.
    shutil.copytree(ESTILO_GRAFICAS, RAIZ / ".matplotlib")
    for nombre, contenido in solicitud["archivos"].items():
        (entrada / Path(nombre).name).write_bytes(base64.b64decode(contenido))
    (RAIZ / "script.py").write_text(solicitud["codigo"], encoding="utf-8")

    out, err = RAIZ / ".stdout", RAIZ / ".stderr"
    with out.open("wb") as fo, err.open("ab") as fe:
        proceso = subprocess.Popen(
            [sys.executable, "script.py"], cwd=RAIZ, stdin=subprocess.DEVNULL, stdout=fo, stderr=fe, env=ENTORNO, start_new_session=True
        )
        try:
            retorno = proceso.wait(timeout=solicitud["limiteSegundos"])
            estado = "ok" if retorno == 0 else "error"
            # El kernel mata el script que se pasa de memoria, sin que Python alcance a decirlo.
            if retorno == -signal.SIGKILL:
                fe.write(SIN_MEMORIA.encode())
        except subprocess.TimeoutExpired:
            os.killpg(proceso.pid, signal.SIGKILL)
            proceso.wait()
            estado = "tiempo"

    buenos, omitidos = entregables(salida)
    if estado == "ok":
        libros = [r for r in buenos if r.suffix.lower() == ".xlsx"]
        try:
            problema = revisar_formulas(libros) + revisar_codigos_dane(libros)
        except Exception:
            problema = "\nEl Excel no se entregó: no se pudo abrir y recalcular para comprobar sus fórmulas. Hazlo más simple y vuelve a correrlo."
        if problema:
            estado = "error"
            with err.open("ab") as fe:
                fe.write(problema.encode())

    archivos = {}
    if estado == "ok":
        archivos = {r.name: base64.b64encode(r.read_bytes()).decode() for r in buenos}
    else:
        omitidos = [r.name for r in buenos] + omitidos
    json.dump({"estado": estado, "salida": leer(out), "error": leer(err), "archivos": archivos, "omitidos": omitidos[:20]}, sys.stdout)


main()
