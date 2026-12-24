# Formatos del expediente: Hugo llena las plantillas de la ART

Cuando el equipo aprueba la idea de un proyecto en Ideación, Hugo empieza a armar el expediente:
llena con la idea aprobada los formatos oficiales de la ART que aplican al proyecto y los deja en
el expediente, como si alguien los hubiera subido. Cada formato queda **completo** o como
**borrador** con la lista de lo que falta conseguir.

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
  pendientes. La plantilla no se vuelve a llenar sola cuando cambia el modelo: se usa
  *Volver a llenar*.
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

No se llenan en Ideación los que necesitan costos o estudios: presupuesto, cronograma, estructura
de costos y certificado de precios unitarios.

## Flujo

1. Aprobar la idea (`aprobarIdea`, o `revisarIdea`) deja los formatos del proyecto en cola
   (`pendiente`) de inmediato para que la sección *Formatos del expediente* los muestre sin esperar
   al worker y manda el evento `formatos/solicitados`. El botón *Volver a llenar* (`llenarFormatos`)
   hace lo mismo con la última idea aprobada, p. ej. después de elegir la opción para que salga la
   carta. Los formatos que ya no aplican salen de la lista (`prepararFormatos`), y su documento
   sigue en el expediente como cualquier archivo.
2. La función de Inngest `llenar-formatos` (`inngest/functions/llenar-formatos.ts`) deja cada formato
   en pendiente y los llena a la vez, un paso por formato. Si uno agota sus reintentos queda
   `fallido` sin detener a los demás.
3. Por cada formato (`features/formatos/server/llenar-formato.ts`): descarga el original de la biblioteca
   (sincronizado de la ART o subido por el equipo), lo pasa a texto (las celdas de las hojas o los párrafos numerados), el
   agente llenador (`server/agente-llenador.ts`, con la guía de `server/guias.ts`) decide qué
   escribir y qué queda pendiente, se escribe sobre el original y se registra en el expediente.
4. Al terminar se pide la extracción del texto de los documentos nuevos, para que el chat y el
   evaluador los lean.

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
