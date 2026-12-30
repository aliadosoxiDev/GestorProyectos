# Formulación: agente formulador, validador y documento técnico

Cuando un proyecto pasa la revisión de Estructuración queda en Formulación. Ahí Hugo redacta el
documento técnico con la estructura de la plantilla de la biblioteca (`13. Plantilla Documento
Técnico.docx`), un segundo agente lo valida, se compila el PDF con el servicio LaTeX y una persona
lo aprueba o pide ajustes. Es una primera versión usable: el documento sale completo y con
fuentes, pero los datos que el expediente no trae quedan como *por confirmar*.

## Flujo

1. En la carpeta Documento técnico (`/proyectos/[id]/documento`), *Redactar con Hugo*, o desde el
   hilo del *Agente formulador* en el panel de Hugo, donde Hugo lanza la redacción con las
   indicaciones que acuerde con el equipo (ver [Agentes de Estructuración y
   Formulación](agentes-de-fase.md)). Solo en estado `en_formulacion` y con una sola formulación
   corriendo por proyecto.
2. La función de Inngest `formular-documento` (`inngest/functions/formular-documento.ts`):
   - **Contexto** (`features/formulacion/server/contexto.ts`): la biblioteca para el uso
     `formulador` (normativa de la modalidad, plantillas, sección del Anexo 1 de la línea y el
     ejemplo de documento técnico) hasta el 40 % del presupuesto de contexto, el expediente
     completo, la ficha, la última idea aprobada, la última evaluación aprobada con los
     requisitos que no se cumplen del todo y el presupuesto y el cronograma de Estructuración
     (`features/presupuesto/texto-agentes.ts`). Va primero y con caché.
   - **El documento es una vista de los datos** (`features/formulacion/vistas.ts`). El contexto
     lleva el [modelo MGA](modelo-mga.md), las tablas que pone el código y los marcadores de cifras.
     Al terminar la redacción, `conVistas` quita las tablas que el formulador haya escrito en los
     capítulos que tienen vista y deja en su lugar un bloque `vista` (alineación, oferta y demanda,
     población, alternativas, involucrados, cadena de valor, riesgos, operación y mantenimiento,
     productos, presupuesto, cronograma, fuentes de financiación y evaluación económica). El árbol de problemas sale
     del modelo, y el de objetivos toma del modelo el centro y los medios directos y del formulador
     los fines y los medios indirectos si cuadran. También fija la duración con la del cronograma y
     declara como vacío los ítems sin precio o sin cantidad. Las cifras de la prosa van como
     marcadores (`{{poblacion_objetivo}}`, `{{valor_total}}`, `{{valor_total_letras}}`,
     `{{duracion_meses}}` y los demás de `MARCADORES`). Lo guardado lleva las vistas y los
     marcadores sin resolver: `documentoConDatos` los resuelve con el modelo, el presupuesto y el
     cronograma al armar el PDF, al descargar la fuente y al validar. Un marcador sin dato sale
     *por confirmar*. Sin modelo o sin presupuesto, la vista sale como un párrafo de lo que falta.
   - **Redacta** (`server/agente-formulador.ts`) por grupos de capítulos
     (`features/formulacion/domain/capitulos.ts`), cada uno en su paso. El *planteamiento*
     (introducción, política pública, justificación, problema y objetivos) va primero: escribe el
     caché y fija el nombre corto, la duración y los árboles de problemas y objetivos. Los otros
     tres grupos (diagnóstico, solución y gestión) corren en paralelo con el planteamiento a la
     vista, para que todos cuenten la misma historia.
   - Todos los grupos piden la misma salida (`salidaFormuladorSchema`) y el código se queda con
     lo de cada uno (`salidaDelGrupo`). Anthropic le pasa el esquema de salida al modelo como un
     prompt de sistema, así que un esquema por grupo invalidaba el caché entre grupos y cada uno
     volvía a escribir el contexto completo.
   - **Valida** (`server/agente-validador.ts`): con el mismo contexto, revisa el documento ya
     resuelto (evidencia, norma, completitud y calidad) y anota cada observación en un capítulo. No
     juzga las tablas ni la coherencia de la cadena de valor que pone el código: esas observaciones
     las agrega `revisarDocumento` con la [coherencia del modelo](modelo-mga.md#coherencia), cada
     una en su capítulo y marcada `origen: "modelo"` (`features/formulacion/domain/coherencia-modelo.ts`).
     Cuentan en el dictamen, pero no mandan a redactar otra vez: se corrigen en el modelo. Un
     marcador que el código no conoce es una observación media. El código decide: no pasa si hay
     una observación alta (`features/formulacion/domain/validacion.ts`).
   - Las fuentes de las tablas las revisa el código, sin llamada al modelo
     (`features/formulacion/domain/fuentes.ts`): una fuente que no nombra un documento del expediente,
     una fuente de la idea, la normativa de la biblioteca ni "Elaboración propia" es una
     observación media. Los ejemplos y las plantillas de la biblioteca no valen como fuente: los
     ejemplos traen cifras de otro proyecto.
     También (`features/formulacion/domain/por-confirmar.ts`): un grupo que deja datos "por confirmar" en
     el texto sin declarar ningún vacío es una observación media, porque el equipo solo ve los
     vacíos como lo que hay que conseguir.
   - Si hay observaciones altas o medias sobre algún capítulo (o una general alta), se vuelven a
     redactar solo los grupos afectados, con su versión anterior (incluidos sus vacíos) y las
     observaciones. El planteamiento va primero y se le pide dejar los árboles, el nombre corto,
     la duración y los objetivos como están salvo que una observación pida cambiarlos. Después el
     código compara
     esos datos con la versión anterior (`cambiosDelHilo`): si cambiaron, se rehacen también los
     demás grupos sobre el planteamiento corregido, para que no cuenten otra historia. Lo que
     cambió queda en la salida de la corrida de Inngest (`hilo`) y como etiqueta `hilo-<parte>`
     en las trazas de Langfuse de los grupos rehechos, para medir cuántas veces se rehace todo y
     por qué. Una general
     alta rehace todos. Son a lo sumo dos versiones (`MAX_RONDAS`).
   - La concurrencia de Inngest cuenta pasos, no corridas: el límite por proyecto deja correr los
     tres grupos a la vez. Que no haya dos formulaciones en proceso del mismo proyecto lo asegura
     un índice único parcial (`formulaciones_una_en_proceso_uq`), no la revisión previa de
     `solicitarFormulacion`, que no alcanza con dos clics seguidos.
   - Si una corrida se cancela o se pierde en Inngest, nadie marca la formulación fallida y el
     índice no dejaría lanzar otra. Por eso una formulación en proceso que no avanza hace una hora
     (`VENCE_SIN_AVANZAR_MS`) se muestra como vencida y `solicitarFormulacion` la marca fallida
     antes de lanzar la nueva. Avanzar, guardar y marcar fallida solo tocan formulaciones en
     proceso: una corrida vieja que despierte se detiene sin pisar la nueva.
   - Mientras Hugo redacta, el panel tiene **Detener** (`detenerFormulacion`). La formulación queda
     fallida con el error `DETENIDO_POR_EL_EQUIPO`, que el panel muestra como detenida, y la
     siguiente parte del mismo documento del que partía. Una detenida no tapa a la anterior: al
     buscar la última formulación o evaluación, las detenidas van al final (`src/db/detenidas.ts`), y
     al detener una reevaluación el proyecto vuelve a la etapa de la que había. La evaluación y el armado del presupuesto
     tienen el mismo botón. `cancelOn` cancela la corrida en Inngest, pero no interrumpe el paso que
     ya empezó: `src/inngest/con-detencion.ts` mira la base cada cinco segundos y corta la llamada
     al modelo. El presupuesto tiene una sola fila por proyecto, así que cada corrida se reconoce
     por su `armandoDesde`. Una evaluación que no avanza hace una hora también se da por vencida.
   - Cada paso vuelve a leer los insumos de la base, porque las salidas de los pasos deben ser
     pequeñas. Para que todos los capítulos salgan de la misma versión, el primer paso
     (`fijar-insumos`) guarda una huella de la ficha, el expediente, la idea, la evaluación y el
     presupuesto (`features/formulacion/domain/huella-insumos.ts`). Antes de redactar o validar, el
     código la compara. Si algo cambió, la formulación falla sin reintentos y le dice al equipo
     qué cambió para que vuelva a formular. Los documentos cuentan por su archivo y no por el
     texto extraído, que el primer paso puede guardar sin que el documento cambie. Al compilar ya
     no se compara: el documento quedó redactado con una sola versión.
   - **Compila** (`server/armar-pdf.ts`): arma la fuente LaTeX, la manda al servicio
     (`src/lib/documentos/compilador-latex.ts`) y sube el PDF a `<proyectoId>/formulacion/<id>.pdf` en el
     bucket. Un `422` del servicio es un error de la app y no se reintenta. Un `503` o una caída
     de red, sí.
3. La persona ve el dictamen, el PDF incrustado, los datos por confirmar y puede descargar el PDF
   o la fuente `.tex` para editarla a mano. **Aprueba** desde el panel de Hugo o le pide a Hugo en
   el hilo lo que hay que ajustar: él deja la formulación rechazada y lanza otra que parte de ella
   con esas indicaciones. Solo se aprueba con el **dictamen favorable**: si el validador dejó
   observaciones graves, el botón queda deshabilitado y queda pedir ajustes. La aprobación incluye
   la edición que muestra el panel. La base solo la registra si esa edición coincide con el
   documento, el dictamen favorable y el PDF en el momento de decidir. Aprobar no mueve el
   proyecto (ver [Declarar listo para radicar](#declarar-listo-para-radicar)). Al editar o deshacer un capítulo desde el hilo se
   [revalida el documento completo](agentes-de-fase.md) antes de recompilar. Si alguien editó y recompiló mientras tanto, se pide revisar el PDF vigente.
   Al aprobar se toma una [foto del modelo MGA](modelo-mga.md#fotos).

El formulador y el validador reciben el [alcance](alcance.md#al-redactar-el-documento-técnico) confirmado, que
manda sobre el expediente, la idea, el presupuesto y el modelo MGA.

Si Hugo omite un capítulo o lo deja vacío, se le piden hasta dos veces más solo los que faltan
(`domain/capitulos-faltantes.ts`). Al corregir, si tampoco llega, queda el de la ronda anterior. Un capítulo que siga
sin redactar es una observación alta y no deja aprobar.

Si la respuesta de un grupo se corta, se pide otra vez antes de dar por fallida la redacción.

Si la respuesta del validador se corta, se pide una vez más con otro muestreo: DeepSeek a veces repite la misma
observación hasta el máximo de salida, y sin azar lo volvería a hacer.

## Documento al día con los datos

La huella del dictamen (`validacion.huella`) es la del documento resuelto con los datos. Cuando
cambia el modelo MGA o el presupuesto (en el panel, en la tabla, al armarlo o por Hugo desde un
hilo, y también al deshacer), se manda `proyecto/datos-cambiados`. La función
`actualizar-documento` (`inngest/functions/actualizar-documento.ts`) agrupa los cambios durante
cinco segundos, resuelve el documento en revisión con los datos actuales y compara la huella
(`server/documento-al-dia.ts`). Si cambió, sube la edición del documento y lanza
`recompilar-documento`, que lo revalida y arma el PDF de nuevo. Mientras tanto no se puede aprobar,
igual que tras editar un capítulo. La formulación guarda en `datos` el modelo, el presupuesto y el
cronograma con que se armó su PDF: un documento aprobado queda con esos datos aunque después cambien.

## Declarar listo para radicar

Debajo del documento, la página muestra los **controles de radicación**
(`features/radicacion/domain/controles.ts`). Los decide el código con lo que ya está guardado:

| Control | Bloquea si |
|---|---|
| Elegibilidad | La línea de inversión no es de las que admite el régimen, un municipio no es del departamento o faltan modalidad, opción, línea o departamento en la ficha. En Reconstrucción, también si algún municipio no tiene soporte de la afectación (ver [Elegibilidad](modelo-mga.md#elegibilidad)) |
| Documento técnico | No hay documento, no está aprobado, o el dictamen o el PDF no son de su última edición o el dictamen no es favorable |
| Revisión de requisitos | No hay evaluación, la última está en curso, falló, se rechazó o no está aprobada, o algún requisito obligatorio quedó en `no_cumple` sin una [excepción interna](requisitos.md#excepciones-internas) que lo admita. Aquí se exige todo, aunque en Estructuración fuera pendiente |
| Presupuesto y cronograma | No hay presupuesto, Hugo lo está armando o tiene alertas altas (cifras faltantes, estimados sin confirmar, reglas de los Anexos 13 y 23, cronograma) |
| Modelo MGA coherente | No hay modelo o tiene observaciones graves de [coherencia](modelo-mga.md#coherencia) |
| Cifras clave del modelo con respaldo | Falta la magnitud del problema, la población afectada u objetivo, los beneficiarios de un sitio o la meta de un indicador, alguna no tiene fuente ni la confirmó el equipo o hay citas vencidas |
| Afectaciones OXI-R | En Reconstrucción falta acreditar un sitio intervenido o completar el reparto de una partida (ver [Afectaciones OXI-R](modelo-mga.md#afectaciones-oxi-r)) |
| Evaluación económica y fuentes de financiación | Las fuentes no suman el valor total del proyecto o alguna no dice cuánto aporta. Con parámetros del DNP cargados, también si la evaluación no se calcula o algún supuesto del flujo no tiene respaldo. Sin parámetros cargados la evaluación se muestra como aviso y no se exige (ver [Evaluación económica](modelo-mga.md#evaluación-económica-y-programación)) |
| Observaciones de la radicación respondidas | Solo si la ART o el ministerio dejaron observaciones: alguna sigue sin respuesta (ver [Observaciones](requisitos.md#observaciones-de-la-radicación)) |

Cada control que no pasa dice qué falta y, si Hugo puede resolverlo, lleva **Pedirle a Hugo**, que
deja el pedido escrito en el hilo de Formulación. Los mismos controles alimentan la herramienta
`queFalta` de Hugo (ver [Agentes de fase](agentes-de-fase.md#qué-falta)).

Sin bloqueos, una persona lo declara listo con **Declarar listo para radicar**
(`declararListoParaRadicar`), que vuelve a revisar los controles en el servidor antes de mover el
proyecto a `listo` y guarda una foto del [modelo MGA](modelo-mga.md#fotos). Desde el tablero ya no
se arrastra de Formulación a Listo para radicar. Los
controles que se suman por fase están en el
[plan del modelo central MGA](../planes/2026-12-modelo-central-mga.md#control-de-radicación).

## El agente entrega datos, no LaTeX

El formulador responde con salida estructurada: por capítulo, bloques (`parrafo`, `lista`,
`tabla`, `arbol`) y apartados de nivel 2 a 4. La app convierte eso en LaTeX con la clase `hugo`
(`features/formulacion/documento-latex.ts`) y todo el texto pasa por `escaparLatex`. Así:

- el modelo no puede romper la compilación ni ejecutar comandos de TeX,
- los títulos de los capítulos y su orden los pone el código, según la plantilla,
- un capítulo que el modelo no entregó sale como *Capítulo pendiente de redacción*,
- las tablas se completan o recortan al número de columnas y las numéricas se alinean a la derecha,
- los árboles salen de datos (`\arbolproblemas`, `\arbolobjetivos`) y, si el modelo no dice
  dónde van, se ponen al final de su capítulo.

La única marca que se permite en el texto es `**negrita**`.

## Dónde queda

Tabla `formulaciones`, una fila por corrida: estado (`pendiente`, `redactando`, `validando`,
`compilando`, `esperando_revision`, `aprobada`, `rechazada`, `fallida`), el documento
estructurado, el último dictamen del validador, versiones (`rondas`), la ruta del PDF (con la edición de la que es, ver
[cambiar en su sitio](agentes-de-fase.md#cambiar-en-su-sitio-y-deshacer)), el consumo
de tokens y la revisión humana. La fuente `.tex` no se guarda: se vuelve a armar desde el
documento al descargarla.

## Límites conocidos

- La portada deja *Por definir* el responsable, el cargo, el correo, el teléfono y el gestor: la
  ficha aún no los registra.
- Los grupos en paralelo solo comparten el planteamiento. Una cifra que aparece en dos grupos
  (población, costo) la cuida el validador, no la redacción.
- Cada grupo es una llamada larga (hasta 32.000 tokens de salida). En Vercel, el route handler de
  Inngest tiene `maxDuration = 300`: un grupo que tarde más fallará y se reintentará. Un grupo que
  llegue al máximo de salida falla sin reintentos (`RespuestaCortadaError`): con la misma entrada
  volvería a cortarse, y la salida es repartir sus capítulos en más grupos.
- No genera la carta. La plantilla MGA la llena el código con el modelo en
  [Formatos](formatos.md). El presupuesto, el cronograma y el certificado de precios se descargan
  en Estructuración.
- Una cifra que el formulador escribe en la prosa sin marcador no se pone al día con los datos: la
  cuida el validador. La matriz de riesgos la escribe el formulador solo si el modelo todavía no
  tiene riesgos: con riesgos en el modelo, la tabla sale de él.
