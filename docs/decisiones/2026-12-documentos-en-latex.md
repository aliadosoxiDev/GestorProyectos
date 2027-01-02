# Los documentos de formulación se escriben en LaTeX y se compilan en un servicio aparte

**Fecha:** diciembre de 2026.

## Decisión

El documento técnico de la etapa de Formulación se genera en LaTeX y se compila con XeLaTeX en un
servicio propio (`services/latex/`), desplegado en Render. Hugo sigue en Vercel y le pide el PDF al servicio
por HTTP. La compilación no corre dentro de Next.js ni en funciones de Vercel.

## Por qué LaTeX

- La plantilla de documento técnico de la biblioteca (`13. Plantilla Documento Técnico.docx`) es
  genérica: fija la estructura de capítulos, no un formato de Word que haya que respetar.
- LaTeX da control total de la presentación (portada, tablas que se parten entre páginas,
  numeración, índice) y los modelos lo escriben con soltura.
- Los árboles de problemas y de objetivos salen de los datos con `forest`, sin dibujar imágenes.
- La fuente es texto: se versiona, se compara entre versiones y se valida por sección.

## Por qué un servicio aparte

- TeX Live no corre dentro de Node. Meterlo en una función de Vercel obliga a cargar un binario y
  sus paquetes en cada arranque en frío.
- Un contenedor propio fija la versión de TeX Live y los paquetes, compila sin red y se puede
  cambiar (otro motor, `pandoc` para un `.docx`) sin tocar la app.
- El LaTeX lo escribe un modelo a partir de documentos de terceros. Compilarlo es ejecutar código,
  y eso queda aislado del resto del sistema.

## Cómo funciona

- **Imagen** (`services/latex/Dockerfile`): Debian con TeX Live de sus paquetes, solo lo que usa la clase,
  Lato y otras diez letras, y un servicio FastAPI (`services/latex/servicio.py`).
- **API**: `POST /compilar` con `Authorization: Bearer <LATEX_TOKEN>` recibe el archivo principal
  y los demás (`.tex` y `.bib` en texto, imágenes en base64). Devuelve el PDF, o `422` con los
  errores del log (archivo, línea y mensaje) para que el agente corrija la sección. `GET /salud`
  responde sin token.
- **Clase** (`services/latex/clase/hugo.cls`): portada, datos generales, títulos, tablas
  (`tablahugo`), figuras con fuente y árboles (`\arbolproblemas`, `\arbolobjetivos`, que se
  reducen solos a `\linewidth` cuando tienen muchas ramas en paralelo). La presentación vive en la
  clase y el contenido llega por secciones.
- **Despliegue**: Render lo construye desde `render.yaml` y lo actualiza con cada push que cambie
  `services/latex`. En el plan gratuito se duerme y tarda cerca de un minuto en responder la primera solicitud.
- **Piloto**: `pnpm latex:start` levanta el servicio en `http://localhost:8891`,
  `pnpm latex:piloto` compila `services/latex/ejemplo/` y `pnpm latex:seguridad` corre las pruebas de
  regresión contra el servicio.

## Seguridad

- Sin shell-escape, y `openin_any=p` y `openout_any=p`: XeTeX no lee ni escribe fuera del
  directorio del trabajo. Eso no alcanza a `xdvipdfmx`, que arma el PDF: con
  `\special{pdf:fstream}` mete en el PDF cualquier archivo que pueda leer el usuario del
  servicio. Por eso se trata como legible todo lo que ve ese usuario, y lo único secreto, el
  token, queda fuera de su alcance:
  - TeX corre con un entorno fijo (`ENTORNO_TEX` en `services/latex/servicio.py`) y no hereda nada del
    servidor.
  - El servidor se marca como no volcable (`prctl(PR_SET_DUMPABLE, 0)`), así que su
    `/proc/<pid>/environ` solo lo lee root.
  - `pnpm latex:seguridad` comprueba que el token no salga en la respuesta.
- `latexmk -norc`, para que un `latexmkrc` enviado no ejecute Perl. Los nombres de archivo se
  limitan a rutas relativas simples con extensiones conocidas.
- Cada trabajo corre en un directorio temporal, con un usuario sin privilegios, un límite de
  tiempo (`LATEX_LIMITE_SEGUNDOS`, 90 por defecto) que mata el grupo de procesos y un tope de
  25 MB de archivos decodificados por solicitud (36 MB de cuerpo HTTP crudo, cortado por stream).
- TeX puede escribir como mucho `LATEX_MAX_SALIDA_MB` (200 por defecto) en la carpeta del trabajo.
  Si se pasa, se mata igual que por tiempo.
- Una sola compilación a la vez. Las demás reciben `503` con `Retry-After` antes de leer el cuerpo,
  y la app espera su turno (`src/lib/documentos/compilador-latex.ts`). Hasta el 2026-12-28 eran dos, y se
  comprobó que un documento podía copiar en su PDF el `.tex` del otro: corren con el mismo usuario
  y `xdvipdfmx` lee `/proc/<pid>/cwd`. No subir el número sin darle a cada trabajo su propio usuario.
- El texto de la BD que va dentro del documento pasa por `escaparLatex` (en línea: datos del
  proyecto, celdas, ramas de los árboles) o `escaparLatexParrafos` (bloques de varios párrafos) en
  `src/lib/latex.ts`.
- XeLaTeX y no LuaLaTeX: `\directlua` daría acceso a Lua.
- La clase desactiva los atajos de babel (`es-noshorthands`): con ellos, `"u` en el texto daba
  `ü`.

## Qué escribe el agente

Una lista negra de comandos (`\input`, `\write`, `\catcode`…) no sirve como defensa, porque TeX
la evade con `\csname` o cambiando catcodes. Por eso el agente formulador no escribe LaTeX:
entrega el documento como datos (párrafos, listas, tablas y árboles) y la app los convierte con
`escaparLatex` en `src/features/formulacion/documento-latex.ts`. Ver
[Formulación](../producto/formulacion.md).

**Excepción desde el 2026-12-28:** en los hilos de un proyecto Hugo sí escribe LaTeX, con
`generarLatex`, para diseños que no caben en `generarDocumento`. No hay lista negra: la defensa es el
aislamiento de la sección anterior, que ya daba por hostil la fuente. El documento técnico sigue
saliendo de datos. Ver [Documentos de Hugo](../producto/documentos-de-hugo.md#latex-propio).

## Otro modelo mira cada PDF

**Desde el 2026-12-28.** Hugo puede escribir el documento entero, y después de compilar otro modelo compara la página con lo
que pidió el equipo (`src/features/conversaciones/server/ver-documento.ts`).

- **Por qué otro modelo:** DeepSeek, el de producción, ve imágenes pero no abre un PDF. Haiku ya se usaba para el OCR y lee el PDF directo,
  sin convertirlo a imagen. En local mira el modelo del worker, si ve.
- **Por qué contra el mensaje del equipo:** Hugo daba por hecho lo que había escrito. Ver
  [el incidente](../incidentes/2026-12-hugo-dijo-que-un-cambio-quedo-y-no.md).
- **Qué cuesta:** una llamada a Haiku por cada PDF compilado, y otra al volver a entregar uno de antes.
- **Si falla o falta la llave,** el PDF sale igual y Hugo dice que nadie lo miró.
- **Letras:** de los paquetes de Debian, menos EB Garamond, que va en `services/latex/letras/` porque a la negrita de Debian
  le falta la ñ. Las copias en `woff` se borran: `xdvipdfmx` no las admite.

## Pendiente

- Imágenes en el documento (mapas, fotos del expediente): la clase tiene `\figura`, pero el agente
  todavía no las usa.
- La identidad visual definitiva (fuente y colores de Sara). La clase usa Lato y la paleta de la
  app.
