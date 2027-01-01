"""Corre un script de Hugo dentro del sandbox desechable.

Entrada (stdin): {"codigo": "...", "limiteSegundos": 60, "archivos": {"matriz.xlsx": "<base64>"}, "previos": {"resultado.xlsx": "<base64>"}}
Salida (stdout): {"estado": "ok" | "error" | "tiempo", "salida": "...", "error": "...",
                  "archivos": {"resultado.xlsx": "<base64>"}, "omitidos": ["..."],
                  "revision": [{"archivo": "resultado.xlsx", "original": "matriz.xlsx" | null, "graves": [], "problemas": [], "avisos": []}]}

Los archivos quedan en expediente/. De lo que el script deje en salida/ vuelven los Excel, los PDF y los PNG.
`previos` es lo que dejó una ejecución anterior del mismo turno: queda en salida/, y solo vuelve si el script lo escribe otra vez.
"error" es que el script falló. Si corrió y un Excel tiene algo mal, el estado es "ok" y lo dice `revision`
(revision_excel.py): la app decide si lo devuelve a Hugo, lo entrega con un aviso o no lo entrega.
El aislamiento (sin red, sin privilegios, memoria y procesos) lo pone quien lo abre: `docker run` o la microVM de Vercel.
"""

import base64
import json
import os
import shutil
import signal
import subprocess
import sys
from pathlib import Path

# Con -I Python no mira la carpeta del script: la suya es de root y nadie más puede escribir en ella.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import revision_excel  # noqa: E402

RAIZ = Path("/trabajo")
MAX_TEXTO = 20_000
MAX_ARCHIVOS = 6
MAX_BYTES_ARCHIVO = 10 * 1024 * 1024
MAX_BYTES_TOTAL = 30 * 1024 * 1024
# Cómo empieza cada tipo que se entrega: la extensión sola no dice qué hay adentro.
FIRMAS = {".xlsx": b"PK", ".pdf": b"%PDF-", ".png": b"\x89PNG\r\n\x1a\n"}
ESTILO_GRAFICAS = Path("/app/matplotlib")
# La hora con la que quedan los previos en salida/. Si el script los escribe de nuevo, cambia, aunque el contenido sea igual.
# Una copia o un cambio de nombre la conservan: por eso se miran también el nombre y el contenido.
SIN_TOCAR = 1_000_000_000
# TZ es la hora de Bogotá: con la del servidor, después de las 7 de la noche los archivos salían con la fecha de mañana.
ENTORNO = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": "/trabajo", "TMPDIR": "/trabajo", "LC_ALL": "C.UTF-8", "TZ": "<-05>5", "OPENBLAS_NUM_THREADS": "2", "PYTHONWARNINGS": "ignore", "MPLCONFIGDIR": "/trabajo/.matplotlib"}


SIN_MEMORIA = (
    "\nEl script se quedó sin memoria. Suele pasar con una hoja que declara miles de columnas vacías. "
    "Ábrela con openpyxl.load_workbook y recorre solo las celdas con valor: for (fila, columna), celda in hoja._cells.items()."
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


def entregables(salida: Path, previos: dict[str, bytes]) -> tuple[list[Path], list[str]]:
    """Lo que se entrega de salida/ y los nombres de lo que no."""
    buenos, omitidos, total = [], [], 0
    for ruta in sorted(salida.iterdir()):
        if ruta.name in previos and ruta.lstat().st_mtime == SIN_TOCAR and ruta.read_bytes() == previos[ruta.name]:
            continue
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
    # Se guardan también en memoria: el script puede cambiar los de expediente/, y al revisar se compara con los de verdad.
    originales = {Path(nombre).name: base64.b64decode(contenido) for nombre, contenido in solicitud["archivos"].items()}
    for nombre, contenido in originales.items():
        (entrada / nombre).write_bytes(contenido)
    previos = {Path(nombre).name: base64.b64decode(contenido) for nombre, contenido in solicitud.get("previos", {}).items()}
    for nombre, contenido in previos.items():
        (salida / nombre).write_bytes(contenido)
        os.utime(salida / nombre, (SIN_TOCAR, SIN_TOCAR))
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

    buenos, omitidos = entregables(salida, previos)
    revision = []
    if estado == "ok" and (libros := [r for r in buenos if r.suffix.lower() == ".xlsx"]):
        revision = revision_excel.revisar(libros, originales, RAIZ, ENTORNO)
        # Con los valores de las fórmulas escritos, un archivo pudo pasar del peso.
        buenos, omitidos = entregables(salida, previos)

    archivos = {}
    if estado == "ok":
        archivos = {r.name: base64.b64encode(r.read_bytes()).decode() for r in buenos}
    else:
        omitidos = [r.name for r in buenos] + omitidos
    json.dump({"estado": estado, "salida": leer(out), "error": leer(err), "archivos": archivos, "omitidos": omitidos[:20], "revision": revision}, sys.stdout)


main()
