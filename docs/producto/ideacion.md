# Ideación: agente de ideación y validador

Todo proyecto entra a **Ideación** y Hugo arma la idea desde lo que haya: la necesidad y el
territorio de la ficha, lo que el equipo suba y lo que encuentre en internet. Un segundo agente la
valida antes de que una persona la apruebe. Si el proyecto ya trae expediente, el asistente de
creación le pide la idea a Hugo al terminar, el perfil sale de esos documentos y, si el validador
lo da por bueno, Hugo propone en el hilo aprobarlo y pasar a Estructuración. Sin idea aprobada no
se pasa a Estructuración.

## Flujo

1. En Ideación, el equipo le escribe a Hugo en el hilo del *Agente ideador*, a la izquierda del
   escritorio, o envía sin texto para idear con la ficha. Solo en
   estado `ideacion` y con una sola ideación corriendo por proyecto. Ver [El hilo del agente](#el-hilo-del-agente).
2. La función de Inngest `idear-proyecto` (`inngest/functions/idear-proyecto.ts`):
   - **Investiga** el territorio en internet (`features/ideacion/server/investigar.ts`): la
     necesidad tal como la escribió el equipo y sus indicadores, población, planes de desarrollo,
     emergencias declaradas que toquen la necesidad y proyectos parecidos. No busca si el
     territorio es ZOMAC o PDET: eso sale de la tabla oficial. Hasta 8 búsquedas, que se cobran aparte de los tokens.
     Con DeepSeek (`IA_PROVEEDOR=deepinfra`) o el worker local, el modelo busca con las
     herramientas `buscar_web` y `leer_pagina` (`lib/ai/herramientas/busqueda-local.ts`) sobre Tavily
     (`TAVILY_API_KEY`) o, en desarrollo, el SearXNG local (`pnpm searxng:start`, `SEARXNG_URL`, ver `BUSCADOR_WEB` en `.env.example`):
     hasta 8 búsquedas y 16 páginas leídas, y al menos 3 búsquedas antes de poder terminar (sin
     eso Qwen contesta de memoria). Sin ninguno de los dos no hay búsqueda y el ideador
     trabaja con lo demás. El prompt pide `filetype:pdf` para planes de desarrollo, diagnósticos y
     decretos, y `site:gov.co` para fuentes oficiales, porque la búsqueda de Claude y SearXNG los
     respetan. Tavily los toma como palabras y empeora, así que `buscar_web` los saca de la
     consulta y los pasa a filtros: `site:` a `include_domains` y `filetype:pdf` a pedir 20
     resultados con los PDF primero. Las frases entre comillas no ayudaron en ningún motor. Al terminar de buscar, una llamada aparte entrega el informe como
     salida estructurada (secciones con hallazgos, cada uno con su URL, y vacíos), y el código
     lo pasa a Markdown (`features/ideacion/domain/investigacion.ts`). El texto que el modelo escribe
     mientras busca se descarta. Para las páginas leídas, el código coteja URL, identificador
     de evidencia y fragmento literal (sin distinguir tildes, mayúsculas ni comillas). Si una
     cifra del dato no aparece en la cita, el hallazgo lo dice. La página física del PDF la aporta el lector. Las
     fuentes nativas de Claude sin lectura se indican aparte. Los hallazgos que pierden
     la fuente van a *Sin confirmar* junto con los vacíos. Para los antecedentes de inversión
     se pueden consultar el DNP y SECOP y comparar hasta 40 candidatos por página con
     `similaresA`. En el DNP se buscan primero los proyectos de Obras por Impuestos del
     municipio y el sector, y después los demás. La ejecución y los contratos de los cinco
     proyectos de una página se consultan en una sola búsqueda. El equipo revisa si los
     objetos son técnicamente comparables.
   - **Lectura del expediente** (`src/features/ideacion/domain/documentos-clave.ts`). Hugo
     recibe completos solo los documentos que ya describen el proyecto: primero el documento
     técnico o MGA, después la justificación, el perfil, el análisis de conveniencia, la ficha
     de evaluación y el anexo técnico, y los que la ficha del documento clasifica como técnicos
     o de presupuesto, hasta 60.000 tokens. No entran las hojas de cálculo, las copias de la
     biblioteca, un texto repetido ni otra versión casi igual de uno ya elegido. El resto del
     expediente lo ve en el inventario, con la ficha de cada documento, y lo consulta con las
     mismas herramientas del chat: busca, lee documentos y cuenta tablas. Así cita cada cifra al
     documento donde la leyó. En Evidencia cada documento sale en un solo grupo
     (`coberturaDeLectura`, en `domain/lectura.ts`): leídos completos, consultados en parte,
     disponibles que Hugo no consultó, aún en proceso, sin texto legible, omitidos por espacio y
     copias de la biblioteca. La vista cruza esa lectura con el expediente de hoy y con lo que
     Hugo leyó en los hilos (`coberturaAlDia`), avisa cuántos archivos quedaron listos después de
     proponer la idea y ofrece pedir otra versión. Pedir que relea el expediente completo lanza un
     ajuste, no una edición de la ficha.
     Antes de esta lectura la corrida espera a que termine la extracción del texto: revisa cada 15
     segundos, hasta 20 minutos, y la ficha muestra cuántos archivos van listos. Si en 2 minutos no
     avanza, vuelve a pedir la extracción de lo que falta. Vencido el tope sigue con lo que haya, y
     lo pendiente queda como aún en proceso.
   - **Idea** (`server/agente-ideador.ts`): con la investigación, los documentos subidos y la
     biblioteca (normativa de la modalidad, estructura de la MGA y, si hay línea, su sección del
     Anexo 1) propone el perfil de la idea en dos turnos. En el primero consulta el expediente y la
     biblioteca con herramientas, hasta 12 pasos, y anota cada dato con el documento donde lo
     leyó. En el segundo escribe el perfil con salida estructurada y sin herramientas: con un
     formato de salida estricto DeepSeek no llama herramientas. Si el proyecto no tiene modalidad elegida, recibe la
     normativa de las dos: ninguna va por defecto. La modalidad sale de la necesidad, nunca al
     revés. El ideador no cambia el problema que escribió el equipo para que encaje en una
     modalidad o en una emergencia. Cuando la necesidad tiene causas que Obras por Impuestos no
     financia (la deserción escolar, por ejemplo), el problema central es la parte que la obra o
     la dotación resuelve, nombrada junto con la necesidad, y la necesidad completa queda entre
     los efectos, escrita como algo que le pasa a la población. En Reconstrucción, un daño de la
     emergencia que ningún documento prueba no se da por hecho: va en los datos por confirmar.
     El ideador y el validador aplican la misma regla sobre el problema, para que la alternativa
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
     y de 2 a 4 opciones (`features/ideacion/domain/preguntas.ts`). Solo pregunta lo que cambia el
     perfil de fondo y no resuelven la ficha, los documentos, la investigación ni la norma. La
     ideación queda en `esperando_respuestas` y la función se pausa con `step.waitForEvent`
     hasta 7 días. En el hilo, cada pregunta se responde eligiendo una opción o escribiendo en el
     compositor: con una sola pregunta abierta, lo escrito es su respuesta, y si no, queda como una
     indicación más del equipo (`PREGUNTA_NOTA`). *Que Hugo decida* sigue sin responder. La Server Action
     `responderPreguntasIdea` guarda las respuestas en `respuestas` y manda `ideacion/respondida`.
     Si nadie responde en 7 días, la ideación queda fallida. Las respuestas son decisiones del
     equipo: el ideador y el validador las leen como parte de la ficha y una ideación de ajustes
     las hereda de la idea en que se basa.
   - **Revisa la forma** por código (`features/ideacion/domain/forma.ts`): un modelo pequeño a veces
     llena un campo con el nombre del campo (`problema_central`) o escribe `"null"` o `$0` como
     texto. `normalizarPerfil` deja como null de verdad los nulos escritos como texto (costo,
     vínculo con la emergencia, fuentes) y `revisarForma` marca con severidad alta los campos que
     cuentan el proyecto sin una frase real (nombre, resumen, problema, objetivo general,
     alternativa, causas, efectos y objetivos). Si hay alguno, `repararForma` reescribe solo esos
     campos con una llamada corta. Lo mismo hace con los que cuentan un [alcance](alcance.md) anterior
     (`fallasDeAlcance`). Si un campo sigue mal llenado, la versión vuelve al ideador sin gastar el
     validador.
   - **Valida** (`server/agente-validador.ts`): revisa problema, coherencia, territorio,
     clasificación, evidencia, soportes y alcance. Si el equipo confirmó un
     [alcance](alcance.md), el ideador y el validador lo reciben y manda sobre los documentos. Un perfil que cambió el problema del equipo
     o que lleva a Reconstrucción una necesidad estructural no pasa. Lee la sección del Anexo 1 de la línea que
     propuso la idea. Las cifras, los archivos y cada
     causa y efecto los comprueba con ayuda del código (ver
     [Qué comprueba el código en la validación](#qué-comprueba-el-código-en-la-validación)). El
     código decide si pasa: no pasa si hay una observación de severidad alta
     (`features/ideacion/domain/validacion.ts`).
     El código agrega observaciones medias si los soportes o la alineación llegan vacíos, o si
     falta la población o el costo y no hay datos por confirmar (`seccionesVacias`).
   - Si no pasa, o si pasa con observaciones medias (`convieneCorregir`), el ideador corrige con
     las observaciones y el validador revisa otra vez. Son a lo sumo dos versiones (`MAX_RONDAS`).
     Si la primera pasaba y la corrección falla o deja algo grave, se entrega la primera. Si
     ninguna pasa, llega a revisión con las observaciones a la vista.
3. La persona **aprueba** la idea (con una nota opcional, lo que haya escrito) o **pide ajustes**
   escribiéndole a Hugo lo que debe cambiar. Una ideación basada en otra no vuelve a buscar en
   internet: reusa el informe de la idea en que se basa. Tampoco pregunta, y el ideador cambia lo
   pedido y lo que eso arrastra, sin rehacer el resto. Pedir ajustes deja la
   idea rechazada y lanza otra ideación que parte de ella (`basadaEn`) con el comentario como
   indicación. La revisión la registra la Server Action, no la función de Inngest, así que se ve
   de inmediato.
   Aprobarla lanza el llenado de los formatos que tocan en Ideación (ver
   [Formatos del expediente](formatos.md)).
4. Al pasar a Estructuración (`/proyectos/[id]/estructurar`), la clasificación de la última idea
   aprobada llena lo que el equipo no eligió: modalidad, fase, línea, tipo de intervención y
   tipología si es de esa línea (`features/ideacion/domain/clasificacion-sugerida.ts`). La opción de
   vinculación no se propone: la elige el contribuyente.

Desde Claude la idea se puede pedir a Hugo, contestando ahí sus preguntas, o escribirla en la conversación y
entregarla. Las dos pasan por el validador. Ver
[el conector de Claude](../arquitectura/conector-claude.md#la-ideación).

## Qué comprueba el código en la validación

El modelo juzga y el código comprueba lo que es un hecho. Las observaciones que pone el código llevan
`origen: "codigo"` y se calculan de nuevo en cada revisión.

- **Cotejo de cifras** (`features/ideacion/domain/cotejo-cifras.ts`, `server/cotejo-expediente.ts`).
  Busca en el texto extraído cada cifra de la cláusula que precede a la cita [n]. Compara el valor y no
  los dígitos (`domain/lectura-numeros.ts`): 6,1 no es 61, y 1.155, 1,155 y 1155 pueden ser lo mismo
  porque el expediente mezcla formatos. Vale también un total de las tablas del documento (el número de
  filas o la suma de una columna) o una cuenta guardada. Coteja hasta 40 cifras, las más largas primero,
  y solo lee de Postgres los documentos citados. El validador recibe el contexto de cada aparición para
  revisar que mida lo mismo, porque eso el código no lo sabe.
- **Cifras sin respaldo**. Las que su documento no trae ni salen de una cuenta van juntas en una sola
  observación media (`observacionSinRespaldo`). Un redondeo o una conversión también sale ahí: se
  resuelve pidiéndole a Hugo la cuenta.
  No cuenta un número dentro de un código, una carpeta o una huella: el 124 de `S124_SE` no respalda 124 sedes.
- **Cuentas sin origen**. Una cifra que sale de `calcular` queda respaldada si los números de esa cuenta
  están en un documento citado o los dio otra herramienta al leer las tablas. Si no, va en una observación
  media con los números que faltan. No se revisan los menores de 100, que suelen ser factores como el IVA.
- **Cifras sin cotejar**. Si la fuente no es un archivo del expediente, la cifra se lista aparte: no está
  comprobada ni es falsa.
- **Fuentes sin archivo** (`domain/documento-de-fuente.ts`). Reconoce un documento aunque cambien las
  tildes, la carpeta o la extensión. Las fuentes sin URL que no están en el expediente ni en la
  biblioteca van en una sola observación media. La tabla ZOMAC y PDET no cuenta, porque la trae la app.
- **Cuentas guardadas** (`domain/calculos.ts`, columna `ideaciones.calculos`). Lo que calculan las
  herramientas al idear o en cualquier chat queda con la idea, hasta 60 cuentas, y pasa a la versión
  siguiente. Si un documento se quita o cambia de versión, su cuenta deja de respaldar.
- **Causas y efectos**. El validador responde por cada uno en un campo fijo con etiquetas cerradas
  (`salidaValidadorSchema`): si la causa es directa y qué objetivo la ataca, si el efecto repite una
  causa y si es una consecuencia. El código convierte cada falla en una observación media
  (`observacionesDeRevision`). Si la respuesta no cumple el formato se pide una vez más.
- **Los siete puntos**. El validador contesta problema, coherencia, territorio, clasificación, evidencia,
  soportes y alcance, cada uno con su razón antes de sus fallas, y al final el resumen. En territorio copia
  lo que la idea dice de cada municipio y en alcance clasifica lo que se paga. Con una lista libre de
  observaciones, DeepSeek la dejaba vacía ([incidente](../incidentes/2026-12-validador-aprobaba-sin-revisar.md)).
- **Acreditación de la afectación**. Una idea de Reconstrucción sin ese soporte en su lista recibe una
  observación media (`reconstruccionSinAcreditar`).
- **Dictamen anterior** (`domain/dictamen-anterior.ts`, columna `ideaciones.perfil_validado`). El
  validador recibe lo que dijo antes y lo que cambió en la ficha. Una observación suya sigue, con la
  misma severidad, hasta que diga con un motivo que se resolvió o que estaba equivocada.
- **Veredicto** (`textoVeredicto`). Hugo recibe del código si la idea pasa y sigue ese texto por encima
  del resumen del modelo.

Por qué es así: [cifras sin respaldo](../incidentes/2026-12-validador-daba-por-buenas-cifras-sin-respaldo.md) y
[aprobar sin revisar](../incidentes/2026-12-validador-aprobaba-sin-revisar.md).

## El hilo del agente

En Ideación el equipo trabaja en el mismo chat que en las demás etapas (`AgenteFase`, ver
[Agentes de fase](agentes-de-fase.md)), no en un formulario por estado. Las corridas de la idea las
arma `features/ideacion/hilo.ts` y sus botones están en
`features/agentes/components/controles-ideacion.tsx`. El hilo reúne
en orden lo que pidió cada persona, lo que hizo Hugo, sus preguntas, la idea que propuso con el
dictamen del validador, cada revisión y lo que se habló. Así queda la trazabilidad de lo pedido y lo
hecho aunque se haya ideado varias veces.

Al rehacer una idea en revisión, lo que se pidió cambiar se guarda en la revisión de la anterior y en el pedido de la
nueva. El chat lo muestra una vez, en el pedido (`ajusteEnElPedido`). Si la nueva se ideó en otro hilo, se ve en la
revisión. Si la escribió Claude, Hugo dice «Revisé la idea que escribiste con Claude» y no «Propuse».

### Varios hilos, una ficha

Como los chats de un proyecto de Claude, el equipo puede abrir varios hilos de ideación en el mismo
proyecto: uno para la población, otro para los costos, sin mezclar las conversaciones. Los hilos son
del equipo, no de una persona: todos los ven y escriben en ellos (tabla `hilos`, con la fase). Todos
trabajan sobre la misma ficha, la de la última versión de la idea, así que un cambio hecho en un hilo
se ve en los demás.

- El **hilo principal** existe en todo proyecto (se crea con la primera idea o el primer mensaje,
  `asegurarHiloPrincipal`) y es donde se ideó la primera vez. Los hilos nuevos se abren desde el
  selector de la cabecera del panel (`SelectorHilos`), también antes de idear, y toman como título su
  primer mensaje.
- Cada corrida de ideación queda en el hilo donde se lanzó (`ideaciones.hilo_id`): ahí se ven su
  trabajo, sus preguntas y su resultado. Un ajuste que Hugo lanza desde un hilo sigue en ese hilo, y
  uno pedido al revisar sigue en el hilo de la versión rechazada.
- Un hilo sigue de una versión de la idea a la siguiente: cada mensaje guarda la versión sobre la
  que se escribió (`ideacion_id`), o ninguna si se escribió antes de idear. Si la
  conversación pasa a una versión ideada en otro hilo, el hilo lo marca con una línea.
- Al pasar a Estructuración la conversación sigue en el mismo hilo (ver
  [Agentes de fase](agentes-de-fase.md#el-hilo)). Si el proyecto vuelve a Ideación, lo escrito después
  se ve en su sitio y Hugo lo relee marcado como de una etapa posterior.
- Si Hugo está ideando o espera respuestas en otro hilo, el compositor lo dice y lleva a ese hilo.
  Las preguntas se responden donde Hugo las hizo.

Lo que hizo Hugo sale de la columna `traza` de `ideaciones`, que la función de Inngest llena paso a
paso (`EventoIdea`): las consultas que hizo en internet y las páginas que trajeron, los documentos
del expediente y de la biblioteca que leyó (y los que no cupieron), si propuso el perfil o preguntó,
y cada dictamen del validador. Se muestra plegado en una línea con su resumen, y desplegado mientras
trabaja. Las ideaciones anteriores a la traza muestran solo sus totales (búsquedas y versiones).

Hay un solo compositor abajo y lo que se escribe depende del momento (`modoDelChat`): sin idea,
o con la idea fallida (`sinIdeaPropuesta`), lo escrito es una pregunta para Hugo y el botón *Idear*
de arriba del compositor lanza la ideación con lo escrito como indicaciones. El ideador recibe
además lo que se habló en ese chat antes de la primera idea (`textoConversacionPrevia`): lo del
equipo completo y lo de Hugo como antecedente por comprobar. Enviar nunca lanza la investigación. Con preguntas abiertas, responde. Mientras Hugo trabaja, el botón de enviar lo
detiene. Con la idea propuesta (en revisión o aprobada) el mensaje va a Hugo, y en revisión
*Aprobar idea* queda como acción a la mano.

### Preguntar antes de idear

Antes de que haya una idea, `escribirAHugoEnFase` guarda la pregunta sin versión de la idea
(`ideacion_id` null) y `conversar-fase` la contesta (`features/agentes/server/turno-ideacion.ts`) con
las instrucciones y el contexto de `server/consultar-sin-idea.ts`: la ficha, el inventario del
expediente, los criterios de la línea y el índice de la biblioteca. Hugo lee el expediente, la
biblioteca e internet y cuenta, pero no cambia nada. Si le piden idear, o el expediente ya sostiene la
idea y el equipo quiere avanzar, la propone con `proponerIdear`: una tarjeta con las indicaciones
escritas, que una persona confirma. Mientras Hugo contesta no se puede idear en ese hilo.

### Conversar sobre la idea

Lo que el equipo escribe sobre una idea propuesta no lanza de una vez otra versión. La Server Action
`escribirAHugoEnFase` lo guarda como una fila de `mensajes_fase` en el hilo abierto (o abre el hilo, si
es nuevo) y la función de Inngest `conversar-fase` (`inngest/functions/conversar-fase.ts`) decide con
`features/agentes/server/conversar-idea.ts`. Rehacer y aprobar la idea quedan como una
[tarjeta](agentes-de-fase.md#tarjetas-de-propuesta) que una persona confirma. Lo de antes del chat común
sigue en `mensajes_hilo` y se lee de ahí (ver
[el plan](../planes/2026-12-un-solo-chat-con-hugo.md)):

- **Respuesta**: una pregunta, una opinión o un cambio sin decir cuál ("¿podemos cambiar el objetivo
  general?"). Hugo contesta en el hilo con el perfil, el dictamen, la investigación y la ficha, y si
  hace falta busca en internet o en la biblioteca (ver [Buscar y consultar sin volver a
  idear](#buscar-y-consultar-sin-volver-a-idear)). Si el cambio es ambiguo propone versiones para
  elegir. Lee el expediente con las mismas herramientas que los hilos de las otras etapas
  (`buscarEnExpediente`, `leerDocumentoExpediente`, `leerTablasExpediente` y
  `calcularTablasExpediente`), con el inventario en el contexto.
- **Cambio en la ficha**: un cambio concreto dentro de la misma idea, o elegir una de las
  redacciones que Hugo propuso. Hugo lo hace él mismo con la herramienta `editarFicha`, sin otra
  versión (ver [Cambiar la ficha desde el hilo](#cambiar-la-ficha-desde-el-hilo)).
- **Ajuste** (`rehacerIdea`): un cambio que cambia el proyecto y `editarFicha` no cubre: la modalidad, la línea, el
  tipo de intervención, la tipología o la fase, otra alternativa de solución, otro territorio, o
  poner o quitar el vínculo con una emergencia. También cualquier cambio si la idea ya está
  aprobada, salvo que sea solo el nombre. Hugo confirma qué va a cambiar, deja la idea con ajustes pedidos (si estaba en
  revisión) y lanza otra ideación basada en ella con su instrucción como indicaciones. Para
  lanzarla se mira el estado de la idea en ese momento (`pasoDelAjuste`), no el de cuando Hugo
  empezó a contestar. Si mientras contestaba la idea dejó de ser la última versión, no la lanza y lo
  dice en el hilo. Sobre una idea aprobada, la aprobada sigue vigente para los formatos hasta que se
  apruebe la nueva.

### Cambiar la ficha desde el hilo

Mientras la idea está en revisión, Hugo cambia la ficha con dos herramientas
(`features/ideacion/server/herramientas-ficha.ts`) que trabajan sobre un borrador del perfil durante
el turno. Al terminar, `conversar-fase` guarda el borrador junto con la respuesta en la misma
escritura, y solo si la idea sigue en revisión.

- **`editarFicha`** recibe una lista de operaciones (`operacionFichaSchema`): reescribir cualquier
  campo de texto de `CAMPOS_EDITABLES` (o un elemento de una lista por su posición), agregar o
  quitar causas, efectos, objetivos específicos, productos y datos por confirmar
  (`LISTAS_DE_TEXTO`), poner o quitar la cifra de población con su fuente y el costo estimado con su
  base, y agregar o quitar fuentes, alineación con planes y soportes, y corregir el texto de una fuente sin mover sus citas. El código revisa cada operación
  contra la plantilla (`aplicarOperaciones` en `features/ideacion/domain/edicion.ts`): texto con contenido
  real, listas dentro de sus topes (de 2 a 5 causas y efectos, por ejemplo), sin repetidos, y cada
  cifra o fuente atada a una URL de la investigación, del perfil o de las búsquedas del turno, o al
  nombre exacto de un documento del expediente o de la biblioteca. Lo que no pasa no se aplica y le
  vuelve a Hugo con su motivo, para que lo corrija en el mismo turno. Los avisos le dicen lo que el
  cambio arrastra (una causa nueva pide su objetivo específico, por ejemplo). Las reescrituras de
  texto se ven escribirse en la ficha mientras Hugo las hace. Lo demás aparece al guardar la
  respuesta.
- **`validarFicha`** pasa el borrador por el validador de la ideación (`validarPerfil`), una vez por
  turno, con las páginas que Hugo consultó como fuentes válidas. Hugo la usa después de cambiar
  cifras, fuentes o listas, no por un cambio de redacción. El dictamen queda en el mensaje
  (`validacion`, con cuántos cambios ya estaban hechos al validar) y reemplaza el de la ideación.
  Hugo cuenta las observaciones y propone el arreglo, pero no lo aplica si el equipo no lo pide.

El mensaje guarda en `edicion` cada cambio (`CambioPerfil`) con su antes y después, que el hilo
muestra como *antes y después*. Un elemento agregado y quitado en el mismo turno no deja rastro
(`sumarCambios`). Si la idea se aprueba mientras Hugo la cambia, los cambios van como ajuste a otra
versión (`ajusteDesdeCambios`).

Cada edición se puede **deshacer** desde el hilo mientras la idea está en revisión y Hugo no está
contestando en ningún hilo del proyecto (la Server Action `deshacerEdicion`, sin pasar por el
modelo): su respuesta guardaría la ficha que leyó antes. `revertirEdicion` deshace
del último cambio al primero y solo toca lo que sigue como Hugo lo dejó: un campo que se volvió a
cambiar después se queda con el cambio más reciente, un elemento agregado se busca por su contenido
y uno quitado vuelve a su posición. El mensaje guarda en `deshecha` quién lo deshizo y cuándo, y
Hugo lo relee así en la conversación para no volver a aplicarlo por su cuenta. El resultado del hilo
y el dictamen de la ficha dicen qué campos cambiaron después del último dictamen (`camposEditados`),
para que quien apruebe sepa qué no revisó el validador.

**El nombre de una idea aprobada** es lo único que se cambia sin otra versión, mientras el proyecto
siga en Ideación. Hugo lo reescribe con `editarFicha`, la idea sigue aprobada y el cambio se puede
deshacer. Si el pedido toca algo más, `editarFicha` no aplica nada y Hugo propone rehacer la idea.
La condición está en `ideaEditable` (`features/ideacion/data/idea-editable.ts`) y vale al guardar y al
deshacer. Los formatos ya llenados y la alternativa del modelo MGA conservan el nombre anterior:
Hugo lo avisa.

### Buscar y consultar sin volver a idear

En cualquier turno del hilo Hugo puede buscar en internet y consultar la biblioteca de Aliados Oxi,
sin lanzar otra ideación (`features/agentes/server/conversar-idea.ts`). Usa la misma búsqueda que la
investigación (`busquedaWeb`, con Claude la del servidor de Anthropic y con DeepSeek o el worker local
`buscar_web` y `leer_pagina`), hasta 4 búsquedas por turno, y las herramientas `buscarEnReferencia` y
`leerReferencia` del chat, con el índice de la biblioteca en el contexto. Un turno tiene hasta 16
pasos y en el último ya no puede usar herramientas: tiene que contestar (sin eso, Qwen sigue buscando
hasta agotar los pasos). La búsqueda de Claude va sin país en la ubicación: la API rechaza
`country: "CO"`.

El turno lo lleva el motor de los hilos del proyecto (`responderEnFase`). Hugo trabaja con las
herramientas y escribe su respuesta en texto libre, que se ve crecer en vivo. Un anuncio corto antes de
una herramienta ("voy a buscar") se descarta. Lo que decide además de contestar lo deja con
herramientas: `rehacerIdea` (el ajuste), `sugerirRespuestas` y `anotarHallazgos`. Ninguna lanza nada
por sí sola: se guardan con la respuesta. Antes una segunda llamada clasificaba el turno con salida
estructurada. Se quitó en diciembre de 2026, después de medir las mismas decisiones con los dos motores
(`test/fixtures/ideacion-decisiones-risaralda.json`). Si el trabajo termina sin texto, una llamada
sin herramientas pide la respuesta, y si tampoco trae texto falla el turno, que se reintenta una vez y si
no deja el aviso de error. Una respuesta cortada por el tope de salida se retoma una vez desde
lo último que terminó, sin repetir las búsquedas
([cómo lo hace](agentes-de-fase.md)). Si se vuelve a cortar, el hilo le dice al equipo que la pida con un
esfuerzo menor o más acotada. El dictamen del validador, con tope de 16.000 tokens, no se retoma.

- **Lo que hizo** queda en el mensaje (`trabajo`, un `TrabajoMensaje`): cada búsqueda, página,
  consulta a la biblioteca, edición de la ficha y validación en orden, y las páginas que pudo citar. El hilo lo muestra plegado sobre la
  respuesta con su resumen ("2 búsquedas en internet y 1 consulta a la biblioteca"). Mientras contesta,
  `conversar-fase` publica cada paso en el tópico `trabajo` del canal apenas Hugo pide la herramienta, y
  `RespuestaEnVivo` lo muestra antes de que llegue el texto.
- **Lo que encontró** con fuente va en `hallazgos` del mensaje, y además se suma al informe de la
  investigación de la idea, en la sección *Encontrado al conversar con el equipo*
  (`features/ideacion/domain/hallazgos-hilo.ts`). Así los turnos siguientes, el validador y una versión basada
  en ella lo leen como cualquier otro hallazgo, y un ajuste hereda también esas páginas
  (`obtenerInsumosIdeacion`). Un hallazgo cuya URL no salió en las búsquedas de ese turno se descarta
  (`depurarHallazgos`).
- Una cifra que encontró la puede poner en la ficha con `editarFicha`, con la URL como fuente.
- **Las cuentas** (totales, porcentajes, costo por beneficiario) las hace con la herramienta
  `calcular` (`lib/ai/herramientas/calculadora.ts`), nunca de memoria: el modelo escribe la expresión con
  etiqueta y el código la resuelve con un parser propio, sin `eval`. Una cuenta puede usar el
  resultado de otra por su etiqueta (`{costo total} / 340`). Viene de la calculadora del chat de
  Licitarus. En el trabajo del mensaje queda como "Calculó costo total y costo por estudiante".

Cuando hay un siguiente paso claro (elegir una de las redacciones que propuso, confirmar lo que
pregunta o pedir el cambio que sugiere), Hugo deja hasta 3 **respuestas sugeridas** en `opciones`
del mensaje: una etiqueta corta para el botón y el mensaje completo que se le manda al tocarlo. Se
muestran bajo su última respuesta y, al tocarlas, van por `escribirAHugo` como si se hubieran
escrito, sin borrar lo que haya en el compositor. Antes de que haya una idea, una opción puede llevar
`accion: "idear"`: al tocarla se lanza la ideación con su mensaje como indicaciones. Un ajuste no
lleva opciones. Con la idea en revisión se descarta la que la da por aprobada (`daPorAprobada`), porque al
tocarla el equipo se lo afirmaría a Hugo. `limpiarOpciones`
descarta las vacías, las repetidas y las que no caben en un botón o en un mensaje.

Al contestar, Hugo relee completos los 40 mensajes más recientes de su hilo, con lo que cambió en la ficha y
los ajustes que lanzó, y los que hablan de una versión anterior van marcados con su nombre
(`mensajesParaHugo` en `features/ideacion/conversacion.ts`). Lee también cómo se llegó a la idea
actual: lo que se pidió en cada versión de la que viene (siguiendo `basadaEn`) y cómo terminó
(`textoHistoria`). No lee los otros hilos: lo que se decidió en ellos ya está en la ficha.

Cada ideación guarda de dónde sale en `origen`: `equipo` (la pidió el equipo), `revision` (ajustes
pedidos al revisar la anterior) o `hilo` (ajuste que Hugo lanzó desde el hilo). El hilo y la
historia lo usan para no repetir un ajuste como pedido ni como revisión.

Solo se le escribe sobre la última versión de la idea (`escribirAHugoEnFase` toma siempre esa), así nunca
quedan dos ideaciones corriendo en el mismo proyecto.

La respuesta se ve mientras Hugo la escribe: `conversar-fase` publica el texto parcial en el canal del
hilo (`features/agentes/canal.ts`) y el hilo lo muestra con `RespuestaEnVivoFase`. Lo que reescribe en
la ficha va por el canal de la idea (`features/ideacion/canal.ts`), que es donde escucha la ficha. Al
guardar la respuesta publica `listo` en los dos y la página se refresca. Si el canal no conecta, el refresco periódico la trae igual.

Una edición también se ve en la ficha: el orbe de Hugo entra por el borde derecho, vuela hasta
el campo, marca el texto anterior como seleccionado y escribe el nuevo a su ritmo, campo por campo,
aunque el modelo lo haya mandado de golpe. Arranca con los cambios parciales que publica el canal en
el tópico `edicion` o, si la respuesta se guardó antes, con su `edicion` (que trae el texto anterior).
La máquina que lo anima es pura (`features/ideacion/reproduccion.ts`) y la dibujan
`useReproduccionEdicion`, `CampoVivo` y `OrbeViajero` en
`features/ideacion/components/edicion-en-vivo.tsx`. Una edición que ya estaba al abrir la página no
se repite, y con movimiento reducido el texto nuevo aparece de una vez.

Mientras Hugo contesta en un hilo no se puede escribir otro mensaje en ese hilo
(`agregarMensajeFase` bloquea la fila del hilo y lo impide), pero sí en otro. Los turnos de un mismo
proyecto van de a uno aunque lleguen de hilos distintos (la concurrencia de `conversar-fase` es por
proyecto), porque todos cambian la misma ficha. Además, la ficha editada solo se guarda si es todavía
la que Hugo leyó: si otro hilo o un deshacer la cambió mientras tanto, el mensaje se guarda sin los
cambios y Hugo pide que se lo repitan. Si a los 12 minutos no hay respuesta, el mensaje se da por
perdido y se puede escribir de nuevo. Si Hugo contesta después de que el equipo escribió otro
mensaje en el hilo, esa respuesta tardía se descarta y Hugo contesta el mensaje nuevo. Cada
respuesta guarda en `respondeA` el mensaje que contesta: si `conversar-fase` se reintenta después de
guardarla, reusa la que quedó (`respuestaGuardadaFase`) en vez de contestar otra vez. Lo que se manda a ajustes desde el
perfil de la izquierda o con **Pedirle a Hugo** llega a este compositor.

Mientras Hugo contesta en el hilo abierto, el botón de enviar se vuelve **Detener**. La Server
Action `detenerRespuestaEnFase` deja en el hilo una respuesta de error a ese mensaje ("Respuesta
detenida…", `RESPUESTA_DETENIDA`), así el hilo queda libre de inmediato. `conversar-fase` mira cada
2 segundos si el mensaje que contesta sigue siendo el último del hilo (`vigilarDetencion`) y, si
no, corta el modelo con `abortSignal` y no guarda nada de lo que alcanzó a hacer: ni la respuesta,
ni los cambios a la ficha, ni el ajuste. Un turno que estaba en cola detrás de otro del proyecto y
ya no espera respuesta termina sin llamar al modelo.

## El perfil de la idea

Sigue la identificación de la MGA: nombre (proceso, objeto y localización), problema central,
causas y efectos, población, objetivo general y específicos, alternativa con sus productos,
localización, vínculo con la emergencia (en Reconstrucción), alineación con planes, costo
estimado, clasificación propuesta con su justificación, soportes por conseguir, datos por
confirmar y fuentes. Cada cifra o hecho verificable lleva su fuente en `fuentes` (la URL de la
investigación o el nombre exacto del documento) y su marca `[1]`, `[2]` junto al dato en los
textos del perfil, nunca en `nombre` ni en `localizacion`. `revisarForma` y `aplicarOperaciones`
rechazan citas `[n]` que apunten fuera de `fuentes`, y `perfilSinCitas` limpia esos corchetes antes
de llenar los formatos oficiales de la ART. Una cita puede llevar el lugar del dato, como `[1, p. 74]` o
`[1, p. 83; 2]`: todas se leen con `src/lib/citas-fuente.ts`, también en el cotejo y en el modelo MGA, y la
pastilla muestra ese lugar. Hugo no puede quitar una fuente que algún texto todavía
cita: primero reescribe ese dato. Al quitarla, las citas de las fuentes que seguían bajan una
posición, y deshacer la edición las vuelve a subir.

En la vista del perfil (`features/ideacion/components/perfil-idea.tsx` y
`features/ideacion/components/cita-fuente.tsx`), `features/ideacion/domain/citas.ts` convierte cada marca
`[n]` en una pastilla interactiva junto al dato. Los perfiles anteriores a las citas no traen marcas:
sus fuentes quedan en la pestaña *Evidencia* y no se adivina a qué dato respalda cada una. Al pasar
el cursor, la pastilla muestra el título de la fuente y qué aporta. Al hacer clic abre la página web
en otra pestaña, el documento del expediente en `VisorDocumentoModal`, el archivo de la biblioteca
en `/biblioteca/[id]` o la tarjeta correspondiente en la pestaña *Evidencia*. Lo que no tiene fuente va a *Datos por
confirmar* y el validador marca como severidad alta un dato sin fuente.

## Dónde queda

Tabla `ideaciones`, una fila por corrida: estado (`pendiente`, `investigando`,
`esperando_respuestas`, `ideando`, `validando`, `esperando_revision`, `aprobada`, `rechazada`,
`fallida`), el hilo donde se lanzó, informe de la investigación, preguntas de Hugo y decisiones del equipo, traza de lo que hizo el agente, perfil, último dictamen del validador, versiones (`rondas`), consumo de tokens y
búsquedas, y la revisión humana. Los hilos van en `hilos` (proyecto, fase, título y si es el
principal) y sus mensajes en `mensajes_hilo`, uno por fila con el hilo, la versión de la idea, quién
lo escribió, el mensaje que contesta y en `datos` lo demás de `MensajeIdea` (edición, trabajo,
hallazgos, dictamen, opciones). La migración `0041_mover_conversacion_a_hilos` pasó la conversación
que cada ideación guardaba en jsonb al hilo principal de su proyecto. Después de Ideación la idea se sigue viendo en esa página, solo
para consulta.

## Idear con el expediente a medias

Si faltan documentos por leer o la carpeta de Drive sigue en su primera copia, el chat lo avisa sobre
el compositor antes de idear (`avisoExpedienteAMedias`). Se puede idear igual: la corrida espera hasta
20 minutos a que terminen la copia y la extracción antes de armar la idea.

## Reintentos

Si la última ideación falló sin perfil, o lleva más de una hora sin avanzar,
abrir Hugo y pulsar **Reintentar con las mismas indicaciones**, o **Reintentar con lo conversado** si
el equipo ya le escribió a Hugo en ese chat. Una ideación
vencida se marca como fallida al reintentar. Escribir otras indicaciones cambia la consulta. Se crea
una ejecución nueva y se recalcula el plan con el expediente vigente.

El informe y sus fuentes se reutilizan si coinciden la ficha que recibe el
investigador, las indicaciones con preferencias, criterios y lo conversado, y la lista de
versiones y nombres. Para cada lote se comprueban la consulta, el modelo,
los segmentos, las versiones, los nombres y las huellas del texto. En hojas
de cálculo también se comprueba el límite de selección. Los resultados
recuperados no suman búsquedas ni tokens nuevos.

La tabla `avances_ideacion` conserva las claves y posiciones de los lotes.
El informe sigue en `ideaciones`. Se busca en las ideaciones fallidas sin perfil
del mismo proyecto y gana la más reciente con esa clave. Así, si un intento falla
antes de llegar a un lote, el siguiente todavía recupera ese lote de uno anterior.
Una ideación nueva que no es reintento no recupera nada. Si falta un avance o su
clave cambia, Hugo repite ese trabajo. Las preguntas, la propuesta y la validación no se recuperan de estos
avances.
