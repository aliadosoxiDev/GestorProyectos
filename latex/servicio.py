"""Servicio de compilación LaTeX de Hugo.

Recibe los archivos de un documento, lo compila con XeLaTeX (latexmk) en un
directorio temporal y devuelve el PDF, o los errores del log si no compila.
No guarda nada entre solicitudes.

POST /compilar
  Authorization: Bearer <LATEX_TOKEN>
  {"principal": "documento.tex",
   "archivos": {"documento.tex": "...", "secciones/01.tex": "...", "img/mapa.png": "<base64>"}}
  200 application/pdf | 422 {"errores": [...], "log": "..."}

Los .tex y .bib van como texto, las imágenes en base64.
"""

import base64
import binascii
import os
import re
import secrets
import signal
import subprocess
import tempfile
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ValidationError

TOKEN = os.environ.get("LATEX_TOKEN", "")
LIMITE_SEGUNDOS = int(os.environ.get("LATEX_LIMITE_SEGUNDOS", "90"))
MAX_BYTES = 25 * 1024 * 1024
MAX_ARCHIVOS = 200

# Rutas relativas simples: sin `..`, sin rutas absolutas y sin archivos ocultos
# (latexmk ignora además cualquier latexmkrc con -norc).
NOMBRE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*(/[A-Za-z0-9][A-Za-z0-9_-]*)*\.(tex|bib|png|jpg|jpeg|pdf)$")
DE_TEXTO = (".tex", ".bib")

# Con -file-line-error: "./secciones/02.tex:12: Undefined control sequence."
ERROR_CON_LINEA = re.compile(r"^(?:\./)?([^\s:]+\.tex):(\d+): (.+)$")
ERROR_SUELTO = re.compile(r"^! (.+)$")

app = FastAPI(title="Compilador LaTeX de Hugo", docs_url=None, redoc_url=None, openapi_url=None)


class Solicitud(BaseModel):
    principal: str = "documento.tex"
    archivos: dict[str, str]


@app.get("/salud")
def salud() -> dict[str, bool]:
    return {"ok": True}


@app.post("/compilar")
async def compilar(request: Request) -> Response:
    # El token se revisa antes de leer el cuerpo: sin él no se procesa nada.
    if not TOKEN or not secrets.compare_digest(request.headers.get("authorization", ""), f"Bearer {TOKEN}"):
        raise HTTPException(status_code=401, detail="Token inválido")
    try:
        solicitud = Solicitud.model_validate_json(await request.body())
    except ValidationError:
        raise HTTPException(status_code=400, detail="Se espera {principal, archivos}") from None

    # La compilación bloquea, así que corre en el pool de hilos y no frena a las demás solicitudes.
    return await run_in_threadpool(_compilar, solicitud)


def _compilar(solicitud: Solicitud) -> Response:
    contenidos = _validar(solicitud)

    with tempfile.TemporaryDirectory(prefix="trabajo-") as carpeta:
        raiz = Path(carpeta)
        for nombre, contenido in contenidos.items():
            destino = raiz / nombre
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(contenido)

        terminado, salida = _correr_latexmk(raiz, solicitud.principal)
        base = Path(solicitud.principal).stem
        pdf = raiz / "salida" / f"{base}.pdf"
        log_archivo = raiz / "salida" / f"{base}.log"
        log = log_archivo.read_text(encoding="utf-8", errors="replace") if log_archivo.exists() else salida

        if terminado == "ok" and pdf.exists():
            return Response(content=pdf.read_bytes(), media_type="application/pdf")

        errores = _errores(log)
        if terminado == "tiempo":
            errores.insert(0, {"archivo": None, "linea": None, "mensaje": f"La compilación superó {LIMITE_SEGUNDOS} segundos"})
        return JSONResponse(status_code=422, content={"errores": errores, "log": log[-8000:]})


def _validar(solicitud: Solicitud) -> dict[str, bytes]:
    if len(solicitud.archivos) > MAX_ARCHIVOS:
        raise HTTPException(status_code=400, detail=f"Máximo {MAX_ARCHIVOS} archivos")
    if not solicitud.principal.endswith(".tex") or solicitud.principal not in solicitud.archivos:
        raise HTTPException(status_code=400, detail="El archivo principal debe ser un .tex incluido en archivos")

    contenidos: dict[str, bytes] = {}
    total = 0
    for nombre, valor in solicitud.archivos.items():
        if not NOMBRE.match(nombre):
            raise HTTPException(status_code=400, detail=f"Nombre de archivo no permitido: {nombre}")
        if nombre.endswith(DE_TEXTO):
            datos = valor.encode("utf-8")
        else:
            try:
                datos = base64.b64decode(valor, validate=True)
            except binascii.Error:
                raise HTTPException(status_code=400, detail=f"Base64 inválido en {nombre}") from None
        total += len(datos)
        if total > MAX_BYTES:
            raise HTTPException(status_code=413, detail="Los archivos superan 25 MB")
        contenidos[nombre] = datos
    return contenidos


def _correr_latexmk(raiz: Path, principal: str) -> tuple[str, str]:
    """Corre latexmk en su propio grupo de procesos para poder matar a XeLaTeX si se pasa del tiempo."""
    comando = [
        "latexmk",
        "-norc",
        "-xelatex",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "-file-line-error",
        "-outdir=salida",
        principal,
    ]
    proceso = subprocess.Popen(
        comando,
        cwd=raiz,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        text=True,
        errors="replace",
        start_new_session=True,
    )
    try:
        salida, _ = proceso.communicate(timeout=LIMITE_SEGUNDOS)
    except subprocess.TimeoutExpired:
        os.killpg(proceso.pid, signal.SIGKILL)
        salida, _ = proceso.communicate()
        return "tiempo", salida
    return ("ok" if proceso.returncode == 0 else "error"), salida


def _errores(log: str) -> list[dict[str, object]]:
    """Errores del log con archivo y línea cuando TeX los da. Sin repetir y como mucho 20."""
    errores: list[dict[str, object]] = []
    vistos: set[str] = set()
    for linea in log.splitlines():
        con_linea = ERROR_CON_LINEA.match(linea)
        suelto = ERROR_SUELTO.match(linea)
        if con_linea:
            error = {"archivo": con_linea.group(1), "linea": int(con_linea.group(2)), "mensaje": con_linea.group(3)}
        elif suelto:
            error = {"archivo": None, "linea": None, "mensaje": suelto.group(1)}
        else:
            continue
        clave = f"{error['archivo']}:{error['linea']}:{error['mensaje']}"
        if clave not in vistos:
            vistos.add(clave)
            errores.append(error)
        if len(errores) == 20:
            break
    return errores
