# Alcance: qué cubre el proyecto

La carpeta **Alcance** guarda la lista de sedes o activos que cubre el proyecto, con su municipio, lo que
recibe cada uno, su concepto y su soporte. El alcance dice qué cubre el proyecto y los documentos prueban
cada dato. Si un documento anterior trae otras cifras, Hugo usa las del alcance y avisa la diferencia.

## Cómo cambia

1. Alguien le cuenta el cambio a Hugo, en cualquier chat del proyecto, o a Claude desde el conector.
2. Hugo o Claude dejan una **propuesta**. Hay dos formas:
   - Desde un Excel del expediente: el modelo solo dice qué columna es cada dato. El código lee las
     filas, compara por código (DANE en educación) y calcula quién entra, sale o cambia.
   - Un cambio puntual: sacar un municipio, una sede o un componente, o corregir una cantidad.
3. Una persona revisa la diferencia en la carpeta y la confirma o la descarta. Puede hacerlo cualquiera
   del equipo, y su nombre queda en el registro. Hasta entonces nada cambia.

Si nadie ha definido el alcance, Hugo lo sabe y no habla de uno vigente. Antes de dejar la tarjeta para idear con
otras sedes o cantidades, propone el cambio aquí, si el expediente trae el listado. Corregir una cifra de una ficha
o una carta no es definir el alcance: entrega el documento y ofrece proponerlo. Una propuesta sin confirmar no
se edita: se confirma y se pide otro cambio, o se descarta.

Al confirmar también se corrigen los municipios de la ficha, si la propuesta los trae.

## Los tres modos de un Excel

| Modo | Qué hace |
|---|---|
| `completo` | El libro es la lista entera: lo que no está en él, sale |
| `agregar` | Suma sedes o activos y no saca ninguno |
| `actualizar` | Cambia datos de lo que ya está, por ejemplo el concepto tras una visita. Avisa lo que no cruzó |

## Reglas

- El código no adivina. Una cantidad que no es un número, un componente repetido en la misma sede o un
  código compartido por dos sedes devuelven un error y no dejan propuesta.
- Una propuesta solo se confirma si hace exactamente lo que muestra. Dos listados con sedes distintas se
  confirman en cualquier orden. Si otro cambio tocó las mismas sedes, o si la propuesta corrige municipios
  y el alcance ya cambió, hay que pedirla de nuevo.
- La misma propuesta no se repite mientras siga por confirmar.
- Las decisiones no se borran. La carpeta muestra qué cambió, por qué, de dónde salió y quién decidió.
- Con el proyecto listo ya no se cambia. Los municipios de la ficha tampoco, si ya hay una evaluación.

## Lo que se hizo con el alcance anterior

Cuando un cambio confirmado mueve sedes, municipios o cantidades, la carpeta muestra qué piezas son
anteriores (`PIEZAS_DEL_ALCANCE`: idea, presupuesto, evaluación de requisitos, MGA, formatos y documento técnico) y el escritorio las
marca con *Cambió el alcance*. Los certificados llevan su propio aviso en su carpeta.

La página de cada pieza abre con un aviso que dice qué cambió desde que se hizo (`AvisoAlcance`, en
`src/features/escritorio/components/`). Trae el botón para rehacerla si la etapa lo permite. Si sale de otra que
también está atrás, o hay una idea nueva sin aprobar, en vez del botón manda primero a esa.

Nada se rehace solo. El equipo rehace la pieza o, si sus cifras siguen sirviendo, la cierra con *Ya lo
revisé*, que vale hasta el siguiente cambio. Un concepto o un soporte nuevos no marcan nada.
Una idea rechazada no quita la marca.

`queFalta` pone primero los cambios sin confirmar y nombra en una sola entrada las piezas anteriores, en el orden en
que se ponen al día. Si la idea que espera aprobación es de antes del cambio, dice rehacerla antes de aprobarla. Es
un aviso de Hugo: los controles de radicación no cambian y no impiden declarar listo el proyecto.

## Al rehacer la idea

- El ideador y el validador reciben el alcance confirmado, que manda sobre los documentos y la idea anterior.
  Se fija al empezar la corrida.
- La idea lo cita como un archivo más, *Alcance confirmado por el equipo*. Así el cotejo de cifras lo reconoce.
- Un componente que está en la idea y no en el alcance se conserva como dato por confirmar. Si el equipo lo
  sacó con una decisión, no vuelve.
- El modelo MGA y el documento copian el nombre, la localización, el problema, las causas, los efectos, los objetivos
  y la población. Esos textos cuentan lo que el proyecto cubre hoy, sin la historia del cambio. Un dato contado sobre
  las sedes de antes que no se puede recalcular va en los vacíos.
- El código busca en ellos una cobertura mayor que la de hoy, un municipio que salió o frases como «alcance anterior»
  (`fallasDeAlcance`). Reescribe solo esos campos con una llamada corta. Si algo queda, es una observación media.
- También deja una observación media si la idea no escribe los totales confirmados (`observacionesDeAlcance`). Los
  totales con cantidades sin definir o por confirmar no se exigen.

## Al volver a armar el presupuesto

- Hugo dice a qué componente del alcance corresponde cada ítem. El código pone la cantidad y el reparto por
  municipio (`src/features/presupuesto/domain/alcance-presupuesto.ts`). La cifra queda con origen *Del alcance
  confirmado* y no cuenta como estimada, salvo que alguna sede esté por confirmar.
- Si Hugo escribe un nombre que no está en el alcance, el código busca el componente en el concepto del ítem y lo
  toma solo si coincide con uno (`bienDePropuesta`).
- Si a una sede le falta la cantidad, el total no se usa. Tampoco si varios ítems se reparten un componente y no
  suman su total. En los dos casos queda un aviso.
- Una cantidad que escribió el equipo **antes** de que cambiara ese componente cede ante la del alcance. La suya
  queda al lado con *Recuperar*. Si la escribió **después**, se respeta y una alerta dice que no coincide.
- Los precios y lo que no está en el alcance se conservan como siempre.
- Las ediciones de antes de este cambio solo guardan el día. Si son del mismo día que el alcance, se respetan.

## Al volver a armar el modelo MGA

- Las metas que cuentan sedes o unidades salen del alcance (`src/features/mga/domain/alcance-modelo.ts`). El código
  reconoce los indicadores que empiezan por *Sedes* y cuenta las que reciben lo que costea su producto. En los
  demás, Hugo dice qué cuentan al fijar la meta en el chat.
- La que fijó una persona o trae cita no cambia: la coherencia avisa si dice otra cifra.
- El modelo sale de la idea y del presupuesto, así que se arma después de ellos. Sigue marcado con *Cambió el
  alcance* mientras su idea sea anterior.

## Al evaluar los requisitos

- El evaluador recibe el alcance de último, junto a su tarea, con lo que salió (`seccionAlcance`). No pide soportes de
  esos municipios, sedes o componentes, y un listado que además los incluye sigue sirviendo como prueba.
- Si la carta, el documento técnico, la MGA o el presupuesto traen otras cifras, queda un riesgo que pide
  actualizarlos. Lo demás de ese documento se evalúa igual.
- Un componente del expediente que no está en el alcance ni salió se evalúa como siempre, con un riesgo que pide
  confirmarlo.
- El alcance entra en la huella: si cambia, *Volver a evaluar* no responde que no hay cambios.
- Una corrida que deja sin evaluar la mitad o más de los requisitos falla y se repite. El reintento usa otro
  muestreo, porque con el mismo DeepSeek puede repetir el fallo.

## Al redactar el documento técnico

- El formulador y el validador reciben el alcance de último, y manda sobre el expediente, la idea, el presupuesto,
  el modelo MGA y la versión anterior. Un resumen se repite junto a la tarea de cada grupo de capítulos. Las tablas
  lo citan como *Alcance confirmado por el equipo*.
- El código busca en la ficha, la idea y el modelo las coberturas viejas, como «306 sedes» o «12 municipios»
  (`cifrasAnteriores`). Solo cuentan las mayores que la de hoy: si el alcance creció, no las reconoce. Se le nombran
  a Hugo para que no las escriba.
- El documento no cuenta que el alcance cambió. Lo que falte conciliar va en los datos por confirmar.
- Si el alcance cambia mientras se redacta, la corrida se detiene, como con los demás insumos.
- El código deja una observación media si faltan los totales confirmados, si los objetivos nombran un municipio
  que salió, si una tabla todavía le da una fila o si un capítulo trae una cobertura vieja
  (`revisarAlcanceDocumento`). Hugo corrige esos capítulos en la segunda ronda.
- El problema, las causas, los objetivos, la alineación y la población los copia el código del modelo MGA. Si son de
  un alcance anterior, queda una observación **alta**: redactar otra vez no la resuelve y no se puede aprobar hasta
  corregir el modelo. Al volver a armarlo, toma los árboles del documento ya corregido.
- Al volver a armar el modelo, la población que Hugo citó de un documento cede si una idea posterior la contó con el
  alcance. La que confirmó una persona se respeta.

## Al llenar los formatos

Hugo recibe el alcance con la idea aprobada. Si lo que escribió nombra un municipio que salió, queda como primer
pendiente del formato. Las cantidades no las revisa el código.

## Al cotizar en el simulador

- Hugo toma del alcance los municipios y las cantidades de la dotación escolar, y pregunta solo lo que falte. El
  código comprueba que las de cada ítem sean las de un componente confirmado (`cotejarPedido`). Si no coinciden,
  están vacías o por confirmar, no cotiza.
- Si las cantidades las da el equipo, se respetan. Hugo avisa si un municipio no tiene sedes en el alcance.
- Hugo dice qué ítem del catálogo usó. Si ninguno cumple lo pedido, muestra los más cercanos y no da un total hasta
  que el equipo escoja.

## Lo que hay que saber al usarlo

- **Debe tener todos los componentes.** El anexo de certificados lleva solo las sedes del alcance. Si se
  cargan los computadores y falta la conectividad o los muebles, esas sedes no salen. Hugo lo deja como
  primer pendiente. Se corrige con otro listado en modo `agregar`.
- **No cambia el nombre del proyecto.** Si el nombre menciona un municipio que salió, el equipo decide si se
  corrige.

## Qué lo usa hoy

Hugo lo lee en todos los chats del proyecto, y Claude con `leerAlcance`. Los
[certificados](certificados.md) toman de aquí sus sedes y cantidades, y también la idea, el
[presupuesto](presupuesto.md), el [modelo MGA](modelo-mga.md), el [documento técnico](formulacion.md) y los
[formatos](formatos.md) al rehacerlos. La evaluación de requisitos y `queFalta` también lo leen. Lo que falta está en el
[plan del alcance vigente](../planes/2026-12-alcance-vigente.md).

El código está en `src/features/alcance/`.
