# Hugo conversacional: un asistente por proyecto, etapas como mapa y no como puertas

Revisión del 18 de diciembre de 2026. Complementa
[Modelo central MGA](2026-12-modelo-central-mga.md): ese plan pone el rigor en los datos, este
pone la flexibilidad en la interacción. No se contradicen. El código sigue decidiendo si una cifra
cuadra o si falta un requisito, pero el equipo llega a eso conversando con Hugo y no tropezando
con botones deshabilitados.

## Diagnóstico

La app ya tiene hilos y herramientas ([Agentes de fase con hilos](2026-12-agentes-de-fase-con-hilos.md)),
pero la experiencia sigue siendo la de un formulario por etapas con un chat al lado.

1. **Cinco Hugos que no se hablan.** Consultas (chat de proyecto), el ideador, el evaluador, el
   formulador y los paneles de formatos y certificados tienen cada uno su contexto y sus
   herramientas. Consultas no cambia nada: si la persona pide algo, `proponerAccionEtapa`
   le arma una tarjeta para que vaya al agente de
   la etapa y pegue las indicaciones. La persona hace de mensajero entre dos Hugos.
2. **La etapa cierra puertas.** Fuera de su etapa el hilo queda de consulta y el compositor se
   cierra. El formulador no puede corregir el presupuesto, que es de Estructuración. El
   evaluador no toca la ficha de la idea. Un dato mal puesto en una etapa anterior obliga a
   devolver el proyecto en el tablero.
3. **Las reglas se ven como botones grises.** El motivo de un bloqueo va en un `title` (tooltip),
   o la acción lanza una excepción que el hilo muestra como error. La persona sabe que no puede,
   pero no qué hacer, y Hugo no se entera de que lo intentó.
4. **La unidad de trabajo es la corrida.** Para cambiar algo de fondo se relanza la evaluación, el
   armado o la redacción completa. Hugo solo cambia en su sitio un capítulo, un requisito o un
   vacío del presupuesto. Una cifra que ya tiene valor no la puede corregir.
5. **El avance es un ritual fijo.** Aprobar la evaluación mueve el proyecto a Formulación.
   Rechazarla lo devuelve al expediente. Un proyecto que llega avanzado se crea directamente en
   una etapa posterior y se salta las anteriores (`ESTADOS_INICIALES` en
   `features/proyectos/domain/estados.ts`), y luego le faltan la idea o la evaluación que piden
   los controles.

## Principio

**Un Hugo por proyecto, con todas sus herramientas. Las etapas son un mapa de lo que falta, no
puertas. El código revisa y Hugo lo explica y propone cómo resolverlo. Las personas confirman lo
que compromete al proyecto hacia afuera.**

Se parece a un proyecto de Claude: una conversación con conocimiento del proyecto, varios hilos,
artefactos al lado (ficha, presupuesto, documento técnico) que Hugo edita en su sitio, y
herramientas avanzadas que actúan sobre ellos.

## Qué sigue siendo estricto

Lo flexible es cómo se llega, no lo que se acepta:

- **Los datos.** El código valida cada escritura (esquema, cifras, referencias, catálogo) y la
  rechaza con el motivo para que Hugo corrija en el mismo turno. Esto no cambia.
- **Los compromisos.** Aprobar la idea, la evaluación o el documento técnico, declarar el proyecto
  listo para radicar y radicarlo los confirma siempre una persona. Lo que cambia es dónde: desde la
  conversación, no solo desde un botón aparte.
- **Deshacer.** Todo cambio de Hugo queda con su antes y su después y se puede deshacer, como hoy.

## Diseño

### 1. Herramientas por riesgo, no por etapa

Hoy cada fase tiene sus herramientas. Se reordenan por el riesgo de usarlas, y todas quedan
disponibles en cualquier hilo del proyecto:

| Nivel | Ejemplos | Cómo se usa |
|---|---|---|
| Leer | expediente, biblioteca, ficha, presupuesto, documento, requisitos, controles | Libre |
| Cambiar en su sitio | un campo de la ficha, un capítulo, un requisito, una cifra del presupuesto | Libre, con registro y deshacer |
| Lanzar trabajo largo | evaluar, armar el presupuesto, redactar, llenar formatos, redactar certificados | Hugo lo propone y la persona confirma con un clic en el hilo |
| Comprometer | aprobar, declarar listo, cambiar de etapa, radicar | Siempre una persona, con una tarjeta de confirmación en el hilo |

La etapa ya no decide qué herramientas hay. Decide qué contexto va primero en el prompt y qué
sugiere Hugo como siguiente paso.

### 2. Los controles como algo que Hugo conoce

`revisarRadicacion`, las alertas del presupuesto, el dictamen del validador y los bloqueos de la
evaluación se exponen como una herramienta de lectura, `queFalta`, que devuelve lo pendiente del
proyecto entero con su motivo y la herramienta que lo resuelve. Hugo la usa para contestar "¿qué
nos falta?" y para cerrar sus respuestas con el siguiente paso.

En la interfaz, cada bloqueo deja de ser un tooltip y pasa a ser una línea visible con
**Pedirle a Hugo**, que abre el hilo con el pedido ya escrito ("Confirma las tres cifras
estimadas del presupuesto"). El botón gris sigue ahí, pero ya no es un callejón sin salida.

### 3. Confirmaciones en la conversación

Cuando Hugo propone una acción de los dos últimos niveles, la respuesta trae una **tarjeta de
propuesta** con qué va a hacer, con qué datos y qué cambia, y los botones **Confirmar** y
**Ajustar**. Confirmar la lanza con quien confirmó como responsable. Ajustar deja escribir la
corrección. Hoy Hugo anota la acción y se lanza sola al terminar el turno si el equipo la pidió
(`lanzarAccionFase`). La tarjeta hace explícito ese acuerdo y lo extiende a los compromisos.

"Apruébalo" escrito en el hilo produce la misma tarjeta que el botón Aprobar. Si un control no
pasa, la tarjeta lo dice y ofrece resolverlo, en vez de un error.

### 4. Etapas como mapa

- **Todo proyecto entra por Ideación** y recorre todas las etapas. Si el expediente ya trae el
  material, Hugo arma la idea con él, la valida, y propone aprobarla y pasar a Estructuración en
  el mismo hilo. Un proyecto avanzado cruza las etapas en minutos, pero no se salta ninguna. Se
  quitan Estructuración y Formulación de `ESTADOS_INICIALES`.
- **Cambiar de etapa es una acción de Hugo** con tarjeta de confirmación, en los dos sentidos. Si
  en Formulación aparece un error de la idea, Hugo lo corrige en su sitio. Solo si el cambio
  invalida lo aprobado (otra línea, otra opción) propone volver de etapa y dice qué se pierde.
- El tablero se queda como vista de cartera. Arrastrar sigue para los estados finales (radicado,
  aprobado, rechazado), que dependen de la ART y no del gestor.

### 5. Un Hugo por proyecto

Consultas y los hilos de fase se juntan en **los hilos del proyecto**. Cada hilo guarda en qué
etapa se abrió, pero cualquiera puede hacer cualquier cosa. La memoria del proyecto y
`buscarHilos` ya son compartidas entre fases. Desaparece `proponerAccionEtapa`: Hugo actúa
directamente. El chat de cartera sigue aparte porque no es de un proyecto.

### 6. Artefactos al lado

La columna central sigue mostrando la ficha, el presupuesto, el documento técnico y los controles,
y es donde la persona revisa y edita a mano. Lo que Hugo cambia desde el hilo se resalta ahí con su
deshacer, como hoy en capítulos y requisitos. Con el [Modelo central MGA](2026-12-modelo-central-mga.md)
el artefacto principal pasa a ser el modelo, y las herramientas de cambiar en su sitio escriben
sobre él (fase 3 de ese plan).

## Fases

Cada una deja algo usable.

| # | Fase | Entrega | Depende de |
|---:|---|---|---|
| C0 | Todo entra por Ideación (hecha) | Quitar etapas iniciales avanzadas. Hugo propone aprobar la idea y pasar a Estructuración cuando el expediente ya lo sostiene | Nada |
| C1 | Qué falta (hecha) | Herramienta `queFalta` en todos los agentes. Bloqueos visibles con **Pedirle a Hugo** en lugar de tooltips | C0 |
| C2 | Tarjetas de propuesta (hecha) | Confirmar o ajustar en el hilo para trabajo largo y compromisos. Aprobar y declarar listo desde la conversación | C1 |
| C3 | Herramientas por riesgo (hecha) | Las herramientas de todas las etapas en todos los hilos. El compositor no se cierra fuera de la etapa | C2 |
| C4 | Hugo corrige cifras (hecha) | Cambiar en su sitio una cifra del presupuesto con valor, con fuente y deshacer | C3 |
| C5 | Un Hugo por proyecto (hecha) | Consultas y los hilos de fase se juntan. Se retira `proponerAccionEtapa` | C3 |

En C3 el ideador quedó aparte: fuera de Ideación sus herramientas no aplican, y corregir la ficha
aprobada va con C4 y la fase 3 del modelo MGA.

C4 quedó con la fase 4 del modelo MGA: `corregirCifras` cambia cifras con valor o llena un vacío
con la cifra de un documento, siempre con la cita verificada o con lo que dijo el equipo en el
hilo, y no pisa lo que escribió el equipo sin que lo pida. La cifra nueva llega sola al documento
técnico en revisión. La ficha aprobada de la idea sigue sin corregirse desde el hilo: los datos
que importan viven en el modelo, y Hugo los cambia ahí (ver
[Agentes de fase](../producto/agentes-de-fase.md#cambiar-en-su-sitio-y-deshacer)).

C5 quedó así. El panel de Hugo del proyecto ya no tiene modo Consultas: solo los hilos.
Estructuración y Formulación muestran la misma lista de hilos, con la etapa en que se abrió cada
uno. El hilo del ideador conversa antes de que haya una idea: lee el expediente y la biblioteca y
contesta, e idear se lanza con el botón **Idear** (ver [Ideación](../producto/ideacion.md)). Una
respuesta que cita un documento del expediente sin haberlo consultado lleva el aviso que antes
tenía Consultas. `pnpm eval:chat` mide ahora a Hugo en los hilos. El chat de cartera sigue en la
página de inicio.

C0 a C2 son cambios de interfaz y de herramientas sobre lo que ya existe y se pueden hacer antes
de la fase 1 del modelo MGA. C4 conviene hacerla junto con la fase 3 de ese plan, para que Hugo
escriba sobre el modelo y no dos veces.

## Cómo se mide

- Mensajes y clics desde que se crea un proyecto hasta declararlo listo, en dos o tres proyectos
  del piloto, antes y después.
- Proporción de acciones lanzadas desde el hilo frente a los botones.
- Veces que una persona se topa con un bloqueo y no hace nada después (abandono).
- La tasa de falsos cumplimientos del plan de calidad no debe subir: la flexibilidad no puede
  costar rigor.

## Preguntas abiertas

- ¿Qué acciones de trabajo largo puede lanzar Hugo sin tarjeta cuando la persona ya lo pidió de
  forma explícita? En C2 se dejó así: evaluar se lanza sola si el equipo la pidió, y armar el
  presupuesto y redactar el documento van con tarjeta. Revisarlo con el uso del piloto.
- ¿Quién puede confirmar un compromiso? Hoy cualquier persona con sesión. Si el equipo crece,
  hace falta un rol de responsable (también es pregunta abierta del plan del modelo MGA).
- Las conversaciones de Consultas no se migran a hilos: eran privadas y los hilos los ve todo el
  equipo. Cada persona sigue viendo las suyas en **Consultas anteriores** (el botón de historial
  del panel, solo si tiene alguna), de solo lectura, y las puede borrar. Revisar con el piloto si
  se pueden borrar del todo.
