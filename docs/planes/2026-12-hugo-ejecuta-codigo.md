# Hugo ejecuta código: piloto en Ideación y Estructuración con Docker local

**Estado:** encendido en producción con Vercel Sandbox desde el 2026-12-25, en el plan Hobby y con el uso
de datos para entrenar modelos desactivado en el equipo de Vercel.

## Qué hace

`ejecutarCodigo` (`src/features/expediente/server/herramienta-codigo.ts`) recibe un script de Python y los
nombres de los archivos. Copia los originales del expediente, y de un PDF o un Word también el texto
extraído, y devuelve lo que imprime el script o su error para que Hugo lo corrija. Un `.xlsx`, `.pdf` o
`.png` que el script deje en `salida/` queda como descarga. `calcularTablasExpediente` y `cruzarTablasExpediente`
siguen siendo la primera opción, porque avisan de filas ambiguas o sin pareja.

Está en los hilos de Ideación (antes y después de tener idea) y de Estructuración. La generación de
la idea, el validador y los hilos de Formulación no la usan. En Ideación, las cifras que calcula un script
quedan como cuentas de la idea y el validador las reconoce (`cifrasDeCodigo` en
`src/features/ideacion/domain/calculos.ts`). Un número que ya venía escrito en el código no cuenta.

## Aislamiento

En local, cada ejecución abre un contenedor nuevo (`src/lib/codigo/ejecutor.ts`) y lo borra al terminar: sin
red, sin variables de entorno, sin carpetas montadas, sin root, con el sistema en solo lectura,
2 GB de memoria y 60 segundos. `pnpm codigo:seguridad` lo comprueba contra Docker real. La app
rechaza `CODIGO_IMAGEN` en Vercel.

En producción cada ejecución abre una microVM de Vercel (`src/lib/codigo/sandbox-vercel.ts`) con la misma
imagen y la borra al terminar: sin red desde que se crea (`deny-all`), sin variables de entorno y sin guardar su
disco. Cambian dos cosas frente a Docker: tiene 4 GB, porque Vercel da 2 GB por vCPU, y su disco se puede
escribir.

Vercel corre los comandos con el usuario de la imagen pero con todas las capacidades de root, así que un
script podía escribir archivos ajenos. Por eso el corredor arranca con `setpriv`, que las quita. Lo encontró
`pnpm codigo:seguridad` el 2026-12-25.

## Cómo se prende

1. `pnpm codigo:construir`
2. `CODIGO_IMAGEN=gestor-proyectos-codigo` en `.env.local` y reiniciar `pnpm dev`.

## Cómo se prende en producción

Decidido el 2026-12-23: Vercel Sandbox, porque la app ya está en Vercel y cada script corre en su propia
microVM. Un servicio en Render quedaría vivo entre ejecuciones y habría que aislar los expedientes a mano.
E2B queda como alternativa. En Hobby hay 5 horas de CPU al mes. Al agotarlas Vercel deja de crear sandboxes,
no cobra, y Hugo sigue con las otras herramientas.

1. Antes de usar expedientes reales, desactivar en los ajustes del equipo de Vercel el entrenamiento con
   el contenido: en Hobby los términos lo permiten por defecto. Hobby tampoco admite uso comercial.
2. Con la CLI de Vercel, desde la raíz y sin aceptar que escriba en `.env.local`: `vercel link`,
   `vercel vcr login docker` y `vercel vcr build docker services/codigo gestor-codigo:v1 --push`.
3. Esperar a que la imagen quede en `Ready` y copiar su digest.
4. `CODIGO_VERCEL_IMAGEN=gestor-codigo@sha256:<digest> pnpm codigo:seguridad`. Tienen que pasar todos los casos.
   Mirar también cuánto tarda en abrir. Fuera de Vercel hace falta `VERCEL_OIDC_TOKEN`, que da
   `vercel project token gestor-proyectos`.
5. Poner `CODIGO_VERCEL_IMAGEN` en las variables de producción de Vercel y volver a desplegar. Para apagarlo,
   quitarla y volver a desplegar.

### Cambiar la imagen

Así se publicó la `v4` el 2027-01-01, salvo `pnpm test:db`, que ese día faltó. No hace falta `vercel link`: con `--scope <equipo> --project gestor-proyectos` en cada comando, la
CLI no escribe nada en la carpeta.

1. `vercel vcr login docker` y `vercel vcr build docker services/codigo gestor-codigo:vN --push`. El digest completo sale
   con `vercel vcr tag inspect gestor-codigo vN`.
2. `pnpm codigo:seguridad` contra Vercel, como en el paso 4 de arriba. Los 26 casos juntos pasan el cupo por minuto de Hobby: los que
   den 429 se repiten aparte, y tienen que pasar.
3. Uno o dos pedidos con Hugo desde local, con `CODIGO_VERCEL_IMAGEN` en el entorno. Abrir los archivos.
4. `pnpm quality` y `pnpm test:db`.
5. Cambiar `CODIGO_VERCEL_IMAGEN` en Production y enseguida el push a `main`. La variable solo vale desde el siguiente despliegue, así la
   app y la imagen entran a la vez.
6. Mirar que el despliegue quede en `Ready` y que las comprobaciones de GitHub pasen: Vercel no las espera.

Para devolverse hay que devolver la app y el digest anterior a la vez.

### Prueba del 2026-12-25

Imagen `gestor-codigo@sha256:aabb55df20be601de3a160109d7216785c2af430c83f5ebfbed71870e5210db0`. Pasan los 14
casos y los más simples tardan unos 3 segundos, con la apertura incluida. En Hobby Vercel abre unas 10 microVM por minuto: al
pasarse, `correrEnVercel` espera y lo intenta hasta cuatro veces.

Con DeepSeek, desde local contra Vercel y con el expediente de Risaralda, acertó 2 de 2 preguntas de
`test/fixtures/chat-codigo-risaralda.json` (41 y 44 segundos). Un Excel de 306 sedes con resumen por
municipio tardó 81 segundos, y sus 91 fórmulas dieron lo mismo al recalcularlas.

## Medición del 2026-12-23 en Estructuración

DeepSeek V4.1 Flash en DeepInfra, esfuerzo por defecto, expediente de Risaralda (222 documentos). Son
12 preguntas con 3 repeticiones: las 8 de `test/fixtures/chat-codigo-risaralda.json` y 4 de
`test/fixtures/chat-expediente-risaralda.json`.

| | Sin código | Con código |
|---|---|---|
| Correctas | 34 de 36 | 36 de 36 |
| Segundos por turno (promedio y máximo) | 24 y 87 | 13 y 34 |
| Tokens de entrada | 277.413 | 217.757 |
| Tokens de salida | 4.097 | 1.944 |

- Uno de los dos fallos sin código es del calificador: Hugo dijo «radioenlace» y el caso espera
  «Radio». El otro es real: contó 15 sedes en rojo con equipos y son 10.
- La diferencia de aciertos es de una corrida, muy poca para afirmar que Hugo acierta más. Lo
  claro es el tiempo: la mediana de matrícula rural pasó de 84 a 7 segundos.
- En las cuatro preguntas simples no usó código en ninguna corrida.
- Todas las preguntas son del mismo expediente y sobre hojas ordenadas, con un código DANE por sede.

## Medición del 2026-12-23 en Ideación

Mismo modelo y expediente, con `--fase ideacion`: 5 preguntas con 2 repeticiones. Con y sin código
acertó 10 de 10. El turno bajó de 35 a 15 segundos en promedio, y los tokens de salida de 5.956 a 2.010.

## Excel a la medida y revisión de un presupuesto, 2026-12-23

En Ideación, con DeepSeek, sobre una base temporal. Los datos de los Excel se compararon fila por
fila con los originales.

| Pedido | Resultado |
|---|---|
| Consolidado por municipio | 2 de 2, 12 municipios y total sin errores |
| Resumen y una hoja por municipio | 306 sedes bien en los 2, pero con fórmulas malas en el resumen de los 2 |
| Sedes verdes con equipos y sin mueble | 2 de 2, 55 sedes sin errores y en orden |
| Presupuesto corregido con diferencias | 2 de 2, 65 ítems y total sin errores |

Cada Excel tardó entre 31 y 72 segundos. En dos de los ocho pedidos Hugo llamó a `editarFicha` sin que se lo
pidieran. Con una regla nueva en `REGLA_CODIGO` bajó, pero no desapareció: volvió a pasar una vez, para
corregir la nota de una fuente.

### Los datos se veían bien y las fórmulas no

La primera revisión miró los valores guardados. Una traza de Qwen mostró que eso no basta: la hoja decía
1.182 estudiantes y su fórmula sumaba la columna de al lado, así que Excel mostraría 538 al recalcular. Al
recalcular los archivos anteriores, 2 de los 8 de DeepSeek tenían el mismo tipo de error: el resumen
sumaba también la fila de total de cada hoja y daba el doble.

Tampoco bastó una regla para el código DANE: 3 de 6 archivos titularon como código de la sede el de la
institución. Por eso `corredor.py` comprueba cada Excel antes de entregarlo:

- Lo recalcula con LibreOffice, y no sale si una fórmula no da el valor guardado.
- No sale si una columna de código DANE repite el código en sedes distintas.

Hugo recibe las celdas o columnas malas y lo corrige en el mismo turno. El recálculo tarda cerca de un segundo
por archivo. LibreOffice sube la imagen de 536 MB a 1,14 GB.

Con los dos controles, el pedido de una hoja por municipio salió bien en 4 de 4 con DeepSeek (47 a 76
segundos) y en 2 de 2 con Qwen local (unos 4 minutos): 306 sedes, matrícula, equipos y códigos correctos.

### Resúmenes con números fijos, 2026-12-25

El primer Excel pedido en producción salió con los datos bien, pero con los conteos por municipio escritos como
números: no cambiaban al corregir una sede. El recálculo no lo detecta, porque ahí no hay fórmula. `REGLA_CODIGO`
pide ahora COUNTIFS y SUMIFS sobre la hoja de detalle. Es una regla, no un control: Hugo puede no cumplirla.

Con DeepSeek, en Ideación y con el mismo pedido, 1 de 3 salió con números fijos sin la regla y 0 de 6 con ella.
En tres de esos seis se cambió la habitabilidad y la matrícula de una sede, y los totales del resumen se actualizaron.

El presupuesto es de prueba, ordenado, con 65 ítems y 8 errores puestos a propósito. Con código Hugo
encontró los 8 y dio bien los valores en 3 de 3. Sin código lo hizo en 1 de 3: en una no vio un ítem
mal multiplicado y en otra dio mal el IVA y el total corregidos.

## Gráficas en PDF y PNG, 2026-12-27

A un pedido de «una gráfica en matplotlib, en un PDF» Hugo contestó con un Excel: la imagen no traía
matplotlib y el corredor solo dejaba salir `.xlsx`. Además, el visor mostraba vacía la hoja con las gráficas.

- La imagen trae matplotlib con un estilo propio (`services/codigo/matplotlibrc`) y la letra Carlito.
- Salen hasta 6 archivos `.xlsx`, `.pdf` o `.png`, de 10 MB cada uno y 30 MB en total. El corredor comprueba
  que el contenido sea del tipo que dice la extensión.
- Una gráfica en PNG puede ir dentro de un documento de `generarDocumento`. Ver
  [Documentos de Hugo](../producto/documentos-de-hugo.md).
- El visor dibuja las gráficas de los Excel (`src/lib/documentos/grafico-xlsx.ts`): barras, líneas, áreas,
  tortas y anillos. De las demás dice que se ven en Excel.

Probado solo con Qwen local, en Ideación y con el expediente de Risaralda. El mismo pedido dio un PDF con sus
gráficas (58 y 71 segundos). Una ficha con la gráfica adentro salió con dos errores en las primeras pruebas: la fuente montada
sobre el eje y «Sin concepto: 0» donde eran 67, porque pandas descarta las celdas vacías al agrupar. Con las
reglas nuevas de `REGLA_CODIGO`, 3 de 3 dieron 159, 54, 26 y 67. Son reglas, no controles: en una prueba Hugo
mezcló sedes y docentes en una gráfica aunque se le pide no hacerlo.

En producción del 2026-12-27 al 2027-01-01 con `gestor-codigo:v3`, que pasó los 19 casos contra Vercel:
`gestor-codigo@sha256:b9d2b00aec66417f433e64ecc65f18f77ab61750a9b82b93e6e10d38dd5d25da`. Una imagen nueva va antes
o junto con la app, porque las instrucciones de Hugo cuentan con lo que trae. La `v2`, sin la revisión de las
gráficas, es `gestor-codigo@sha256:19c0004a7b9b4978279e26e55f568dbbd925c04c973709f3d0011ead969ece52`.

### La explicación montada sobre las barras, 2026-12-27

Al pedir «que explique brevemente abajo de cada gráfica», Qwen escribió el párrafo dentro de matplotlib en una
coordenada adivinada y lo entregó encima de las barras. Hugo no ve lo que dibuja. Tampoco tenía el script del turno
anterior: rehízo todo y 4 de sus 8 ejecuciones fallaron.

- `services/codigo/hugo_graficas.py` revisa cada gráfica al guardarla. Si un texto se corta, se monta sobre otro
  o tapa una barra, el script falla y dice cuál. No revisa tortas, líneas ni textos inclinados.
- El texto que explica una gráfica va por `generarDocumento`, debajo de la imagen (`textoDespues`).
- Junto a cada archivo hecho con código queda su script. `leerDocumentoGenerado` lo devuelve para partir de él.

## Excel revisados por tres agentes, 2027-01-01

Paula y Sara necesitan que los Excel de Hugo salgan bien a la primera. Tres agentes (Claude, Codex y Antigravity) diagnosticaron,
construyeron y atacaron lo de los otros. Se midió con 29 pedidos sobre libros inventados, DeepSeek y esfuerzo Medio.

| | Antes | Ahora |
|---|---|---|
| Examen 1: seis pedidos, tres veces | 14 de 18 | 18 de 18 |
| Examen 2: seis pedidos que nadie vio al programar, tres veces | 16 de 18 | 17 de 18 |
| Fallos en otros 17 pedidos, dos veces | 50 | 24 |
| Tiempo medio en esos 17 | 49 s | 37 s |

El que falló en el examen 2 lo había aprobado el calificador. Hugo repitió en 2026 la matrícula de 2025 de una sede que ya no estaba, y
dijo que once sedes tenían los tres años. `generarExcel` ya lo devuelve: en 208 llamadas guardadas señala solo esa. El pedido se repitió
12 veces y salió bien.

**Lo que trae la imagen nueva**, además de lo de [Documentos de Hugo](../producto/documentos-de-hugo.md):

| Archivo | Qué hace |
|---|---|
| `libro_excel.py` | Lee el libro por dentro y encuentra de qué original salió |
| `revision_excel.py` | Compara con el original, recalcula las fórmulas y dice qué está mal |
| `escribir_excel.py` | Escribe lo que openpyxl no sabe: el valor de cada fórmula, los rangos que crecen y el ajuste de página |
| `hugo_pandas.py` | Detiene una suma o un cruce que se saltaría cifras escritas como texto, y dice cómo convertirlas |
| `hugo_celdas.py` | Acepta en xlsxwriter los nombres de formato de CSS y de openpyxl |

**Una imagen nueva y la app van en el mismo despliegue.** Las instrucciones de Hugo cuentan con lo que trae, y el corredor cambió lo que
devuelve. Antes de subirla: `pnpm codigo:construir`, `pnpm codigo:pruebas` y `pnpm codigo:seguridad`.

Es `gestor-codigo:v4`, `gestor-codigo@sha256:a8ae34cee81eb5cdd8313253fa2ab47d2151ad25e48079f82aaed45132c90730`. Pasó los 26 casos contra
Vercel. Tres se repitieron aparte, porque los 26 juntos pasan el cupo por minuto de Hobby. Desde local, Hugo hizo con ella tres Excel
en 30, 53 y 103 segundos, y los tres quedaron bien al abrirlos. Para devolverse: el commit anterior de la app y la `v3` a la vez.

Lo que se probó y se quitó: una librería propia para hacer Excel, redondear los pesos y proteger las hojas. Los controles que daban
avisos falsos se corrigieron o se quitaron. También quedó por fuera devolver un promedio, un mínimo o un conteo escritos a mano: ese error
no salió en ninguno de los 1.169 libros guardados.

**Aprobar el examen no bastó.** El calificador daba por buenos casi todos estos errores, que salieron al abrir los Excel y mirar sus
páginas. Casi todos pasaron una sola vez, y todos tienen control:

- Cifras: una columna «con IVA» que solo traía el 19 %, estudiantes por docente en 0, un IVA de 0,19 % y una matrícula sin fuente.
- Lo que se lee: «Administración (22%)» junto a una cuenta con 18 %, el rótulo «Total» una fila arriba, un factor de 1,63 que se veía 2,
  códigos DANE con «.0» y fechas como 04/07/Sunday.

La nota de un caso también estaba mal: decía 48 sedes y eran 31. Hay que abrir los Excel, y recalcular las notas desde los originales.

Lo que ningún control ve, anotado también en `test/errores-plantados.test.ts`:

- Una cifra mal escrita en la respuesta aunque el Excel esté bien.
- `float("1.187")`, que puede ser mil ciento ochenta y siete o uno con decimales.
- Una columna escrita a mano que sale de una condición o de tres columnas o más.
- En un Excel hecho con código, una columna «con IVA» que solo trae el impuesto. En `generarExcel` sí se ve.
- Un libro rehecho que cambia de nombre, de hoja y de filas.
- Una cifra que se ve «###» porque la columna es angosta. Pasó en 3 libros nuevos de las últimas tres mediciones.
- Un conteo con formato de pesos, como «$8» ítems.

No se ha abierto ninguno en Microsoft Excel: las fórmulas se recalculan con LibreOffice y el orden del archivo se comprueba contra el esquema.

## Pendiente

- Ver los primeros Excel que pidan Paula y Sara en producción. Con la `v4` solo se probó desde local contra Vercel.
- Abrir en Microsoft Excel uno hecho por Hugo.
- Decidir si Vercel espera las comprobaciones de GitHub antes de desplegar.
- Probar en producción el pedido de gráficas con DeepSeek.
- Medir con otro expediente, con hojas desordenadas y un presupuesto real. Con el modelo local solo se midió un pedido de Excel.
- Vigilar el consumo de CPU en Vercel el primer mes: Hobby trae 5 horas.
- Llevarlo a los demás chats si se mantiene la mejora.
