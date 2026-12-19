# Marco lógico estructurado, coherencia y respaldo de cada dato

> Absorbido por [Modelo central MGA](2026-12-modelo-central-mga.md), que define el modelo, las fases
> y el control de radicación. De este plan siguen vigentes el respaldo de un dato, la sincronización
> cuando una persona edita y la captura de evidencia.

Hugo redacta un documento técnico completo, pero la lógica de la MGA vive en la prosa. El árbol
de problemas sale estructurado (`arbolSchema` en `features/formulacion/schemas.ts`), pero solo
sirve para dibujar el documento. No tiene identidad propia y no se relaciona con productos,
indicadores, actividades ni con el presupuesto. Por eso la coherencia la revisa un modelo
(`features/formulacion/server/agente-validador.ts`), y el documento técnico lo reconoce como
límite: "una cifra que aparece en dos grupos (población, costo) la cuida el validador, no la
redacción" (ver [Formulación](../producto/formulacion.md#límites-conocidos)).

Este plan convierte el marco lógico y los datos clave del proyecto en datos con identidad y
respaldo. La coherencia se vuelve una comprobación del código y el documento se genera a partir
de esos datos. Toma como modelo lo que ya funciona en el presupuesto: datos estructurados como
fuente de verdad, origen por cifra, el código hace las cuentas y lo del equipo no se pisa (ver
[Presupuesto y cronograma](2026-12-presupuesto-y-cronograma-en-estructuracion.md#diseño)).

## Qué hay hoy y qué se reutiliza

| Pieza | Dónde | Uso en este plan |
|---|---|---|
| Perfil MGA de la idea: problema, causas, efectos, población, objetivos, productos | `PerfilIdea` en `db/schema/ideaciones.ts` | Semilla del marco lógico al pasar a Estructuración |
| Árboles de problemas y objetivos | `arbolSchema` | Se leen del marco, ya no se piden al formulador |
| Presupuesto y cronograma con origen por cifra | `db/schema/presupuestos.ts` | Las actividades del marco se enlazan con sus componentes |
| Cita verificada contra lo leído | `cotejarSoportes` en `features/agentes/domain/soportes.ts` | Mecanismo único para dar respaldo a un dato |
| Fragmentos del expediente con página | `db/schema/fragmentos-documento.ts` | Buscar candidatos de respaldo sin llamar al modelo |
| Huella de insumos | `features/formulacion/domain/huella-insumos.ts` | Incluye la versión del marco |
| Edición en su sitio con deshacer | `features/agentes/domain/edicion.ts` | Rechaza tocar un dato del marco desde la prosa |

## Alcance

Entra:

1. El marco lógico como datos: problema central, causas y efectos (directos e indirectos),
   objetivo general, objetivos específicos, productos, indicadores con meta y actividades.
2. Los **datos clave** del proyecto: población beneficiaria, municipios, metas de producto,
   valor total y duración. Los dos últimos no se guardan: salen del presupuesto y del cronograma.
3. El catálogo oficial de productos e indicadores de la MGA.
4. Comprobaciones de coherencia en código.
5. Respaldo de cada dato clave: con fuente, confirmado o sin respaldo.
6. Sincronización entre los datos y el documento cuando una persona edita.
7. Captura de evidencia sin formularios.

No entra: evaluadores con varios roles, más estados de confianza, otras modalidades ni generar
la MGA en el formato del DNP. Se retoman con este modelo en marcha.

## Modelo de datos

Una fila por proyecto en una tabla nueva, `marcos_logicos`, con el marco en `jsonb`. Sigue el
patrón de `presupuestos`: `version` que sube con cada guardado y que se compara para no pisar un
guardado posterior.

- **Elementos con id estable.** Cada causa, efecto, objetivo, producto, indicador y actividad
  tiene un id que pone el código, no el modelo. Las relaciones van por id: una causa indirecta
  apunta a su causa directa, un objetivo específico a las causas que atiende, un producto a su
  objetivo, un indicador a su producto y una actividad a su producto y a los componentes del
  presupuesto que la costean.
- **Productos e indicadores con código del catálogo.** Un producto lleva el código del catálogo
  del DNP o queda marcado como sin código. Con el código, el catálogo dice qué indicadores le
  corresponden y en qué unidad se miden.
- **Datos clave con respaldo.** Cada dato guarda el valor, su respaldo y quién lo dejó así y
  cuándo.

### Respaldo de un dato

Tres estados, no seis. "Contradictorio" no es un estado que alguien asigne: es una observación
que calcula el código.

| Respaldo | Qué es | Equivale en el presupuesto a |
|---|---|---|
| Con fuente | Cita verificada a un documento del expediente (documento, versión, página y fragmento), o a una página consultada para un precio | `expediente`, `calculado` |
| Confirmado | Una persona del equipo lo fijó, con o sin documento | `equipo` |
| Sin respaldo | Lo propuso Hugo sin cita, o falta | `estimado` |

Un dato con fuente que el equipo confirma pasa a confirmado y conserva su cita.

### Catálogo del DNP

Datos de referencia en Postgres, cargados por semilla como los precios de referencia, dentro de
`features/catalogos/`. Hay que confirmar la fuente: la publicación vigente del catálogo de
productos de la MGA, o la copia con la que trabaja Aliados Oxi.

## Comprobaciones de coherencia

Funciones puras en el dominio de la nueva feature, con tests y sin llamada al modelo. Devuelven
observaciones con la misma forma que `ObservacionFormulacion`, para que el panel y la
revalidación no cambien.

| Comprobación | Severidad |
|---|---|
| Causa directa que ningún objetivo específico atiende | alta |
| Objetivo específico sin producto | alta |
| Producto sin indicador, o indicador que el catálogo no asocia a ese producto | media |
| Actividad sin producto, o componente del presupuesto que ninguna actividad usa | media |
| Meta de un indicador que no cuadra con las cantidades del presupuesto en la misma unidad | media |
| Dato clave que el documento o un formato del expediente dice distinto | alta |
| Dato clave sin respaldo en el momento de preparar la radicación | alta |

Las exigencias suben con la fase del proyecto: en Ideación nada bloquea, en Estructuración se
listan los vacíos y en Formulación las observaciones altas impiden aprobar, igual que hoy.

## Sincronización cuando una persona edita

Una persona puede cambiar el proyecto por cuatro vías: la tabla del presupuesto, la ficha, un
capítulo del documento por medio de Hugo (`editarCapitulo`) y la fuente `.tex` descargada que
se edita fuera de la app. La regla es que **los datos mandan y el documento se deriva de ellos**,
nunca al revés. Cada vía queda así:

1. **Las cifras del documento son referencias, no texto.** El formulador escribe la prosa con
   marcadores de dato (población, meta de un indicador, valor total, duración) en vez de
   números. El código los reemplaza al armar el LaTeX, igual que hoy pone las tablas del
   presupuesto y el total en letras (`features/formulacion/presupuesto.ts`). Cambiar un dato
   vuelve a armar el PDF sin llamar al modelo.
2. **Lo estructurado no se edita en la prosa.** Los árboles, la cadena de valor y las tablas de
   presupuesto y cronograma ya se arman desde los datos y `editarCapitulo` no los toca. Ahora
   tampoco los marcadores: una operación que cambia o borra uno se rechaza, y Hugo recibe el
   error con la indicación de usar la herramienta que fija el dato. Así el cambio queda en un
   solo lugar y llega a todos los capítulos.
3. **Cifras sueltas.** Si alguien escribe a mano una cifra que debería ser un dato clave (por
   ejemplo "450 estudiantes" como texto), una comprobación del código busca en la prosa números
   seguidos de la unidad de un dato clave y avisa cuando no coinciden con el valor del marco.
   Es permisiva: solo marca, no corrige.
4. **Lo del equipo no se pisa.** Volver a armar el marco o redactar el documento conserva lo
   confirmado, como `conservar-ediciones` en el presupuesto. Hugo puede proponer otro valor para
   un dato confirmado, pero queda como propuesta en el hilo y el equipo decide.
5. **Concurrencia.** El marco tiene `version` y no se guarda sobre un guardado posterior. Una
   corrida de formulación incluye la versión del marco en su huella de insumos: si el marco
   cambia mientras se redacta, la corrida falla y dice qué cambió, como ya pasa con la ficha y
   el expediente.
6. **Propagación con alcance conocido.** Al cambiar un dato, el código sabe dónde se usa: los
   capítulos con su marcador (se vuelven a armar solos), los formatos que lo llevan (se generan
   al descargar, como el Excel del presupuesto) y los capítulos cuya prosa lo menciona sin
   marcador (se señalan como "revisar redacción", no se reescriben). El panel muestra esa lista
   antes de confirmar el cambio.
7. **El `.tex` descargado es una salida.** No se vuelve a importar. Al descargarlo se anota de
   qué edición es, y si la formulación cambia después, el panel avisa que esa copia quedó
   atrasada. Las correcciones que deban sobrevivir se hacen en la app.
8. **Aprobación con foto de los datos.** Aprobar la formulación guarda la versión del marco con
   la que se armó. Si después cambia un dato, el documento aprobado se marca como desactualizado
   con la lista de datos que cambiaron.
9. **Lo generado no es evidencia.** Los documentos que Hugo genera no entran al expediente como
   soporte, la misma regla que ya rige para el Excel del presupuesto. Un dato no puede quedar con
   fuente citando un documento que salió del propio marco.

## Captura de evidencia sin fricción

El paso 6 está implementado. Ver [Evidencia automática](../producto/modelo-mga.md#evidencia-automática) para el alcance y los límites de la búsqueda.

El equipo no llena formularios de evidencia. El respaldo sale de lo que ya hace: subir documentos
al expediente, hablar con Hugo y corregir cifras.

1. **Hugo cita al extraer.** Cuando Hugo saca un dato clave del expediente (al pasar a
   Estructuración, al armar el marco o en el hilo), tiene que citar el fragmento.
   `cotejarSoportes` lo verifica contra lo que leyó en ese turno, con la página. Si pasa, el dato
   queda con fuente sin que nadie haga nada. Si no, queda sin respaldo.
2. **Confirmar con un clic y la fuente sugerida.** En el panel, junto a un dato sin respaldo, la
   app busca en `fragmentos_documento` el valor y las palabras del dato (por ejemplo "387" y
   "matrícula") y muestra hasta tres fragmentos candidatos con su documento y página. Un clic en
   uno deja el dato con fuente. Otro clic lo confirma sin documento. Ninguno de los dos llama al
   modelo.
3. **Decirlo en el hilo.** "La matrícula es 387, está en la certificación de la secretaría": Hugo
   lee el documento, cita el fragmento y fija el dato con la misma verificación. Si no lo
   encuentra, lo deja confirmado por quien lo dijo, sin fuente.
4. **El documento nuevo trabaja solo.** Cuando un documento termina de extraerse (subida o
   sincronización con Drive), una función de Inngest busca en sus fragmentos los datos clave sin
   respaldo y los confirmados. Si encuentra un candidato, una llamada corta extrae solo el valor
   y la cita, y el código la verifica. El resultado es una sugerencia en el panel ("Esta
   certificación respalda la población: 387") o una contradicción con un dato confirmado. Nunca
   cambia un dato por su cuenta.
5. **El respaldo sobrevive a las versiones.** La cita guarda el documento, la versión, la página
   y el fragmento. Cuando el documento tiene una versión nueva, el código busca el fragmento en
   el texto nuevo. Si sigue, la cita pasa a la versión nueva. Si no, el dato queda "respaldo por
   revisar" en vez de perder su fuente sin avisar.
6. **Una sola lista de pendientes.** Los datos sin respaldo, los respaldos por revisar y las
   contradicciones se suman a los vacíos que ya muestra el panel, ordenados por lo que bloquea
   en la fase actual. Es la lista de lo que hay que conseguir, no otro formulario.

## Pasos

1. Esquema `marcos_logicos`, tipos, nueva feature declarada en `DEPENDENCIAS` de
   `test/arquitectura.test.ts`, y armado inicial desde el perfil de la idea aprobada y los
   árboles de la última formulación. Sin cambios en los agentes.
2. Comprobaciones estructurales (causas, objetivos, productos, actividades y presupuesto) dentro
   de la validación de Formulación, junto a `revisarFuentes`.
3. Catálogo del DNP en la base y comprobaciones de producto e indicador.
4. Datos clave con respaldo, confirmar con un clic con fuentes sugeridas, y la herramienta del
   hilo para fijar un dato con cita.
5. Marcadores de dato en el documento, rechazo en `editarCapitulo`, cifras sueltas y foto de los
   datos al aprobar.
6. Función de Inngest de sugerencias al entrar un documento, cita que migra entre versiones y
   lista de lo que se afecta al cambiar un dato.

Cada paso deja algo usable. Con el 1 y el 2 ya se ve el valor sin tocar el formulador.

## Preguntas abiertas

- ¿De dónde sale el catálogo del DNP y cada cuánto cambia?
- ¿Cuál es la lista cerrada de datos clave? Población y metas seguro. ¿Área intervenida, número
  de sedes?
- ¿El marco se arma en Estructuración o ya en Ideación, como borrador de la ficha?
- ¿El equipo edita de verdad el `.tex` a mano? Si es frecuente, conviene saber qué corrige ahí
  para traerlo a la app.
