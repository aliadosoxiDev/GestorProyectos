# Proyectos: ficha, cobertura y plazos de revisión

## Etapas del tablero

El tablero sigue el ciclo de vida acordado con Aliados Oxi (reunión del 5 de diciembre de 2026).
Cada etapa puede agrupar varios estados (`features/proyectos/domain/estados.ts`). Cómo se muestran
está en [La página principal](#la-página-principal).

| Columna | Estados | Quién los mueve |
|---|---|---|
| Ideación | `ideacion` | Hacia Estructuración con la idea aprobada, por el asistente. De vuelta, a mano |
| Estructuración | `expediente`, `en_evaluacion`, `en_revision` | El expediente a mano. Evaluación y revisión humana, el flujo de evaluación |
| Formulación | `en_formulacion` | Llega al aprobar la revisión humana. Pasa a Listo para radicar solo con los [controles de radicación](formulacion.md#declarar-listo-para-radicar) en orden, desde la etapa |
| Listo para radicar, Radicado, Aprobado, Rechazado | uno cada una | A mano. Listo puede volver a Formulación |

**Todo proyecto se crea en Ideación** y recorre todas las etapas, aunque llegue con el expediente
avanzado ([Hugo conversacional](../planes/2026-12-hugo-conversacional.md), fase C0). Si trae
documentos, el último paso del asistente le pide la idea a Hugo, que la arma con ese material y,
si el validador la da por buena, propone en el hilo aprobarla y pasar a Estructuración. Así un
proyecto avanzado cruza la etapa en minutos sin saltarse la idea ni la evaluación. El servidor
rechaza crear un proyecto en otra etapa (`crearProyecto`). También se marca el **origen**: propio
de Aliados Oxi o externo, con quién lo formuló. Hugo lo recibe.

Para crearlo basta con nombre tentativo, origen y la necesidad o el problema que atiende. La
clasificación normativa (modalidad, opción, fase de presentación, línea, tipo de intervención y
tipología) y la entidad beneficiaria quedan en null hasta Estructuración, que las exige: el
expediente se evalúa contra el catálogo de la modalidad, la opción y la fase
(`features/catalogos/clasificacion.ts`).

Para pasar de Ideación a Estructuración hace falta la idea aprobada. Desde el tablero, el aviso
del proyecto o el hilo de Hugo se abre el asistente con los datos ya cargados
(`/proyectos/[id]/estructurar`) y la clasificación de la idea precargada. Sin idea aprobada esa
página vuelve a la ficha de la idea, y el servidor no guarda el cambio (`actualizarProyecto` en `data/`). Tampoco
lo hace desde el tablero ni evalúa un proyecto sin clasificación (`pasaPorAsistente` en
`estados.ts` y `solicitarEvaluacion`).

La **fase de presentación** (prefactibilidad o factibilidad) es otra cosa: el alcance con que se
presenta ante la entidad nacional. Por eso no se llama solo "fase" en la app.

Pendiente, sin estado propio hasta que exista el agente validador: la validación final antes de
radicar y la espera de soportes que se piden a la entidad beneficiaria.

## La página principal

Responde primero qué le toca al equipo y después dónde va cada proyecto. Se ve como tablero o como
carpetas, con los mismos filtros y la misma búsqueda (`features/proyectos/components/vista-proyectos.tsx`).

- **Te esperan** reúne lo que necesita a una persona: responder a Hugo, o revisar la idea, la
  evaluación o el documento. Cada proyecto trae el botón que lleva a donde se resuelve
  (`pendienteDelEquipo` en `domain/accesos-carpeta.ts`). El ámbar se reserva para eso y el rojo para
  el plazo vencido.
- Lo que espera al equipo y lo que Hugo hace son dos datos aparte (`esperaHugo` y `actividadHugo`): un
  proyecto puede salir en los dos filtros, porque Hugo arma el presupuesto mientras el documento espera
  revisión.
- Un filtro sin proyectos no aparece. Las cuentas siguen a la búsqueda, y **Cifras** (radicados y
  tasa de aprobación) siempre es de toda la cartera.
- Dentro de cada etapa va primero lo que espera al equipo, luego lo vencido y luego lo que Hugo
  trabaja (`domain/filtros.ts`).
- Las siete etapas se ven a la vez. Las cuatro de cierre comparten la última columna: Listo para
  radicar y Radicado muestran dos proyectos de entrada, Aprobado y Rechazado solo la cuenta. Con una
  búsqueda o un filtro se muestra todo lo que coincide.
- Las etapas vacías ceden su ancho a la que más proyectos tiene (`domain/reparto-tablero.ts`).
- La tarjeta lleva el nombre y hasta tres datos, los que más pesan en su etapa
  (`domain/datos-tarjeta.ts`). Lo demás se ve al abrir el proyecto.
- Soltar un proyecto donde no va explica qué lo hace avanzar (`motivoNoMover`).

La columna de cierre no puede ser pegajosa: dnd-kit mide las etapas al empezar a arrastrar, y con la
página desplazada un proyecto soltado en su propia etapa podía caer en otra. Las pruebas no lo
detectan, hace falta un navegador.

## Detalle: Hugo y el escritorio

El detalle (`/proyectos/[id]`) se reparte en dos (`features/proyectos/components/marco-escritorio.tsx`):
los hilos con Hugo a la izquierda y el **escritorio** a la derecha. El divisor se arrastra o se mueve
con las flechas, y cada navegador recuerda el ancho. En pantallas angostas se ve uno a la vez: abrir
una carpeta muestra el escritorio y llamar a Hugo muestra el hilo.

El escritorio organiza el proyecto en carpetas por tema (`features/proyectos/domain/escritorio.ts`),
cada una con su ruta. Son vistas de los datos: nada se guarda ni se mueve entre ellas.

| Carpeta | Ruta | Qué tiene |
|---|---|---|
| Idea | `idea` | Ficha, elegibilidad y formatos |
| Expediente | `expediente` | Soportes y carpeta de Drive |
| MGA | `mga` | Árboles de problemas y objetivos, identificación, preparación, evaluación, programación y afectaciones (OxI-R) |
| Presupuesto y cronograma | `presupuesto` | Presupuesto y cronograma |
| Certificados | `certificados` | Paquete de la entidad territorial |
| Requisitos y revisión | `evaluacion` | Requisitos y revisión del equipo |
| Documento técnico | `documento` | Documento y PDF |
| Radicación | `radicacion` | Controles y observaciones |

Cada carpeta dice en qué va, primero lo que hay que atender y luego lo que está en curso
(`features/escritorio/`). La de una etapa que no ha llegado se puede abrir y dice qué falta para
empezar. La de MGA deja de verse vacía en Ideación cuando el modelo ya está armado, porque los
[árboles](modelo-mga.md#árboles-de-problemas-y-de-objetivos) se pueden leer. Desde Estructuración, a
igual estado, dice primero lo de los módulos. La ficha de una idea aprobada también lleva a los árboles.

Encima de las carpetas, la entrada muestra **"Hugo está trabajando en"**: la idea, los formatos, los
certificados, el presupuesto, la evaluación y el documento técnico que estén en marcha, cada uno con
su botón *Detener* (`features/escritorio/domain/trabajos.ts`). Usa las mismas acciones de cada panel.
No salen los que se cayeron ni los que esperan al equipo. Tampoco la lectura de criterios, la
revisión cruzada de certificados ni las respuestas del chat.

La **etapa** decide qué contexto lee Hugo primero y qué sugiere, no qué se puede ver. La cabecera la muestra como línea
de avance, junto a la ruta de la carpeta abierta (`features/proyectos/domain/etapas.ts`):

| Etapa | Estados | Quién contesta |
|---|---|---|
| Ideación | `ideacion` | El ideador |
| Estructuración | `expediente`, `en_evaluacion`, `en_revision` | Hugo con todas sus herramientas |
| Formulación | `en_formulacion` y los posteriores | Hugo con todas sus herramientas |

Moverse entre carpetas no cambia de conversación, y cambiar de etapa tampoco: el chat principal sigue
siendo el mismo, con lo de antes arriba (ver [El hilo](agentes-de-fase.md#el-hilo)). Al aprobar la idea, su clasificación
llega precargada al pasar a Estructuración (ver [Ideación](ideacion.md)).

Cada mensaje a Hugo lleva la carpeta o el documento abierto, y así entiende "corrige esto"
(`features/proyectos/pantalla.ts`). El servidor solo acepta carpetas de la lista y archivos con la
forma de los de Hugo. Con Hugo en pantalla completa no se manda la carpeta, porque no se ve.

Una respuesta que cambió o lanzó algo trae un **acceso** a donde se ve
(`features/agentes/domain/accesos.ts`). Sale de lo que quedó guardado en el mensaje, no de lo que
escribió el modelo. Lo deshecho, lo que falló y lo que nadie ha confirmado no llevan acceso.

Los documentos que genera Hugo se abren sobre la carpeta al tocarlos, y al cerrarlos la carpeta
sigue como estaba. En pantalla completa se abren al lado del hilo. El escritorio nunca cambia sin
que la persona lo pida.

Las rutas anteriores (`/ideacion`, `/estructuracion` y `/formulacion`) redirigen a Idea, Evaluación y
Documento técnico (`next.config.ts`).

### Fuentes de una respuesta

Al pie de cada respuesta de Hugo salen los archivos del expediente que cita, y cada uno abre el
visor. Se reconocen por el nombre que escribe Hugo (`fuentesCitadas` en
`src/features/expediente/domain/citas-expediente.ts`). Si dos archivos se llaman igual en carpetas
distintas y la cita no dice la carpeta, no sale ninguno.

Los certificados, las solicitudes de cotización y los formatos que escribió Hugo no son fuentes
originales. El inventario los marca, la búsqueda los devuelve aparte de los originales y al leerlos
Hugo recibe un aviso. La marca se calcula en `src/db/expediente.ts` y se quita cuando una persona
sube otra versión, por ejemplo la firmada. Un documento de Hugo que alguien descarga y sube como
archivo nuevo no se reconoce.

## Quién es quién en la ficha

- **Entidad territorial beneficiaria** (`entidad`): la gobernación, alcaldía u otra entidad que
  recibe la obra o la dotación. No presenta el proyecto, pero expide certificaciones como la de
  sostenibilidad o la de afectación.
- **Contribuyente** (`contribuyente`, opcional): quien financia y presenta el proyecto con
  Aliados Oxi. Muchas veces no se conoce al estructurarlo, así que se agrega después.
- **ID MGA** (`idMga`) y **BPIN** (`bpin`): son dos códigos. El ID MGA lo da la MGA al crear el
  proyecto (p. ej. 1897046) y es el que llevan los certificados. El BPIN tiene 13 o 14 dígitos,
  empieza por el año y llega con el registro en el banco de proyectos. Las listas muestran el BPIN
  o, mientras no lo haya, el ID MGA.
- **Nombre**: mientras no hay ninguno de los dos códigos es tentativo, porque la MGA asigna el
  definitivo al registrar los objetivos. La app lo marca así en el tablero, en el detalle y en lo
  que reciben los modelos (`features/proyectos/domain/identidad.ts`).

- **Nombre corto** (`nombreCorto`): el que se ve en el tablero, las carpetas y los recientes, porque
  muchos nombres oficiales empiezan igual. Lo propone Hugo (función de Inngest
  `proponer-nombres-cortos`) al crear el proyecto, y cada hora para los que falten. Nunca pisa el que
  escribió el equipo. Si se vacía el campo, Hugo propone otro. Mientras no hay, se ve el oficial.

Nombre, nombre corto, ID MGA, BPIN, contribuyente y fecha de radicación se corrigen en cualquier estado desde
**Datos de registro**, en el menú de tres puntos del detalle del proyecto. El resto de la ficha solo se corrige desde el
asistente mientras se crea, antes de la primera evaluación.

## Cobertura

Casi todos los proyectos cubren un departamento y, opcionalmente, varios de sus municipios
(`municipios`, una lista). Por ejemplo, los 12 municipios no certificados de Risaralda. Con un solo municipio el
asistente ofrece su alcaldía como beneficiaria. Con varios, solo la gobernación (o *Otra entidad*).

Si cubre varios departamentos, los demás van en `otrosTerritorios`, cada uno con sus municipios y su
entidad beneficiaria: una gobernación, una alcaldía o una institución, como un colegio. El principal
sigue en `departamento`, `municipios` y `entidad`. Para leerlos todos se usa `territoriosDe`
(`src/features/catalogos/territorios.ts`), nunca los nombres de municipio sueltos: Palestina está en
Caldas y en Huila. La elegibilidad revisa cada municipio en su departamento, y con un solo
departamento las huellas de evaluación y formulación no cambian.

Certificados, formatos y presupuesto todavía trabajan solo con el departamento principal y lo avisan
en su página (`aviso-varios-departamentos.tsx`). Lo que falta está en
[el plan](../planes/2026-12-varios-departamentos.md).

## Llenar el formulario con el expediente

En *Nuevo proyecto* se puede subir el expediente antes de llenar nada. Hugo lee los documentos y
llena lo que encuentra: nombre, BPIN, descripción, ubicación, entidad, contribuyente y, si hay
señales claras, la clasificación normativa. Cada campo que llena muestra de qué documento salió y
deja de estar marcado al editarlo. Hugo no sobrescribe lo que escribió la persona: si encuentra
otro valor lo propone en la tarjeta. Una entidad nacional (ART, ministerios, DNP) no se toma como
beneficiaria. Los archivos pasan al expediente al crear el proyecto. Detalle
técnico en [la decisión](../decisiones/2026-12-lectura-expediente-en-route-handler.md).

Esa primera lectura abre hasta 30 documentos, elegidos por su nombre. En la conversación, Hugo ve la
lista completa de los archivos subidos y de la carpeta de Drive, y abre los que haga falta para
contestar: busca, lee, cuenta y suma filas (`features/proyectos/server/herramientas-borrador.ts`).
Descarga cada archivo al momento, porque antes de crear el proyecto no hay texto guardado. Por eso
busca dentro de un archivo a la vez y no en todo el expediente, como sí hace en los hilos. Un archivo
que tarda más de 45 segundos en leerse se da por no leído.

Si el proyecto no se crea, los archivos subidos se borran a los 7 días de la última subida
(`features/proyectos/domain/borradores.ts`). Lo hace cada día a las 3:00 a. m. la función
`limpiar-borradores` de Inngest. La ficha y la conversación siguen en el navegador: al retomarlas,
Hugo avisa que hay que subir los archivos de nuevo.

## Plazos de revisión

Al mover un proyecto de *Listo para radicar* a *Radicado* se guarda la fecha de radicación
(`radicadoEn`). Devolverlo a *Listo para radicar* la borra. Desde esa fecha la app encadena los
plazos máximos de cada etapa en días hábiles colombianos, sin fines de semana ni festivos
(`features/proyectos/domain/plazos.ts` y `lib/dias-habiles.ts`).

| Ruta | ART | ENC | DNP | Total |
|---|---|---|---|---|
| OxI-R prefactibilidad | 2 | 5 | | 7 |
| OxI-R factibilidad | 2 | 8 | 5 | 15 |
| OxI ordinaria prefactibilidad, Fiducia | 3 | 15 | | 18 |
| OxI ordinaria prefactibilidad, Convenio | sin plazo | 15 | | 15 |
| OxI ordinaria factibilidad, Fiducia | 3 | 15 | 10 | 28 |
| OxI ordinaria factibilidad, Convenio | 3 | 15 | 10 | 28 |

Las cifras salen de los manuales operativos de la biblioteca (sincronizados de la ART). Dos
salvedades: en Convenio prefactibilidad el manual no fija plazo a la ART, y en Convenio
factibilidad dice "tres (3) días" sin aclarar si son hábiles. La app los cuenta hábiles.

La app no sabe cuándo transfiere cada entidad, así que cada fecha es la máxima si las etapas
anteriores agotaron su plazo. La tarjeta del tablero muestra hasta cuándo va la revisión y la
marca vencida cuando pasa la fecha. El detalle muestra cada etapa con su fuente, y el chat de
cartera recibe la fecha de vencimiento de cada proyecto radicado.
