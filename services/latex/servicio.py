"""Servicio de compilación LaTeX de Hugo.

Recibe los archivos de un documento, lo compila con XeLaTeX (latexmk) en un
directorio temporal y devuelve el PDF o el DOCX (Pandoc), o los errores del log si no compila.
No guarda nada entre solicitudes.

POST /compilar
  Authorization: Bearer <LATEX_TOKEN>
  {"formato": "pdf", "principal": "documento.tex",
   "archivos": {"documento.tex": "...", "secciones/01.tex": "...", "img/mapa.png": "<base64>"}}
  200 PDF o DOCX | 422 {"errores": [...], "log": "..."}
  Con el PDF, X-Latex-Avisos trae en JSON lo que se ve mal aunque compile.

Los .tex y .bib van como texto, las imágenes en base64. Compila un documento a la
vez: si ya hay uno en curso responde 503 con Retry-After.
"""

import base64
import binascii
import ctypes
import json
import os
import re
import secrets
import signal
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ValidationError

TOKEN = os.environ.get("LATEX_TOKEN", "")
LIMITE_SEGUNDOS = int(os.environ.get("LATEX_LIMITE_SEGUNDOS", "90"))
MAX_BYTES = 25 * 1024 * 1024
# Tope del cuerpo HTTP crudo (25 MB en base64 ocupan ~33,3 MB más el JSON): frena
# la lectura por stream antes de cargar solicitudes gigantes en memoria.
MAX_CUERPO_BYTES = 36 * 1024 * 1024
MAX_ARCHIVOS = 200
# Tope de lo que puede escribir TeX en la carpeta del trabajo (PDF, log, auxiliares).
# openout_any=p impide escribir fuera, pero no limita cuánto se escribe dentro.
MAX_SALIDA_BYTES = int(os.environ.get("LATEX_MAX_SALIDA_MB", "200")) * 1024 * 1024
# Un solo trabajo a la vez, y no es por memoria: todos corren con el mismo usuario y
# xdvipdfmx lee /proc/<pid>/cwd, así que un documento podía copiar el que se
# compilaba al lado (pnpm latex:seguridad lo comprueba). Quien llama reintenta.
CONCURRENCIA = threading.BoundedSemaphore(1)

# Rutas relativas simples: sin `..`, sin rutas absolutas y sin archivos ocultos
# (latexmk ignora además cualquier latexmkrc con -norc).
NOMBRE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*(/[A-Za-z0-9][A-Za-z0-9_-]*)*\.(tex|bib|png|jpg|jpeg|pdf)$")
DE_TEXTO = (".tex", ".bib")

# Con -file-line-error: "./secciones/02.tex:12: ..." o "/usr/.../hugo.cls:180: ..."
ERROR_CON_LINEA = re.compile(r"^(?:\./)?([^\s:]+\.(?:tex|cls|sty|bib|def|clo|cfg)):(\d+): (.+)$")
ERROR_SUELTO = re.compile(r"^! (.+)$")
# xdvipdfmx arma el PDF después de TeX: sus errores salen en la consola y no en el log.
ERROR_PDF = re.compile(r"^xdvipdfmx:(?:fatal|error): (.+)$", re.MULTILINE)

# Lo que compila pero se ve mal: texto que se sale del margen o de la página y letras que la fuente no tiene.
DESBORDE = re.compile(r"^Overfull \\([hv])box \((\d+(?:\.\d+)?)pt too (?:wide|high)\)(?:.*?at lines? (\d+))?")
SIN_LETRA = re.compile(r"^Missing character: There is no (\S+)")
MIN_DESBORDE_PT = 5

# Entorno de TeX: fijo y sin nada del servidor (ni LATEX_TOKEN). openin_any y
# openout_any solo frenan a XeTeX: xdvipdfmx lee cualquier ruta absoluta con
# \special{pdf:fstream}, así que TeX no debe poder ver ningún secreto.
# max_print_line evita que TeX corte el log a 79 columnas y parta los errores.
ENTORNO_TEX = {
    "PATH": "/usr/local/bin:/usr/bin:/bin",
    "HOME": "/tmp",
    "LC_ALL": "C.UTF-8",
    "shell_escape": "f",
    "openin_any": "p",
    "openout_any": "p",
    "max_print_line": "10000",
}


def _ocultar_proceso() -> None:
    """Marca el servidor como no volcable: el kernel deja su /proc/<pid>/ (environ,
    mem…) en manos de root, y TeX, que corre con el mismo usuario, no puede leer el
    token desde ahí. Los hijos vuelven a ser volcables al hacer exec, pero su
    entorno es ENTORNO_TEX. Si falla, el servicio no arranca."""
    libc = ctypes.CDLL(None, use_errno=True)
    pr_set_dumpable = 4
    if libc.prctl(pr_set_dumpable, 0, 0, 0, 0) != 0:
        raise OSError(ctypes.get_errno(), "prctl(PR_SET_DUMPABLE, 0) falló")


_ocultar_proceso()

app = FastAPI(title="Compilador LaTeX de Hugo", docs_url=None, redoc_url=None, openapi_url=None)


class Solicitud(BaseModel):
    formato: Literal["pdf", "docx"] = "pdf"
    principal: str = "documento.tex"
    archivos: dict[str, str]


@app.get("/salud")
def salud() -> dict[str, bool]:
    return {"ok": True}


@app.post("/compilar")
async def compilar(request: Request) -> Response:
    # El token y el tamaño anunciado se revisan antes de ocupar un cupo o leer el cuerpo.
    if not TOKEN or not secrets.compare_digest(request.headers.get("authorization", ""), f"Bearer {TOKEN}"):
        raise HTTPException(status_code=401, detail="Token inválido")
    largo = request.headers.get("content-length")
    if largo is not None:
        try:
            anunciados = int(largo)
        except ValueError:
            raise HTTPException(status_code=400, detail="Content-Length inválido") from None
        if anunciados < 0:
            raise HTTPException(status_code=400, detail="Content-Length inválido")
        if anunciados > MAX_CUERPO_BYTES:
            raise HTTPException(status_code=413, detail="La solicitud supera 36 MB")

    # Sin cupo se rechaza antes de recibir el cuerpo: quien llama (Inngest) reintenta
    # más tarde y no acumulamos decenas de MB en RAM mientras XeLaTeX compila.
    if not CONCURRENCIA.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="Compilador ocupado", headers={"Retry-After": "3"})
    try:
        cuerpo = await _leer_cuerpo(request)
        try:
            solicitud = Solicitud.model_validate_json(cuerpo)
        except ValidationError:
            raise HTTPException(status_code=400, detail="Se espera {principal, archivos}") from None
        # La compilación bloquea, así que corre en el pool de hilos y no frena a las demás solicitudes.
        return await run_in_threadpool(_compilar, solicitud)
    finally:
        CONCURRENCIA.release()


async def _leer_cuerpo(request: Request) -> bytes:
    """Lee el cuerpo por trozos y corta enseguida si supera MAX_CUERPO_BYTES."""
    cuerpo = bytearray()
    async for trozo in request.stream():
        cuerpo.extend(trozo)
        if len(cuerpo) > MAX_CUERPO_BYTES:
            raise HTTPException(status_code=413, detail="La solicitud supera 36 MB")
    return bytes(cuerpo)


def _compilar(solicitud: Solicitud) -> Response:
    contenidos = _validar(solicitud)

    with tempfile.TemporaryDirectory(prefix="trabajo-") as carpeta:
        raiz = Path(carpeta)
        for nombre, contenido in contenidos.items():
            destino = raiz / nombre
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_bytes(contenido)

        if solicitud.formato == "docx":
            # En Debian, --sandbox también bloquea la plantilla interna del escritor DOCX.
            # Aislamos la lectura de LaTeX y solo admitimos texto sin recursos externos.
            lectura = ["pandoc", "--sandbox", "--from=latex", "--to=json", "--output=texto.json", solicitud.principal]
            terminado, salida = _ejecutar(raiz, lectura)
            if terminado == "ok":
                contenido = json.loads((raiz / "texto.json").read_bytes())
                if _tiene_recursos(contenido):
                    raise HTTPException(status_code=400, detail="El DOCX solo admite texto")
                escritura = ["pandoc", "--from=json", "--to=docx", "--output=documento.docx", "texto.json"]
                terminado, salida = _ejecutar(raiz, escritura)
            docx = raiz / "documento.docx"
            if terminado == "ok" and docx.exists():
                return Response(content=docx.read_bytes(), media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
            return JSONResponse(status_code=422, content={"errores": [
                {"archivo": solicitud.principal, "linea": None, "mensaje": f"Falló Pandoc ({terminado})"}
            ], "log": salida[-8000:]})

        terminado, salida = _ejecutar(raiz, _latexmk(solicitud.principal))
        base = Path(solicitud.principal).stem
        pdf = raiz / "salida" / f"{base}.pdf"
        log_archivo = raiz / "salida" / f"{base}.log"
        log = log_archivo.read_text(encoding="utf-8", errors="replace") if log_archivo.exists() else salida

        if terminado == "ok" and pdf.exists():
            # json.dumps escapa lo que no es ASCII: cabe en un encabezado HTTP.
            return Response(content=pdf.read_bytes(), media_type="application/pdf", headers={"X-Latex-Avisos": json.dumps(_avisos(log))})

        errores = _errores(log) or [{"archivo": None, "linea": None, "mensaje": f"Al armar el PDF: {m}"} for m in ERROR_PDF.findall(salida)[:5]]
        if terminado == "tiempo":
            errores.insert(0, {"archivo": None, "linea": None, "mensaje": f"La compilación superó {LIMITE_SEGUNDOS} segundos"})
        elif terminado == "tamano":
            limite_mb = MAX_SALIDA_BYTES // (1024 * 1024)
            errores.insert(0, {"archivo": None, "linea": None, "mensaje": f"La compilación escribió más de {limite_mb} MB"})
        if not errores:
            # Sin esto quien escribió el documento lo corregía a ciegas.
            errores.append({"archivo": None, "linea": None, "mensaje": f"Falló sin un error de LaTeX. Lo último que dijo: {salida.strip()[-600:]}"})
        return JSONResponse(status_code=422, content={"errores": errores, "log": log[-8000:]})


def _tiene_recursos(nodo: object) -> bool:
    """Evita que el escritor busque imágenes o inserte instrucciones sin procesar."""
    if isinstance(nodo, dict):
        return nodo.get("t") in ("Image", "RawBlock", "RawInline") or any(_tiene_recursos(v) for v in nodo.values())
    if isinstance(nodo, list):
        return any(_tiene_recursos(v) for v in nodo)
    return False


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


def _latexmk(principal: str) -> list[str]:
    return [
        "latexmk",
        "-norc",
        "-xelatex",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "-file-line-error",
        "-outdir=salida",
        principal,
    ]


def _ejecutar(raiz: Path, comando: list[str]) -> tuple[str, str]:
    """Limita tiempo y espacio para todo el grupo de procesos del conversor."""
    # La salida va a un archivo y no a un pipe: así se puede vigilar el proceso
    # sin leerla y no se bloquea cuando el pipe se llena. Ningún archivo enviado
    # puede llamarse así (NOMBRE no admite .txt).
    consola = raiz / "consola.txt"
    with consola.open("wb") as destino:
        proceso = subprocess.Popen(
            comando,
            cwd=raiz,
            stdout=destino,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            env=ENTORNO_TEX,
            start_new_session=True,
        )
        limite = time.monotonic() + LIMITE_SEGUNDOS
        terminado = None
        while proceso.poll() is None:
            if time.monotonic() > limite:
                terminado = "tiempo"
            elif _tamano(raiz) > MAX_SALIDA_BYTES:
                terminado = "tamano"
            if terminado:
                os.killpg(proceso.pid, signal.SIGKILL)
                proceso.wait()
                break
            time.sleep(0.25)
    salida = consola.read_text(encoding="utf-8", errors="replace")
    return terminado or ("ok" if proceso.returncode == 0 else "error"), salida


def _tamano(raiz: Path) -> int:
    """Bytes en la carpeta del trabajo. Un archivo puede desaparecer mientras se recorre."""
    total = 0
    for archivo in raiz.rglob("*"):
        try:
            total += archivo.stat().st_size if archivo.is_file() else 0
        except FileNotFoundError:
            pass
    return total


def _avisos(log: str) -> list[str]:
    """Problemas de presentación de un documento que sí compiló. Sin repetir y como mucho 10."""
    avisos: list[str] = []
    for linea in log.splitlines():
        if desborde := DESBORDE.match(linea):
            eje, puntos, numero = desborde.groups()
            if float(puntos) < MIN_DESBORDE_PT:
                continue
            donde = f" cerca de la línea {numero}" if numero else ""
            aviso = f"El contenido se sale {puntos} pt {'del ancho' if eje == 'h' else 'del alto'}{donde}"
        elif letra := SIN_LETRA.match(linea):
            aviso = f"La fuente no tiene el carácter {letra.group(1)} y sale en blanco"
        else:
            continue
        if aviso not in avisos:
            avisos.append(aviso)
        if len(avisos) == 10:
            break
    return avisos


def _errores(log: str) -> list[dict[str, object]]:
    """Errores del log con archivo y línea cuando TeX los da. Sin repetir y como mucho 20."""
    errores: list[dict[str, object]] = []
    vistos: set[str] = set()
    for linea in log.splitlines():
        con_linea = ERROR_CON_LINEA.match(linea)
        suelto = ERROR_SUELTO.match(linea)
        if con_linea:
            ruta = con_linea.group(1)
            # Los archivos de TeX Live o de la clase salen con ruta absoluta: dejamos solo el nombre.
            archivo = Path(ruta).name if ruta.startswith("/") else ruta
            error = {"archivo": archivo, "linea": int(con_linea.group(2)), "mensaje": con_linea.group(3)}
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
