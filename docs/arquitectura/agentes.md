# Los agentes: Hugo conversa y los flujos trabajan

El equipo habla con un solo agente, Hugo. El trabajo largo lo hacen funciones de Inngest con pasos
fijos, que llaman al modelo con un papel distinto en cada paso. No hay un orquestador que reparta
tareas entre subagentes. El porqué está en
[la decisión](../decisiones/2026-12-un-agente-con-flujos-durables.md).

## Las tres piezas

| Pieza | Quién decide el siguiente paso | Dónde vive |
|---|---|---|
| Hugo en los hilos del proyecto | El modelo, con herramientas y hasta 16 pasos por turno | `responderEnFase` en `src/features/agentes/server/conversar-fase.ts` |
| Los flujos: idear, evaluar, armar el presupuesto, redactar el documento, llenar formatos y certificados | El código | `src/inngest/functions/` |
| Las decisiones que cuestan o comprometen | Una persona, con una tarjeta o un botón | `src/features/agentes/server/lanzar-accion.ts` |

El ideador, el evaluador, el presupuestador, el formulador y los validadores son llamadas al modelo
dentro de un flujo. Algunas consultan herramientas, pero no conversan entre ellas ni eligen qué
flujo sigue. Por ejemplo, `src/inngest/functions/formular-documento.ts` redacta el planteamiento,
después los demás grupos de capítulos en paralelo, valida y corrige los grupos observados. Si al
corregir cambia el planteamiento, rehace todos.

Fuera de los hilos del proyecto hay otros dos chats: el de cartera, sobre todos los proyectos
(`src/features/chat/server/responder.ts`), y la entrevista al crear un proyecto
(`src/features/proyectos/server/entrevistar.ts`).

## Cómo lanza Hugo un flujo

1. Una herramienta de acción revisa si se puede y anota la acción. No lanza nada.
2. La respuesta se guarda. Evaluar se lanza en ese momento. Lo demás espera a que una persona
   confirme la tarjeta.
3. `lanzarAccionFase` vuelve a revisar y lanza el flujo.

Va una acción por turno, y Hugo no espera el resultado: lo lee del estado del proyecto en un turno
posterior.

## Qué herramientas recibe Hugo

En Estructuración y Formulación, `herramientasProyecto`
(`src/features/agentes/server/agente-proyecto.ts`) reúne las del expediente, la evaluación, el
presupuesto, el documento técnico y el modelo MGA. El motor agrega las comunes: internet,
biblioteca, cuentas, documentos y memoria.

De las del proyecto se quitan las que en el estado actual solo devolverían un error. Lo decide
`noDisponibles` (`src/features/agentes/domain/disponibles.ts`), una función pura:

| Situación | Qué no recibe |
|---|---|
| Sin presupuesto | Leer, estimar y corregir cifras |
| Presupuesto armándose | Lo anterior y volver a armarlo |
| Sin documento técnico | Leer y cambiar capítulos |
| Fuera de Formulación | Redactar, aprobar el documento y declarar listo |
| Sin evaluación que espere revisión | Corregir requisitos y aprobar la evaluación |
| Sin modelo MGA | Cambiarlo y fijar sus cifras |
| Proyecto listo o radicado | Todo lo que cambia o lanza algo |

El motivo de cada ausencia va en el contexto, para que Hugo lo explique en vez de inventarlo. Cada
herramienta conserva su propia revisión, porque el proyecto puede cambiar durante el turno.

Al agregar una herramienta que dependa del estado:

1. Se declara en `noDisponibles` con su motivo. Si cambia o lanza algo, también en `CAMBIAN`.
2. La herramienta revisa lo mismo al ejecutarse.
3. Se agrega un caso a `test/fixtures/herramientas-estructuracion-risaralda.json` y se corre
   `pnpm eval:chat` (ver [la guía](../operaciones/eval-chat.md)).

En Ideación las herramientas dependen de si ya hay una idea
(`src/features/agentes/server/turno-ideacion.ts`) y no pasan por este filtro.

## Modelos

Cada papel tiene su modelo en `src/lib/ai/models.ts`, pero solo con Claude. Con
`IA_PROVEEDOR=deepinfra` todos usan DeepSeek, y con `local`, el que tenga cargado el worker. En esos
dos casos quien redacta y quien valida comparten modelo, y pueden compartir errores.

## Límites conocidos

- **Citas sin abrir el documento.** Hugo cita a veces cifras del modelo MGA o de la memoria
  sin volver al archivo. La respuesta lleva un aviso, pero la cifra no se coteja sola (ver
  [Respuestas sin consultar el expediente](expediente-en-el-contexto.md#respuestas-sin-consultar-el-expediente)).
- **`cambiarModeloMga` es muy grande.** Su descripción y su esquema suman unos 19.000 caracteres, el
  44 % de los de todas las herramientas del proyecto, y viajan en cada paso.
- **En Formulación el filtro casi no ahorra.** Evita intentos inútiles, pero quita pocas herramientas
  (ver [la medición](../decisiones/2026-12-un-agente-con-flujos-durables.md#en-formulación)).
- **`redactarDocumento` rechaza indicaciones de más de 3.000 caracteres.** Hugo suele pasarse y las
  recorta de a poco: en 7 de 8 corridas hubo reintentos, hasta 12 en un turno, que llegó a 1,2 millones
  de tokens de entrada.
