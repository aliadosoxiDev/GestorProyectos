# Agentes de Estructuración y Formulación: hilos con Hugo

El panel de Hugo es un solo chat en todas las etapas. Aquí se cuenta cómo funciona y lo propio de
Estructuración y Formulación. Lo de la idea está en [Ideación](ideacion.md#el-hilo-del-agente). El
*Agente evaluador* y el *Agente formulador* son hilos de conversación, no tarjetas con un botón y
pasos fijos. El equipo le pregunta a Hugo, le pide que busque o lea algo, que cambie un capítulo o
corrija un requisito en su sitio, y que lance la evaluación, el presupuesto o la redacción del
documento desde la misma conversación. El código vive
en `features/agentes/`.

## El hilo

En pantalla y en lo que escribe Hugo, los hilos se llaman **chats** ("Chats del equipo", "Nuevo
chat", "Chat principal"). En el código, la base de datos y esta documentación siguen siendo hilos.

- **Los hilos del proyecto son los mismos en todas las etapas.** El principal
  (`principalDelProyecto`) se abre en Ideación y sigue siendo el mismo hasta el final. En los
  proyectos de antes, que pueden tener uno por etapa, es el de la etapa más avanzada. Los demás
  quedan en el selector (`SelectorHilos`) con el nombre de la etapa en que se abrieron, y en
  cualquiera se puede seguir escribiendo. Los hilos son del equipo: todos los ven y escriben en ellos.
- La etapa sale del estado del proyecto y no del hilo (`faseDelProyecto`). Decide qué contexto lee
  Hugo primero y qué sugiere. Cada mensaje guarda en `datos.etapa` la suya, y el hilo marca con una
  línea dónde cambió (`armarHiloProyecto`).
- Los mensajes van en `mensajes_fase`, y los de Ideación, atados a una versión de la idea. Lo que se
  escribió en Ideación antes del chat común sigue en `mensajes_hilo`. Un hilo puede tener de los dos: se juntan por fecha al mostrarlo y cuando
  Hugo lo relee, y un mensaje solo entra si nadie espera respuesta en ninguna de las dos tablas
  (`ultimoMensajeDeHilo`). Pasada Ideación, lo de esa etapa se ve como registro, sin deshacer ni aprobar.
- El componente es `AgenteFase` (`features/agentes/components/agente-fase.tsx`) y usa las mismas
  piezas que el ideador (`features/conversaciones/components/piezas-hilo.tsx`): burbujas del equipo,
  respuestas de Hugo en Markdown, la línea plegada con lo que hizo y las respuestas sugeridas bajo
  su última respuesta.
- Sobre el compositor va el **estado de la etapa** en una línea (`features/agentes/etapa.ts`): lo
  que corre ahora (evaluando, armando el presupuesto, redactando y en qué paso), el resultado que
  espera una decisión y, al empezar un hilo, atajos para mandarle a Hugo con un clic ("Evalúa el
  expediente", "Redacta el documento").
- Cuando la evaluación o el documento esperan revisión, los botones para **aprobar** (y en
  Estructuración, **rechazar**) quedan junto al compositor. También se puede aprobar desde la
  conversación: "apruébalo" escrito en el hilo produce una tarjeta de propuesta (ver
  [Tarjetas de propuesta](#tarjetas-de-propuesta)). Aprobar se deshabilita, con el motivo,
  si la evaluación tiene un bloqueo o el dictamen del documento no es favorable. Lo escrito en el compositor va como nota
  de la revisión. Pedir ajustes al documento se le dice a Hugo en el hilo: él cambia el capítulo o
  lanza la versión nueva.
- El **+** del compositor, `@` y `/` sirven para mostrarle un archivo a Hugo, señalar un documento o empezar un pedido. Un
  archivo del chat no entra al expediente. Ver [Adjuntar desde el compositor](documentos-de-hugo.md#adjuntar-desde-el-compositor).
- El compositor no se cierra fuera de la etapa. En un hilo de Formulación se puede pedir que corrija
  un requisito o estime una cifra del presupuesto, y al revés. Con el proyecto listo o radicado
  Hugo contesta, pero no cambia ni lanza nada y no se puede deshacer (`motivoProyectoCerrado` en
  `domain/fases.ts`). **Pedirle a Hugo** escribe en el agente de la etapa en que está el proyecto.

## Memoria e instrucciones del proyecto

El botón del libro en la cabecera de Hugo abre las instrucciones del equipo y el resumen editable.
El resumen se lee como una lista: cada línea se corrige o se borra en su sitio, y todo se guarda junto.
El texto guardado no cambia de formato, y lo que nadie toca queda idéntico
(`src/features/conversaciones/domain/borrador-memoria.ts`). Si la memoria cambió mientras alguien editaba,
el panel trae la versión nueva, le pasa sus cambios y marca lo que llegó para revisarlo antes de guardar.
Si las dos partes tocaron la misma línea, quedan ambas a la vista.
Ambos se comparten entre Ideación, Estructuración y Formulación. Las instrucciones también se fijan
al comenzar la generación de la idea, el presupuesto con su cronograma y el documento técnico.
La evaluación de requisitos y los validadores mantienen sus criterios independientes.

Tras guardar una respuesta en un hilo, Inngest procesa `hilos/turno-guardado` en segundo plano.
El modelo lector propone qué líneas del resumen agregar, cambiar o quitar por ese turno, y el código las
aplica (`src/features/conversaciones/domain/cambios-memoria.ts`). Cada cambio debe citar una frase del
turno. Si Hugo dejó una tarjeta sin confirmar, el turno va marcado y lo que se pidió ahí no se anota como
decidido. Lo que no se nombra queda igual. Si no cabe en 4.000 caracteres, primero se abrevian líneas sin perder cifras y después se quitan las menos importantes, solo hasta que quepa. Lo recién agregado no se toca.
Al deshacer un cambio de Hugo, el código agrega una línea que lo dice, sin pasar por el modelo ni borrar
nada (`src/inngest/edicion-deshecha.ts` y `notaDeshecho`).
Si aun así falla, el panel avisa la fecha del turno que no entró. El aviso se quita al guardar desde el panel.
Puede tardar en aparecer. El control de revisión de `memoria_proyecto` evita sobrescribir una edición
simultánea: el turno se vuelve a sumar sobre lo que guardó el equipo, hasta tres veces, y si no entra se avisa. Las instrucciones solo las cambia el equipo. Prevalecen la ficha y los documentos vigentes.

Para consultar discusiones anteriores se le puede pedir a Hugo «Busca en los chats qué acordamos
sobre población rural». La herramienta `buscarHilos` encuentra la frase literal y también los
mensajes que traen más de la mitad de sus palabras, en cualquier orden y sin tildes ni plurales
(`features/conversaciones/domain/palabras-busqueda.ts`). No reconoce sinónimos. Trae hasta ocho
mensajes, primero los que más coinciden, de otros hilos del mismo proyecto, incluso anteriores a la
primera actualización del resumen. Del hilo abierto trae solo lo anterior a los 40 mensajes que Hugo ya
relee completos (`MAX_MENSAJES_RELEIDOS`). Cada mensaje va entero hasta 3.000 caracteres, con el nombre del
chat, la fecha en hora de Colombia y los archivos que entregó, que Hugo puede volver a ofrecer con
`entregarArchivo` (`features/conversaciones/hallazgo-hilo.ts`). Vaciar el resumen conserva los mensajes. Las consultas
anteriores de cada persona (de cuando el proyecto tenía chat de Consultas) y el chat de cartera
quedan fuera tanto del resumen como de la búsqueda.

## Lo que hace Hugo en un turno

`escribirAHugoEnFase` guarda el mensaje y manda `fase/mensaje`. La función de Inngest
`conversar-fase` contesta en las tres etapas: `server/turno-ideacion.ts` trabaja sobre la idea y
`server/turno-etapa.ts`, sobre el proyecto desde Estructuración.

`conversar-fase` (`inngest/functions/conversar-fase.ts`) contesta con el motor
`responderEnFase` (`features/agentes/server/conversar-fase.ts`), que comparte lo del ideador:

- La respuesta se ve crecer en vivo por el canal `hilo-fase:<hiloId>` (`features/agentes/canal.ts`)
  y `RespuestaEnVivoFase` la muestra con lo que va leyendo y buscando.
- Herramientas comunes: búsqueda en internet (hasta 4 por turno), la biblioteca de Aliados Oxi
  (`buscarEnReferencia`, `leerReferencia`), la calculadora (`calcular`), el expediente
  (`buscarEnExpediente` con búsqueda BM25, `leerTablasExpediente`, `calcularTablasExpediente` y
  `leerDocumentoExpediente`, en tramos y con el texto que se extrajo al subir cada documento) y
  `sugerirRespuestas`, con hasta 3 respuestas para el siguiente paso.
- `queFalta` (`features/radicacion/server/herramienta-que-falta.ts`) trae lo pendiente del proyecto
  entero con su motivo y con quién lo resuelve (ver [Qué falta](#qué-falta)).
- `revisarDrive` (`features/expediente/server/herramienta-drive.ts`) compara en el momento la carpeta
  de Drive vinculada con el expediente: dice si un archivo está allí, qué falta por copiar y cuándo
  fue la última copia. Si falta algo y la carpeta no está pausada, adelanta la sincronización. La
  tiene Hugo en los chats de todas las etapas, también en Ideación.
- El contexto no trae el texto del expediente sino su inventario (`expediente/domain/inventario.ts`): los
  documentos por categoría con el resumen y los municipios de la ficha de clasificación. Los
  archivos que solo cambian al final del nombre, como una encuesta por municipio, van en una
  línea con sus variantes. Con cientos de archivos Hugo ve de qué está hecho el expediente y
  busca el dato en vez de abrir archivos por el nombre.
- Una respuesta que cita un documento del expediente que Hugo no abrió en el turno lleva al final un
  aviso con su nombre: la cifra puede no salir de ahí (`avisoSinConsulta` en `expediente/domain/citas-expediente.ts`).
- `leerDocumentoExpediente` (`expediente/server/leer-documento-expediente.ts`) acepta el nombre sin
  tildes, mayúsculas ni extensión. Si una parte del nombre coincide con varios documentos no abre
  ninguno: devuelve los candidatos.
- `buscarEnExpediente` arma el índice en la primera búsqueda del turno y lo reutiliza. Busca solo
  en el texto ya extraído con la versión vigente del extractor. Los documentos que quedan fuera
  (pendientes o ilegibles) se nombran en `documentosSinTexto` para que Hugo los abra antes de decir
  que algo no está.
- `leerTablasExpediente` devuelve completas las tablas que coinciden con un encabezado en un
  documento o en una serie, y `calcularTablasExpediente` cuenta y suma sus filas en código (ver
  `docs/arquitectura/expediente-en-el-contexto.md`). `cruzarTablasExpediente` empareja dos cuadros y
  nombra las filas que no aparecen en el otro.
- `cotizarSimulador` (`expediente/server/herramienta-simulador.ts`) cotiza cantidades de dotación escolar
  con la cuenta del simulador de Colombia Compra y entrega el archivo oficial con la solicitud llena
  (ver [Precios de acuerdos marco](../referencia/precios-acuerdos-marco.md#el-simulador)).
- `ejecutarCodigo` (`expediente/server/herramienta-codigo.ts`) corre Python sobre copias de los archivos del
  expediente. Solo existe en los hilos de Ideación y Estructuración, y donde haya con qué ejecutar: `CODIGO_IMAGEN` en local y
  `CODIGO_VERCEL_IMAGEN` en producción (ver [el plan](../planes/2026-12-hugo-ejecuta-codigo.md)). El código se despliega en cada paso de la línea de trabajo.
- `leerCronograma` y `cambiarCronograma` (`expediente/server/herramienta-cronograma.ts`) leen un cronograma de Excel y le
  corren las barras a partir de fechas, donde exista `ejecutarCodigo`
  (ver [Plazos y cronogramas](documentos-de-hugo.md#plazos-y-cronogramas)).
- Cada turno termina con un recordatorio del sistema (`RECORDATORIO_TURNO` en
  `conversaciones/reglas-respuesta.ts`): cruzar con la herramienta, contestar en menos de 300 palabras,
  no repetir lo que ya está en el chat, buscar lo que ya se hizo antes de recalcularlo y avisar si lo
  que se valora no está en la ficha, una sola vez por chat. Va después del mensaje del equipo y fuera del caché.
- Un turno tiene hasta 16 pasos y en el último ya no puede usar herramientas. Si termina sin texto,
  una segunda llamada sin herramientas le pide la respuesta. Si la respuesta se corta por el tope de
  salida, Hugo la retoma una vez desde el último paso que terminó, con el esfuerzo más bajo del modelo
  (`domain/retomar-corte.ts`). No la retoma si el turno ya pasó de 170 segundos, porque la función tiene 300.
  Si se vuelve a cortar y no había ningún archivo, el hilo le dice al equipo que la pida con un esfuerzo menor o más acotada.
- A los 250 segundos el turno deja de trabajar y entrega lo que tenga (`domain/tiempo-del-turno.ts`): los archivos ya
  hechos, el último Excel que el control devolvió con la lista de lo que no cuadra, una respuesta corta con lo que
  alcanzó y lo que faltó, y un botón para seguir. Si el archivo ya se había entregado, contesta como en un turno normal y
  el botón no sale: seguir solo invitaba a cambiarlo sin necesidad. Si no alcanza a escribirla antes del segundo 283, la pone el código.
  Lo mismo pasa si la respuesta no cabe y ya había un archivo
  (ver [el incidente](../incidentes/2026-12-turno-largo-perdido-a-los-300-segundos.md)).
- Mientras contesta, el botón de enviar se vuelve **Detener** (`detenerRespuestaEnFase`): queda una
  respuesta detenida en el hilo, el turno corta el modelo y no guarda ni lanza nada.
- Los turnos de un proyecto van de a uno, y mientras Hugo contesta en un hilo no se puede escribir
  otro mensaje en ese hilo (`agregarMensajeFase` bloquea la fila del hilo). Si Hugo contesta después
  de que el equipo escribió otra cosa, la respuesta se descarta.

Hugo tiene las herramientas de las dos etapas en cualquier hilo (`server/agente-proyecto.ts`), sin
las que el estado del proyecto haría fallar: sin presupuesto no recibe las de cifras y sin documento
no recibe las de capítulos. Una llamada rechazada gasta un paso, y cada paso relee el contexto. Qué
sobra y por qué lo dice `domain/disponibles.ts`, y el motivo va en el contexto para que Hugo lo
explique. Una herramienta nueva que dependa del estado se declara ahí. Además, cada
herramienta revisa si su artefacto se puede cambiar (una evaluación o un documento en revisión, un
presupuesto armado) y, si no, le dice a Hugo por qué. Las que cambian la etapa (aprobar la evaluación,
aprobar el documento) exigen además que el proyecto esté en ella (`enEtapa`). La etapa del hilo
decide el orden del contexto (lo suyo primero) y qué sugiere Hugo como siguiente paso. Los cambios
vigentes de Hugo se cuentan en los hilos de las dos etapas (`data/listar-mensajes-proyecto.ts`).

Las dos llevan además el paquete de certificados con lo que lleva y en qué va
(`server/agente-certificados.ts`, herramienta `prepararCertificados`), la ficha, la etapa del proyecto y la del hilo, el inventario del expediente y
el índice de la biblioteca.

| Etapa | Contexto | Herramientas |
|---|---|---|
| Estructuración (`server/agente-estructuracion.ts`) | la última evaluación (lo que no cumple, riesgos, si quedó desactualizada y qué requisitos se corrigieron desde el hilo), el presupuesto y el cronograma | `leerRequisitos` (justificación, soportes y comprobaciones de cada requisito), `corregirRequisito`, `vaciosPresupuesto`, `estimarCifras`, `leerCifrasPresupuesto`, `corregirCifras`, `evaluarExpediente`, `armarPresupuesto` |
| Formulación (`server/agente-formulacion.ts`) | el documento técnico (estado, dictamen del validador, capítulos cambiados desde el hilo, índice de capítulos con su largo y datos por confirmar) | `leerCapitulo`, `editarCapitulo`, `redactarDocumento` |

## Lanzar desde el hilo

Las herramientas de acción no lanzan nada: revisan si se puede (`motivoParaNoEvaluar`,
`motivoParaNoArmar`, `motivoParaNoRedactar`, los controles de aprobar y de radicación) y dejan la
acción anotada en la respuesta, en `accion`. Así una respuesta detenida o descartada no deja nada
corriendo. Todas pasan por `lanzarAccionFase` (`features/agentes/server/lanzar-accion.ts`), que usa
las mismas funciones de `server/` que los botones de la página.

- **Evaluar** es barato y se lanza sola: Hugo la deja lista solo si el equipo la pide o la confirma,
  y `conversar-fase` la lanza en otro paso, después de guardar la respuesta, con quien escribió el
  mensaje como quien la pidió. Si nada de lo que lee el evaluador cambió desde la última evaluación
  (misma huella), la herramienta se lo dice a Hugo y solo la repite con `forzar` si el equipo insiste.
- Lo demás va con **tarjeta de propuesta** y lo lanza la persona que la confirma.

### Tarjetas de propuesta

El trabajo largo y caro (armar el presupuesto, preparar los certificados, redactar el documento) y los compromisos (aprobar la
evaluación, aprobar el documento, declarar el proyecto listo) no los lanza Hugo. Los propone
(`armarPresupuesto`, `prepararCertificados`, `redactarDocumento`, `proponerAprobarEvaluacion`, `proponerAprobarDocumento`,
`proponerDeclararListo`) y su respuesta trae una tarjeta (`components/tarjeta-propuesta.tsx`) con qué
va a hacer, con qué datos (las indicaciones de la redacción o la nota de la revisión) y qué cambia,
y los botones **Confirmar** y **Ajustar**. Qué acción va con tarjeta lo dice
`domain/propuestas.ts`. Hugo puede dejar una tarjeta cuando es el siguiente paso claro, sin que se
lo pidan: nada pasa hasta que alguien confirme.

- La acción guarda `confirmacion: null` mientras espera. `conversar-fase` no la lanza.
- **Confirmar** (`confirmarPropuestaDeHugo`) anota quién y cuándo en la misma transacción que
  bloquea el hilo (`data/confirmar-propuesta-fase.ts`), así dos clics no la lanzan dos veces. Luego
  la lanza con esa persona como responsable y el hilo muestra cómo terminó.
- Solo se confirma la propuesta de la última respuesta del hilo. **Ajustar** deja escrito en el
  compositor el comienzo de la corrección. Al mandarla, la propuesta queda atrás, se ve como "sin
  confirmar" y Hugo contesta con otra si hace falta.
- Al idear, la tarjeta trae los datos que cambian (`cambios`): lo que dice hoy la ficha, cómo queda y la fuente.
  La persona corrige una fila ahí mismo y confirma. `conCorrecciones` suma lo corregido al final de las
  indicaciones, como lo que manda, y Hugo lo relee en el historial.
- Si lo que se va a idear cambia el alcance, `server/proponer-idea.ts` le pide a Hugo proponerlo primero en
  [Alcance](alcance.md). La tarjeta avisa si hay un cambio por confirmar o si falta el listado de sedes.
- Si un control no pasa al proponer, la herramienta le da el motivo a Hugo, que lo explica y ofrece
  resolverlo en vez de dejar la tarjeta. Si deja de pasar entre la propuesta y la confirmación (otra
  persona aprobó, el documento cambió de edición, apareció una cifra estimada), la tarjeta queda con
  el motivo y **Pedirle a Hugo**.
- Aprobar el documento va sobre la edición del PDF que tenía el documento al proponerlo
  (`sobre.edicion`): si cambió, no se aprueba. Si Hugo cambió capítulos en el mismo turno, no
  propone aprobar hasta el dictamen nuevo.
- Hugo relee en el historial si su propuesta espera, se confirmó o no se pudo (`notaDeAccion`).

Rechazar la evaluación sigue siendo solo el botón del panel.

Detalles de cada acción:

- **Armar el presupuesto**: conserva lo que el equipo corrigió a mano, como desde el botón.
- **Redactar**: `indicaciones` es la instrucción para el formulador, completa y con las fuentes. Si
  el documento espera revisión, queda con ajustes pedidos y la versión nueva parte de él
  (`redactarDocumento` en `features/formulacion/server/lanzar-formulacion.ts`).

Los botones de la columna central (*Evaluar completitud*, *Redactar con Hugo*, *Armar presupuesto*,
*Declarar listo para radicar*) y los de aprobar junto al compositor siguen haciendo lo mismo con las
mismas funciones de `server/` (`revisarEvaluacionDe`, `revisarDocumento`, `declararListo`).

## Qué falta

`queFalta` (`features/radicacion/domain/que-falta.ts`) junta lo pendiente del proyecto entero, en
el orden de las etapas: la idea aprobada, el expediente con soportes, los tres controles de
radicación (presupuesto, requisitos y documento técnico) y, si todo pasa, que una persona lo
declare listo. Lo decide el código con lo guardado, sin llamar al modelo. Cada pendiente trae qué
falta, quién lo resuelve y con qué herramienta o botón, y un pedido para Hugo cuando él puede
ayudar. El primero es el siguiente paso. La herramienta la tienen el ideador y los hilos de
Estructuración y Formulación, y las instrucciones les piden usarla para contestar «¿qué
nos falta?» y cerrar con el siguiente paso.

También avisa los cambios de alcance sin confirmar y lo que se hizo con el anterior (ver
[Alcance](alcance.md#lo-que-se-hizo-con-el-alcance-anterior)).

En la columna central y en el hilo, un bloqueo ya no va en un tooltip: se ve como una línea con
**Pedirle a Hugo** (`proyectos/components/pedirle-a-hugo.tsx`), que deja el pedido escrito en el
compositor del agente de la etapa sin mandarlo. Así pasa con el botón de aprobar del hilo (cifras
estimadas en Estructuración, observaciones graves en Formulación), el certificado de precios y los
controles de radicación. El botón sigue gris.

## Cambiar en su sitio y deshacer

Para un cambio puntual Hugo no lanza otra versión: cambia el documento o la evaluación que espera
revisión y el equipo lo puede deshacer.

- **Un capítulo** (`editarCapitulo`): Hugo lee el capítulo y manda operaciones que buscan el texto
  tal cual: reemplazar un fragmento (vacío lo borra), agregar un párrafo después de un texto, o
  agregar o quitar una fila de una tabla por su título. El código las aplica en
  `aplicarOperacionesCapitulo` (`features/agentes/domain/edicion.ts`): si un texto no aparece o aparece
  más de una vez, o una fila no tiene tantas celdas como columnas, no cambia nada y Hugo recibe el
  error para corregirlo en el mismo turno. Los árboles y las tablas de presupuesto y cronograma no
  se tocan así: van con una versión nueva o en la tabla del presupuesto.
- **Un requisito** (`corregirRequisito`): cuando el evaluador leyó mal un soporte, Hugo deja el
  veredicto, la justificación, la acción requerida y los documentos que lo soportan, que tienen que
  estar en el expediente. Para marcar `cumple`, `parcial` o `no_aplica` debe citar al menos un
  fragmento de 12 a 500 caracteres leído ese turno con `leerDocumentoExpediente`. Para
  `no_cumple` puede faltar el soporte. El servidor comprueba cada cita contra el tramo leído
  del documento indicado y la guarda en la justificación con el rango de páginas disponible.
  El equipo revisa si la cita justifica el veredicto. El resumen, los riesgos y la carta de la evaluación no se recalculan.
- **Cifras estimadas del presupuesto** (`vaciosPresupuesto`, `estimarCifras`): solo cuando el
  equipo pide en el hilo un estimado. Hugo lista los vacíos (precios, cantidades, costeo de gerencia
  e interventoría, pólizas y fiducia), busca referencias y llena cada uno con su base en una frase
  (la página o el proceso del precio, o el supuesto de la cantidad). Solo llena vacíos, nunca cambia
  una cifra con valor. La cifra queda con origen `estimado` y se ve en ámbar en la tabla. Mientras
  haya una sin confirmar, el presupuesto tiene una alerta alta, no se puede aprobar la evaluación
  para pasar a Formulación (`revisarEvaluacion` la rechaza y el botón se deshabilita) y el
  certificado de precios no se descarga. El equipo la confirma guardándola en la tabla, igual o con
  la cifra real, y queda como del equipo. Al volver a armar, un estimado se queda solo donde la
  corrida nueva dejó el vacío (`conservarEstimados`).
- **Cifras corregidas del presupuesto** (`leerCifrasPresupuesto`, `corregirCifras`): cuando el
  equipo le dice a Hugo la cifra correcta o le pide corregirla con un documento del expediente.
  Hugo lista las cifras con su valor y su origen y cambia las que hagan falta, cada una con su
  fuente: la cita de un documento del proyecto, que el código verifica como en el modelo MGA (que
  esté en lo que Hugo leyó en ese turno y traiga el número, también como porcentaje), o que el
  equipo la dijo en el hilo, y entonces queda como del equipo a nombre de quien escribió. Sin fuente
  no cambia nada, y una cifra que escribió el equipo solo cambia si el equipo lo dice: si el
  documento trae otra, Hugo cuenta la diferencia y el equipo decide. Las reglas están en
  `features/agentes/domain/correcciones.ts`. La corrección guarda el valor y la fuente de antes, y
  bajo la respuesta se ve la cifra de antes tachada junto a la nueva.

Los cambios no se guardan mientras Hugo escribe: quedan en un registro del turno
(`registroEdiciones`) y lo que Hugo vuelve a leer ya los trae. `agregarMensajeFase` los aplica en la
misma transacción que guarda la respuesta (`data/cambiar-en-sitio.ts`), solo si la formulación o la
evaluación sigue en revisión y el capítulo o el requisito está como Hugo lo leyó. Las cifras del
presupuesto van una por una: se cambia lo que sigue como Hugo lo leyó (vacío para un estimado, con
su valor y su fuente para una corrección) y, al deshacer, vuelve a como estaba lo que sigue como lo
dejó Hugo, sin depender de una revisión abierta. Si Hugo cambia la misma cifra dos veces en un
turno, deshacer vuelve a lo que había antes del primer cambio. Un cambio en el presupuesto o en el
modelo MGA pone al día el [documento técnico en revisión](formulacion.md#documento-al-día-con-los-datos). Si no, la
respuesta se guarda con un aviso de que el cambio no quedó. Una respuesta detenida o descartada no
cambia nada.

Bajo la respuesta queda qué cambió, con el antes y el después, y el botón **Deshacer**
(`deshacerCambioDeHugo`). Deshacer devuelve lo que no se volvió a cambiar después, solo mientras
Hugo no esté contestando en ningún hilo del proyecto y sobre la formulación o la evaluación que sigue en revisión. El
estado de la etapa cuenta los capítulos o requisitos que Hugo cambió y nadie deshizo.

Después de un cambio en un capítulo o de deshacerlo, la función `recompilar-documento`
(`inngest/functions/recompilar-documento.ts`) revalida el documento completo para detectar contradicciones
entre capítulos y luego vuelve a armar el PDF. Varios cambios seguidos se agrupan durante cinco
segundos. El validador usa los insumos actuales y los controles de fuentes de la redacción inicial.
Los vacíos se guardan juntos, así que el control automático de datos por confirmar solo detecta
su ausencia cuando no se declaró ninguno en todo el documento.

El dictamen guarda la edición en `validacion.edicion`. Si falta la marca, solo cubre la redacción
original. Un resultado tardío se descarta si ya cambió la edición o terminó la revisión.
Si falla la compilación, el reintento reutiliza el dictamen vigente. Cada cambio suma uno a `ediciones_documento` de la formulación y el PDF
anota de qué edición es (`pdf_de_edicion`). Cada edición se sube a una ruta propia
(`<id>-<edición>.pdf`) y la anterior se borra, así ningún caché muestra el PDF de antes.

Mientras el dictamen o el PDF van atrasados, el panel oculta la aprobación y `registrarRevisionFormulacion` rechaza la aprobación (pedir ajustes sí se puede). Si falla la validación o la compilación, queda el motivo en `error_pdf`, el panel lo muestra con el botón
**Solicitar validación y PDF** (`rearmarPdfFormulacion`) y el equipo también puede deshacer el cambio.

## Pendiente

Revalidar solo los capítulos cambiados y reevaluar un requisito con el evaluador sin repetir la
evaluación completa. Ver [Agentes de fase con
hilos](../planes/2026-12-agentes-de-fase-con-hilos.md).
