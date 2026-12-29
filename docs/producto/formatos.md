# Formatos del expediente: Hugo llena las plantillas de la ART

Hugo llena los formatos oficiales de la ART que aplican al proyecto, cada uno en la etapa en que ya
hay con qué llenarlo, y los deja en el expediente, como si alguien los hubiera subido. Cada formato queda **completo** o como
**borrador** con la lista de lo que falta conseguir.

## Cuándo se llena cada uno

| Momento | Formatos |
|---|---|
| Al aprobar la idea | Cuadros de diagnóstico de educación y certificados de la entidad (donde no hay sección Certificados) |
| Al pasar a Estructuración | Matriz de análisis de riesgo |
| Al pasar a Formulación | Plantilla de requerimientos MGA, con el modelo MGA y el presupuesto ya trabajados |
| Al aprobar el documento técnico | Carta de presentación, con el valor y el plazo del presupuesto |

La regla está en `features/formatos/domain/momentos.ts`. Lo que todavía no toca aparece en
*Se llenan más adelante o cuando los pidas* con su motivo, y *Llenar ahora* pide un borrador con lo que haya. Si ese
intento falla, el formato vuelve a esa lista con el error y no cuenta como algo por atender
(`domain/vista.ts`).

Al avanzar de etapa solo se llena lo que falta o falló. Un formato que ya está listo, también un
borrador adelantado, no se vuelve a llenar solo, para no reemplazar lo que el equipo trabajó: se usa
*Rehacer*.

## Lo que el equipo ya trajo

Antes de llenar un formato, Hugo mira si el equipo ya lo tiene en el expediente, subido a mano o desde
Drive (`data/listar-soportes.ts`). Lo reconoce por el nombre del archivo, con el `reconocer` de cada
formato en el catálogo: la plantilla MGA, la matriz de riesgo, la carta de la fase, la encuesta y los
cuadros de diagnóstico. Los certificados de la entidad todavía no se reconocen. Si está, no lo llena:
sale en *Ya están en el expediente* con sus archivos, y *Llenar de todos modos* pide uno de Hugo. Lo
que escribió Hugo no cuenta como traído por el equipo. Un archivo cuyo nombre no diga qué es no se
reconoce.

La encuesta de diagnóstico no se llena sola aunque falte, porque se completa en campo en cada
institución. Se pide con *Llenar ahora* (`soloAPedido` en el catálogo).

## Qué formatos llena

La lista sale de `formatosDelProyecto` (`features/formatos/domain/catalogo.ts`), con lo que eligió el equipo
o, donde no eligió, con la clasificación que propuso la idea:

- **Plantilla de requerimientos MGA** (Excel): nombre, plan de desarrollo, problemática,
  participantes, población, objetivos, alternativa, localización, cadena de valor y riesgos. No toca
  presupuesto, necesidades, indicadores ni fuentes de financiación. Si el proyecto ya tiene
  [modelo MGA](modelo-mga.md), la problemática, los participantes, la población (con la fuente de
  cada cifra), los objetivos, la cadena de valor, la alternativa y los riesgos salen del modelo y
  pisan lo que haya escrito Hugo (`domain/plantilla-mga.ts`). Lo que no cabe en las casillas (más de
  cinco causas directas, más de ocho participantes, más de tres productos por objetivo, de cuatro
  actividades por producto, de dos alternativas o de los riesgos de cada sección) queda en los
  pendientes. La plantilla no se vuelve a llenar sola cuando cambia el modelo: se usa *Rehacer*.
- **Matriz de análisis de riesgo** (Anexo 8, Excel). Es la de riesgo de desastres (amenazas y
  vulnerabilidad), distinta de los riesgos del modelo: la sigue llenando Hugo. En Reconstrucción se llena la de la modalidad
  ordinaria con una nota para verificarla contra el Anexo 8 del Manual OXI-R, que no está en la
  biblioteca.
- **Carta de presentación** (Word), por fase y opción: Anexo 6 o 19 en prefactibilidad, carta de
  factibilidad o Anexo 22 en factibilidad. Sin opción de vinculación queda para después. En
  Reconstrucción también, porque la biblioteca no tiene los Anexos 9 y 10 del Manual OXI-R.
- **Certificados de la entidad territorial** (Word): alcalde y planeación municipal, o gobernador y
  planeación departamental si la entidad es la gobernación o el proyecto cubre varios municipios.
  Secretaría de educación en la línea de educación. Plan de vida o de etnodesarrollo si la idea habla
  de comunidades étnicas. Si la modalidad tiene paquete en la carpeta Certificados (hoy
  Reconstrucción), no se llena ninguno aquí: los redacta Hugo con el expediente allí (ver
  [Certificados](certificados.md)). Lo decide `certificadosEnSeccionPropia` con el catálogo de
  certificados, para que un certificado no tenga dos dueños.
- **Diagnósticos de educación** (Word y Excel), en la línea de educación con dotación.

No se llenan aquí los que salen de costos o estudios: presupuesto, cronograma, estructura
de costos y certificado de precios unitarios.

## Flujo

1. Aprobar la idea (`aprobarIdea`, o `revisarIdea`) deja en cola (`pendiente`) los formatos que tocan
   en Ideación, para que la sección *Formatos* los muestre sin esperar al worker, y manda el evento
   `formatos/solicitados` con la idea. Pasar a Estructuración (`actualizarProyecto`), pasar a
   Formulación (`evaluar-completitud`) y aprobar el documento técnico (`revisarDocumento`) mandan el
   mismo evento sin la idea: se usa la última aprobada y solo se llena lo que falta. *Llenar formatos*
   (`llenarFormatos`) sale cuando no se ha llenado ninguno. *Reintentar*, *Rehacer* y *Llenar ahora*
   (`rehacerFormato`) piden uno solo. Los formatos que ya no aplican salen de la lista (`prepararFormatos`), y su documento
   sigue en el expediente como cualquier archivo.
2. La función de Inngest `llenar-formatos` (`inngest/functions/llenar-formatos.ts`) deja cada formato
   en pendiente y los llena a la vez, un paso por formato. Si uno agota sus reintentos queda
   `fallido` sin detener a los demás. *Detener* (`detenerFormatos`) cancela los que están en cola o
   llenándose, corta la llamada al modelo y deja los listos. Los detenidos se reintentan uno a uno.
   Si el proyecto avanza de etapa, entran otra vez con lo que falta.
3. Por cada formato (`features/formatos/server/llenar-formato.ts`): descarga el original de la biblioteca
   (sincronizado de la ART o subido por el equipo), lo pasa a texto (las celdas de las hojas o los párrafos numerados), el
   agente llenador (`server/agente-llenador.ts`, con la guía de `server/guias.ts`) decide qué
   escribir y qué queda pendiente, se escribe sobre el original y se registra en el expediente.
4. Al terminar se pide la extracción del texto de los documentos nuevos, para que el chat y el
   evaluador los lean.

Hugo también recibe el [alcance](alcance.md#al-llenar-los-formatos) confirmado, que manda sobre la idea.

## Cómo se escribe sin dañar el formato

- **Excel** (`server/xlsx.ts` lee y filtra, `src/lib/documentos/escribir-xlsx.ts` escribe): se lee con SheetJS y se escribe editando el XML de cada hoja, porque
  SheetJS Community no conserva los estilos al guardar. Solo se escribe en celdas vacías, en
  marcadores (`<...>`, `……`, `XXX`) o en los rangos de datos de ejemplo que declara el formato. Nunca
  sobre una fórmula ni un rótulo. Una celda combinada se escribe en la primera. El libro queda
  marcado para recalcular al abrir.
- **Word** (`src/lib/documentos/docx.ts`): el llenador devuelve el texto completo de cada párrafo que cambia y se
  reparte palabra por palabra entre los fragmentos del original. Lo que no cambia conserva su formato
  y lo nuevo toma el del marcador que reemplaza. Los modelos de certificado traen la ficha del
  proyecto de ejemplo como imagen: el llenador la reemplaza por la identificación del proyecto.

## Dónde queda

Tabla `formatos_llenados`, una fila por formato y proyecto: estado (`pendiente`, `llenando`,
`listo`, `fallido`), documento del expediente, pendientes, celdas o párrafos llenados, modelo y
consumo de tokens. Volver a llenar un formato reemplaza su documento anterior. Si alguien lo quita
del expediente, la fila queda sin documento.
