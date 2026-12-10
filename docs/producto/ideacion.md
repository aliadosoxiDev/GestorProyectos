# Ideación: agente de ideación y validador

Cuando un proyecto no llega con expediente, entra a **Ideación** y Hugo arma la idea desde lo que
haya: la necesidad y el territorio de la ficha, lo que el equipo suba y lo que encuentre en
internet. Un segundo agente la valida antes de que una persona la apruebe. Si el proyecto ya trae
expediente, se crea en Estructuración y no pasa por aquí.

## Flujo

1. En la página de Ideación (`/proyectos/[id]/ideacion`), *Idear con Hugo*, con indicaciones
   opcionales. Solo en estado `ideacion` y con una sola ideación corriendo por proyecto.
2. La función de Inngest `idear-proyecto` (`inngest/functions/idear-proyecto.ts`):
   - **Investiga** el territorio en internet (`features/ideacion/server/investigar.ts`): la
     necesidad tal como la escribió el equipo y sus indicadores, población, planes de desarrollo,
     emergencias declaradas que toquen la necesidad y proyectos parecidos. No busca si el
     territorio es ZOMAC o PDET: eso sale de la tabla oficial. Hasta 8 búsquedas, que se cobran aparte de los tokens.
     Con DeepSeek (`IA_PROVEEDOR=deepinfra`) o el worker local, el modelo busca con las
     herramientas `buscar_web` y `leer_pagina` (`lib/ai/busqueda-local.ts`) sobre Tavily
     (`TAVILY_API_KEY`) o, sin esa llave, el SearXNG local (`pnpm searxng:start`, `SEARXNG_URL`):
     hasta 8 búsquedas y 16 páginas leídas, y al menos 3 búsquedas antes de poder terminar (sin
     eso Qwen contesta de memoria). Sin ninguno de los dos no hay búsqueda y el ideador
     trabaja con lo demás. Al terminar de buscar, una llamada aparte entrega el informe como
     salida estructurada (secciones con hallazgos, cada uno con su URL, y vacíos), y el código
     lo pasa a Markdown (`features/ideacion/investigacion.ts`). El texto que el modelo escribe
     mientras busca se descarta. Un hallazgo que cita una URL que no salió en las búsquedas
     pierde la fuente. Todo lo que queda sin URL va a la lista *Sin confirmar* junto con los vacíos.
   - **Idea** (`server/agente-ideador.ts`): con la investigación, los documentos subidos y la
     biblioteca (normativa de la modalidad, estructura de la MGA y, si hay línea, su sección del
     Anexo 1) propone el perfil de la idea. Si el proyecto no tiene modalidad elegida, recibe la
     normativa de las dos: ninguna va por defecto. La modalidad sale de la necesidad, nunca al
     revés. El ideador no cambia el problema que escribió el equipo para que encaje en una
     modalidad o en una emergencia. Cuando la necesidad tiene causas que Obras por Impuestos no
     financia (la deserción escolar, por ejemplo), el problema central es la parte que la obra o
     la dotación resuelve, nombrada junto con la necesidad, y la necesidad completa queda entre
     los efectos. El ideador y el validador aplican la misma regla, para que la alternativa
     resuelva el problema entero sin que el validador lo lea como un cambio de problema.
   - **Territorio**: si un municipio es ZOMAC o PDET lo dice la tabla de
     `features/catalogos/territorios-oxi.ts` (344 municipios ZOMAC del Decreto 1650 de 2017 y
     170 PDET del listado de la ART), nunca la memoria del modelo. El ideador y el validador la
     reciben completa por departamento, y la ficha trae la focalización de los municipios que
     eligió el equipo. Un municipio fuera de la tabla queda con la elegibilidad por sustentar
     (Anexo 3 del Manual Operativo), y el validador marca como dato inventado una clasificación
     que la tabla contradice.
   - **Pregunta** si hace falta. En la primera versión, y una sola vez por ideación, el ideador
     puede devolver hasta 3 preguntas (`MAX_PREGUNTAS`) en vez del perfil, cada una con su porqué
     y de 2 a 4 opciones (`features/ideacion/preguntas.ts`). Solo pregunta lo que cambia el
     perfil de fondo y no resuelven la ficha, los documentos, la investigación ni la norma. La
     ideación queda en `esperando_respuestas` y la función se pausa con `step.waitForEvent`
     hasta 7 días. En la página, cada pregunta se responde con una opción o con texto libre
     (*Otra respuesta*). *Que Hugo decida* sigue sin responder. La Server Action
     `responderPreguntasIdea` guarda las respuestas en `respuestas` y manda `ideacion/respondida`.
     Si nadie responde en 7 días, la ideación queda fallida. Las respuestas son decisiones del
     equipo: el ideador y el validador las leen como parte de la ficha y una ideación de ajustes
     las hereda de la idea en que se basa.
   - **Valida** (`server/agente-validador.ts`): revisa problema, coherencia, territorio,
     clasificación, evidencia, soportes y alcance. Un perfil que cambió el problema del equipo
     o que lleva a Reconstrucción una necesidad estructural no pasa. Lee la sección del Anexo 1 de la línea que
     propuso la idea. El código decide si pasa: no pasa si hay una observación de severidad alta
     (`features/ideacion/validacion.ts`).
   - Si no pasa, el ideador corrige con las observaciones y el validador revisa otra vez. Son a
     lo sumo dos versiones (`MAX_RONDAS`). Si la segunda tampoco pasa, llega a revisión con las
     observaciones a la vista.
3. La persona **aprueba** la idea o **pide ajustes** con un comentario. Pedir ajustes deja la
   idea rechazada y lanza otra ideación que parte de ella (`basadaEn`) con el comentario como
   indicación. La revisión la registra la Server Action, no la función de Inngest, así que se ve
   de inmediato.
   Aprobarla lanza el llenado de los formatos del expediente (ver
   [Formatos del expediente](formatos.md)).
4. Al pasar a Estructuración (`/proyectos/[id]/estructurar`), la clasificación de la última idea
   aprobada llena lo que el equipo no eligió: modalidad, fase, línea, tipo de intervención y
   tipología si es de esa línea (`features/ideacion/clasificacion-sugerida.ts`). La opción de
   vinculación no se propone: la elige el contribuyente.

## El perfil de la idea

Sigue la identificación de la MGA: nombre (proceso, objeto y localización), problema central,
causas y efectos, población, objetivo general y específicos, alternativa con sus productos,
localización, vínculo con la emergencia (en Reconstrucción), alineación con planes, costo
estimado, clasificación propuesta con su justificación, soportes por conseguir, datos por
confirmar y fuentes. Cada cifra lleva su fuente: la URL de la investigación o el documento. Lo
que no tiene fuente va a *Datos por confirmar* y el validador marca como severidad alta un dato
sin fuente.

## Dónde queda

Tabla `ideaciones`, una fila por corrida: estado (`pendiente`, `investigando`,
`esperando_respuestas`, `ideando`, `validando`, `esperando_revision`, `aprobada`, `rechazada`,
`fallida`), informe de la investigación, preguntas de Hugo y decisiones del equipo, perfil, último dictamen del validador, versiones (`rondas`), consumo de tokens y
búsquedas, y la revisión humana. Después de Ideación la idea se sigue viendo en esa página, solo
para consulta.
