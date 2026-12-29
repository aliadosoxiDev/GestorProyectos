# Certificados de la entidad territorial: Hugo arma el paquete con el expediente

La carpeta **Certificados** del proyecto (`/proyectos/[id]/certificados`) reúne el paquete de
documentos que firman la gobernación o la alcaldía, sus secretarías, los alcaldes y las autoridades
étnicas para radicar ante la ART, con el anexo que todos comparten y las solicitudes de cotización
del estudio de mercado. No depende de la etapa: Hugo los redacta con lo que haya en el expediente,
la ficha y, si existen, la idea aprobada y el presupuesto. Cada uno queda en el expediente en Word,
y el anexo en Excel, como si alguien los hubiera subido.

## Qué documentos

Los define `CERTIFICADOS_OXI_R` en `features/certificados/domain/catalogo.ts`, con el requisito que
cubren (numerales 3, 9 y 12 de la lista de verificación de factibilidad OXI-R, Anexo 6) y la guía
de cómo se redacta cada uno. Cada tipo tiene un **alcance**: uno por proyecto, uno por la secretaría
del sector, uno por municipio o uno por grupo de ítems. La columna `certificados.ambito` dice cuál
(el municipio de un alcalde, el grupo de una cotización) y es vacía en los de proyecto.

Van siempre:

- **Afectación**, del representante legal: ámbito territorial del Decreto 1261 de 2026, decreto de
  calamidad, activos afectados, diagnóstico de daños contado sobre el anexo, activos sin soporte
  individual en la UNGRD, relación causal con el sismo y soportes.
- **Planeación**: riesgo no mitigable, uso del suelo y concordancia con los planes de desarrollo.
- **Precios**: los precios del proyecto son los de la región, con la tabla por componente. Usa el
  presupuesto armado si existe.
- **Único**, del representante legal: financiación exclusiva por Obras por Impuestos, no
  concurrencia de fuentes, destinación al uso público y sostenibilidad.

Hugo los propone si el expediente los sustenta (`propuesto: true`):

- **Secretaría del sector**, uno por secretaría: existencia y funcionamiento de los establecimientos
  o sedes, planta de personal para llenar, financiación solo con Obras por Impuestos, no duplicidad
  del servicio e información oficial del diagnóstico.
- **Alcalde**, uno por municipio, solo si la entidad territorial es el departamento: financiación,
  servicios públicos de las sedes del municipio con su tabla, y sostenibilidad. Es el modelo de la
  ART adaptado a OXI-R.
- **Plan de vida o etnodesarrollo**, uno por municipio con población étnica: lo firman planeación
  municipal y la autoridad étnica, con la tabla de la población étnica por establecimiento.
- **Solicitud de cotización**, una por grupo de ítems que se contrata con un mismo tipo de
  proveedor: la firma quien estructura el proyecto, no la entidad, y es el soporte del estudio de
  mercado (requisito 9). Para bienes lleva las fichas técnicas, las cantidades por municipio y por
  sede y el cuadro de cotización. Para servicios que presta una firma (gerencia, interventoría,
  formación) lleva la descripción del proyecto, la cobertura, el alcance del servicio, el personal
  requerido y el cuadro por rol. El equipo la llama también términos de referencia, aunque no son los
  de la contratación. Desde la reunión del 23 de diciembre de 2026 pide lo que el ministerio
  devuelve si falta: el mapa de las sedes (Hugo deja el lugar y una persona lo inserta), la cámara de
  comercio con no más de tres meses, el tope de Colombia Compra Eficiente si el ítem está en un
  acuerdo marco, la ficha técnica vigente sin marcas, y en cómputo la licencia a perpetuidad, el
  marcado láser, la carga de contenidos y la garantía. En conectividad el proveedor dice con qué
  tecnología llega. No va para el personal que contrata el estructurador ni para
  costos sin proveedor. En el encabezado lleva, en vez del membrete de la entidad, los logos de
  Aliados Oxi y la Sociedad de Mejoras de Pereira (`src/lib/documentos/aliados.png` y
  `src/lib/documentos/smp.png`) y los de otros socios o contribuyentes del expediente: las imágenes
  PNG o JPEG cuyo nombre empieza por «Logo», a lo sumo dos (`logosDelExpediente` en
  `src/lib/documentos/imagenes.ts`, que también usan los documentos de Hugo). Si el proyecto no
  tiene otros, van los dos institucionales.

Por ahora solo hay paquete para Reconstrucción. En la modalidad ordinaria la página remite a
*Formatos del expediente* en Ideación, que llena los modelos de la ART. Donde hay paquete aquí,
esa sección no llena ningún certificado: `certificadosEnSeccionPropia` (en
`features/formatos/domain/catalogo.ts`) le pregunta a `certificadosDelProyecto`.

## Desde el chat

En cualquier etapa, Hugo ve qué documentos lleva el paquete y en qué va, y
con `prepararCertificados` propone prepararlo con una tarjeta. Confirmarla hace lo mismo que
*Preparar propuesta* en la carpeta (`server/lanzar-certificados.ts`): el anexo y la lista de
documentos. La lista se confirma en la carpeta y ahí se redactan los Word.

- Si la modalidad tiene paquete, Hugo no hace certificados sueltos con `generarDocumento`. Si no lo
  tiene, entrega un borrador y dice que es una copia de trabajo.
- A la propuesta solo pasa lo que el equipo escribió en el chat (`dichoPorElEquipo`), porque esas
  indicaciones mandan sobre el expediente. Lo que Hugo concluye o recuerda no va ahí.
- Una propuesta vigente no se reemplaza salvo que el equipo lo pida (`domain/preparar.ts`).
- En Ideación lo propone solo si el equipo lo pide (`certificadosEnIdeacion` en
  `features/agentes/server/agente-certificados.ts`), con la modalidad de la idea en revisión si el
  proyecto no la tiene guardada, igual que la carpeta. Aprobar la idea o pasar de etapa deja la
  propuesta desactualizada, y Hugo lo avisa.

## Desde Claude

Al confirmar la propuesta, *Redactar en Claude* deja los documentos en espera en vez de mandarlos a Hugo. Una
persona los trabaja en su conversación de Claude y llegan a esta carpeta con los mismos controles, tablas y
Word. Mientras esperan, Hugo también los puede redactar con los botones de siempre. Un documento que se
agrega después o un cambio que se pide desde la carpeta lo redacta Hugo. Cómo funciona está en
[el conector de Claude](../arquitectura/conector-claude.md#los-certificados).

## Si el paquete salió sobre sedes de más

Un paquete ya redactado no se corrige solo, porque sus cifras salieron del anexo con que se preparó.

1. El equipo decide qué sedes cubre el proyecto. Hugo y Claude no lo deciden por él.
2. Si la idea está por aprobarse, se aprueba antes: hacerlo después deja la propuesta desactualizada.
3. En la carpeta se prepara otra propuesta con la indicación, por ejemplo «solo las sedes habitables». Desde
   Claude no se puede reemplazar una propuesta vigente.
4. Antes de confirmar se revisa en la carpeta qué filas entraron y cuántas son.
5. Se confirma y se redactan de nuevo los documentos, con Hugo o con *Redactar en Claude*.

## Flujo

1. *Redactar certificados* (`redactarCertificados` en `features/certificados/actions.ts`) deja en
   cola el plan, los documentos fijos y los que ya estaban en el paquete, y manda
   `certificados/solicitados` con `planificar`. El equipo puede escribir indicaciones para Hugo (el
   nombre oficial en la MGA, el ID, quién firma): se guardan con el plan y con cada documento, y
   mandan sobre la ficha.
2. **Plan** (`server/planificar-certificados.ts` y `server/agente-planificador.ts`). Hugo lee el
   expediente y define el **anexo del proyecto**: una sola relación de activos o sedes que usan
   todos los documentos. `verHojasExcel` le muestra las hojas y los encabezados reales y
   `definirAnexo` prueba de qué hoja y columnas se copian las filas y, si otro libro las completa,
   por qué columnas clave se unen. Se usa la última definición que funcionó, así que el anexo nunca
   sale con columnas inventadas. El código (`server/anexo-excel.ts` y `domain/anexo.ts`) lee el
   Excel original, no el texto extraído, que redondea los códigos DANE de 12 cifras. Si el equipo
   decidió que el proyecto cubre solo una parte de los activos del libro (las sedes habitables, por ejemplo),
   se escribe en las indicaciones y el anexo lleva solo esas filas (`filtro` en `FuenteAnexo`). De ahí salen
   las cifras de todos los documentos. La carpeta dice qué filas entraron, y un valor que no está en el libro
   es un error. Una propuesta que nadie ha decidido no filtra: queda como pendiente.
   Si el proyecto tiene un [alcance](alcance.md) confirmado, no hay filtro: el código deja solo sus activos,
   agrega una columna por componente con su cantidad y también recorta las tablas que salen de otro libro
   (`domain/alcance-anexo.ts`). Si al libro le falta una sede del alcance, no se arma el anexo. En `armarTabla`, el valor `(con dato)` cuenta las sedes que reciben un componente. Después Hugo
   propone los documentos que dependen del expediente con su ámbito y su motivo. El código descarta
   los que no aplican (alcaldes en un proyecto municipal), normaliza el municipio a como está en la
   ficha y los suma al paquete. Si el anexo trae instituciones indígenas o
   etnoeducativas (`sedesEtnicas`), el certificado étnico de ese municipio se propone aunque Hugo no lo
   haya visto. También se proponen las cotizaciones de gerencia e
   interventoría, salvo en mobiliario escolar (`domain/propuestas.ts`). Si la lista llega en blanco se le
   pide a Hugo otra vez, y si vuelve igual el plan falla. Planeación no se acepta como secretaría del sector, porque sus
   certificados van siempre. Si la **ficha maestra** llega sin algún dato común o con una fuente que no
   existe, se le pide a Hugo una vez más. Lo que siga faltando se avisa junto a la confirmación. En proyectos departamentales completa los alcaldes que faltan según el anexo. Los que el equipo quitó no vuelven. Si el plan falla, los fijos se
   redactan igual, sin anexo.
3. **Cruce con otros libros** (`server/agente-cruces.ts` y `domain/cruce-activos.ts`), en un paso
   propio y para cualquier sector. Hugo busca lo que otros libros dicen de cada fila del anexo: otra
   financiación, lo que entrega el proyecto y lo que ya existe. El código le da qué hojas cruzan
   (`hojasCruzables`). Una donación o la entrega de otro programa cuenta como otra financiación, no como lo
   que entrega el proyecto. Hugo dice con `cruzarConAnexo` qué columnas unir y el código une y cuenta por
   municipio, así que da lo mismo cada vez. La clave es el código propio de cada activo (DANE de la
   sede, habilitación, matrícula inmobiliaria). Si no hay, el municipio y el nombre: ahí solo cuenta
   el que es igual y no se repite, y queda por verificar. Si falta la financiación o lo que entrega
   el proyecto, se le pide una vez más. Para ubicar datos en un libro raro puede usar Python en la
   sandbox, si hay dónde ejecutarlo.
   El resultado queda en `fichaMaestra.cruces`, en la hoja Cruce del anexo y a la vista antes de
   confirmar. Los libros cruzados son fuentes del paquete. Si el paso falla, la propuesta sigue. El
   aviso distingue no haber encontrado otra financiación de no haberla podido buscar. Donde un
   documento afirma que no la hay (único, secretaría del sector y alcaldes), el código agrega en
   cuántos activos se registra otra fuente, con lo que la entidad debe confirmar entre corchetes, y
   la lista en la nota. Si Hugo termina de leer sin definir el anexo, se le pide aparte una vez,
   porque sin él no hay cruce.
4. La función `redactar-certificados` manda un `certificados/tipo-solicitado` por tipo. La
   función `redactar-certificados-tipo` lee **una vez** por tipo (los doce alcaldes comparten la
   lectura) y escribe cada documento en un paso propio, a la vez, con la lectura en caché. Así cada
   paso cabe en el tiempo de la función y escribir doce cuesta poco más que escribir uno. Si un
   documento agota sus reintentos queda `fallido` sin detener a los demás. *Detener*
   (`detenerCertificados`) cancela el plan y los documentos en cola o en curso, corta la llamada al
   modelo y deja los listos. Cada corrida se reconoce por el momento en que marcó la fila
   (`marcarCertificados`), así que una detenida no guarda sobre la siguiente.
5. Al leer (`server/agente-certificador.ts`), Hugo busca en el expediente, lee tablas completas,
   consulta la biblioteca y, con tope de tres, internet. Toda tabla que sale de filas de un Excel la
   arma con `armarTabla` sobre el anexo o sobre otro libro del expediente: filtra, agrupa, cuenta y
   suma en código (`domain/tablas.ts`) y devuelve un ID. En los filtros, `{ambito}` se cambia por el
   municipio o el grupo de cada documento, así que una sola tabla sirve para todos los alcaldes.
6. Al escribir, Hugo entrega el documento con salida estructurada (`certificadoRedactadoSchema` en
   `schemas.ts`) y cita las tablas por su ID. El código vuelve a armar cada tabla para el ámbito
   del documento, con sus filas exactas y el total, y lo que no se pudo armar va a lo que falta. Si
   entrega el documento sin cuerpo, el paso falla y se reintenta (`certificadoSinCuerpo`).
7. El código arma el Word (`server/docx-certificado.ts`): membrete y pie con el ID MGA, recuadro
   amarillo con la nota para la entidad, título si es una carta a un proveedor, ficha del proyecto,
   numerales y secciones con sus tablas y viñetas, una firma o dos lado a lado, las secciones que van
   después de la firma (las especificaciones de una cotización) y el renglón de quién proyectó, que
   no va en las cotizaciones. Lo que Hugo dejó entre corchetes sale resaltado en amarillo.
8. Al terminar se pide la extracción del texto de los documentos nuevos y del anexo, para que el
   chat y el evaluador los lean.

*Excel del proveedor* (`/api/proyectos/[id]/certificados/[certificadoId]/excel`) sale en cada
solicitud de cotización lista. No lo escribe Hugo ni queda en el expediente: `libroCotizacion`
(`domain/libro-cotizacion.ts`) lo arma al descargarlo con las tablas de la solicitud, así que las que
se redactaron antes también lo tienen. Si alguien reemplaza el Word, el Excel deja de ofrecerse,
porque ya no coincidiría con él. Lleva estas hojas:

- **Cotización**: el cuadro de la solicitud rehecho con las mismas columnas siempre. En amarillo van
  marca y modelo, tecnología, valor sin IVA y porcentaje de IVA. Los totales son fórmulas, y las filas
  de IVA o total que Hugo haya escrito se quitan.
- **Flete por municipio**: si el cuadro trae una fila de transporte. El proveedor pasa su total a mano.
- **Ficha técnica**: cada mínimo, con lo que ofrece el proveedor y si cumple.
- **Sedes**: una sola relación con una columna de cantidad por ítem. Sin detalle por sede, van los
  cuadros por municipio.
- **Datos de la oferta**: NIT, vigencia, forma de pago, tiempo de entrega y garantía.

Una cantidad que quedó entre corchetes sale igual en el Excel, y el equipo la completa antes de
enviarlo. Si Hugo cita una relación de sedes recortada a unos municipios y armó también la completa,
el código pone la completa (`tablaSinRecortar`).

*Descargar ZIP* (`/api/proyectos/[id]/certificados/paquete`) baja el paquete como se envía a la
entidad: un número por tipo en el orden del catálogo, contando solo los que tienen Word. Un tipo
con un documento va en la raíz y uno con varios en su carpeta con subnúmeros
(`6. Certificados de los alcaldes/6.01 Certificado del alcalde de Apía.docx`). Los de proyecto
dicen quién firma entre paréntesis, cada cotización lleva al lado el Excel del proveedor y el anexo va
en la raíz. El orden sale de `rutasDelPaquete` en
`domain/paquete.ts`. El zip se sube a la carpeta de generados del proyecto y se descarga con una URL
firmada, porque puede pasar del límite de una respuesta.

El equipo ajusta el paquete en la página: *Quitar* saca del paquete un documento que Hugo propuso
(su Word se queda en el expediente), *Devolver* lo regresa y *Agregar* suma uno para un municipio de
la ficha, una secretaría o un grupo, que Hugo redacta de inmediato.

*Pedir un cambio* vuelve a redactar un documento con lo que el equipo escriba ("firma el gobernador
encargado"), sin preparar otra propuesta. El cambio se suma a las indicaciones de ese documento y, si se
contradicen, vale la última. Con *Aplicarlo a todos los documentos del paquete* se suma también a las del
plan y se rehacen todos (`encolarPaquete`). Sin texto, solo lo rehace. Hugo redacta el documento
completo, no retoca el Word: lo que alguien haya editado a mano queda en la versión anterior. Los
cambios de un solo documento se pierden al confirmar otra propuesta. Los de todo el paquete quedan en
las indicaciones con que se prepara.

## Qué se confirma

La lista de documentos y el nombre oficial. El motivo solo se pide si se quita algo que Hugo propuso.
El ID MGA sale de los soportes y, si Hugo no lo entregó con una fuente válida, del ID MGA guardado
en la ficha del proyecto (`conIdDelProyecto`). El que se escriba aquí se guarda también allá. Si tampoco está ahí, puede ir vacío: los documentos lo llevan por llenar, el control lo muestra una vez como punto
por resolver y la carpeta deja escribirlo después, con lo que se rehacen todos (`completarMga`).

## Dónde queda

- `planes_certificados`, una fila por proyecto: estado del plan, indicaciones, la definición del
  anexo, el anexo en el expediente, lo que Hugo le dice al equipo, los avisos del anexo, modelo y
  consumo.
- `certificados`, una fila por tipo y ámbito: estado (`pendiente`, `redactando`, `listo`,
  `fallido`), si el equipo lo quitó, por qué va, indicaciones, el Word en el expediente, el
  contenido que redactó Hugo con las tablas que armó, lo que falta, los documentos que leyó, modelo
  y consumo de tokens (la lectura se reparte entre los documentos del tipo). Rehacer un documento
  deja el nuevo como versión siguiente del anterior. Si alguien lo quitó del expediente, crea uno
  nuevo.

## Ficha maestra y revisión antes del envío

Al preparar el paquete, Hugo propone un valor, una fuente y una ubicación para cada dato común
(nombre oficial, ID MGA, entidad, municipios, beneficiarios, activos afectados, presupuesto,
decretos y soportes). El plan guarda la ficha maestra y las versiones de los archivos. El código
comprueba que el nombre del archivo identifique una sola fuente o que la fuente interna exista.
La ubicación y la interpretación del contenido las propone Hugo y las confirma el equipo.
Los datos omitidos, duplicados o sin fuente identificable generan avisos. Todos los redactores
reciben la misma ficha. El inventario excluye los Word y el Excel vinculados al paquete,
incluso los de documentos descartados. Volver a planificar limpia la ficha y el anexo anteriores.

El nombre del proyecto se guarda sin las aclaraciones de Hugo («Nombre tentativo: no hay nombre oficial»),
que antes se copiaban en todos los documentos (`sinAclaracion` en `domain/ficha-maestra.ts`).

Cada Word se presenta como borrador. Los pendientes incluyen los campos entre corchetes,
el renglón de revisión de la entidad y la nota que se debe retirar antes de firmar, cuando aplican.
El plan guarda en `fichaMaestra.fuentes` las versiones que sostienen la ficha (los archivos
citados en sus datos) y el anexo (los libros de donde se copió). Si una de ellas cambia o se
quita, o cambia el Excel del anexo, el paquete queda desactualizado: *Pedir un cambio* y *Agregar* se
bloquean y los documentos en curso fallan sin reintentar (`PaqueteDesactualizadoError`) hasta
volver a redactar todo. Lo demás que se sube o cambia en el expediente no bloquea. La página
cuenta esos archivos y Hugo los lee al rehacer un documento, pero no entran en la ficha hasta volver a planificar
(`vigenciaFicha` en `domain/ficha-maestra.ts`). La ficha del proyecto, la idea aprobada y el presupuesto
también cuentan: si cambian, hay que preparar otra propuesta (`huellaInterna`).

Cuando terminan los tipos de documento, o al quitar o devolver uno, Inngest recibe
`certificados/revision-solicitada`. La función `revisar-certificados` compara únicamente el conjunto
completo de Word activos en su versión generada. El código contrasta el ID MGA y el nombre de
las fichas, y cruza el paquete con el anexo (`cruzarConAnexo` en `domain/cruce.ts`): en proyectos
departamentales, cada municipio del anexo tiene certificado de alcalde, cada documento de un municipio
tiene filas de ese municipio, y la cantidad de sedes o activos que dice la ficha de un documento es
la del anexo, la de su municipio o el total. En una lectura independiente, Hugo compara los contenidos estructurados enviados
al generador de Word, los requisitos, las fuentes declaradas y la ficha maestra. Las tablas de más
de diez filas se resumen con su tamaño, las primeras dos filas y la última. Por encima de 400 000
caracteres de entrada se avisa al equipo para que complete la revisión manualmente.
La revisión queda ligada a las versiones del paquete y se oculta si cambia un Word o una fuente
de la ficha o del anexo.
No comprueba la maquetación ni reemplaza la revisión de los soportes originales por el equipo.

## La tarjeta de estado

Lo primero de la carpeta dice en qué va el paquete y ofrece una sola acción principal. El momento lo
elige `momentoDelPaquete` (`domain/momento.ts`). Cuando varias cosas son ciertas a la vez, manda la
primera de esta lista y las demás se siguen leyendo en la misma tarjeta:

1. Hugo está preparando o redactando: ver el avance y *Detener*.
2. Hay un cambio de alcance por confirmar: *Revisar el alcance*.
3. El paquete está desactualizado: *Preparar nueva propuesta*. No se puede agregar, pedir cambios ni
   redactar lo que falta hasta hacerlo.
4. La preparación falló, se detuvo o se cayó, o no hay propuesta: prepararla.
5. La propuesta espera confirmación: *Revisar la propuesta*.
6. Hay documentos en espera de Claude: *Recargar*, o redactarlos con Hugo.
7. Faltan documentos: *Redactar los que faltan*, de todas las categorías.
8. Quedan puntos, controles, diferencias u observaciones: revisarlos.
9. No queda nada por revisar: *Descargar ZIP*.

El ZIP se ofrece siempre que haya Word que entren en él y Hugo no esté trabajando, y dice cuántos lleva. Un
Word reemplazado a mano no entra (`vaEnElZip`). Si junta Word anteriores con otro anexo, o va sin
anexo, la tarjeta lo avisa. El diseño se ajusta al ancho del panel y no al de la ventana, porque el
chat ocupa parte de la pantalla.

## La lista y el lector de puntos

`lista-certificados.tsx` reúne todos los documentos: se filtran por estado, se buscan sin tildes por
nombre o por el texto de sus puntos, y cada uno se abre en su fila. *Revisar los puntos* abre un
lector encima de la lista que muestra un documento a la vez en el mismo lugar. Sigue al documento por
su id, así que un refresco no lo mueve.

Los puntos se leen en este orden (`gruposDePuntos`): lo que impide firmar, lo sin clasificar, lo del
equipo y lo que completa quien firma. *Sin clasificar* son los de antes de que Hugo dijera quién los
resuelve. Cuentan como del equipo, pero van aparte porque alguno puede impedir la firma.

Cuando falta un documento aprobado o el de un alcalde, `controlEnvio` dice también su tipo y su ámbito en
`faltantes`. Si el equipo lo había quitado, el aviso ofrece *Devolver*.

## Confirmar la propuesta

Son tres pasos en orden: revisar las sedes del anexo, ajustar los documentos y verificar la
identificación en la MGA. Si ya había documentos, avisa que al confirmar se redactan de nuevo y que
sus puntos y los cambios pedidos empiezan de cero. Con la propuesta desactualizada no se puede
confirmar, pero el anexo sigue a la vista.

## Control antes del envío

El panel y la ruta de descarga comparten el control del paquete. Los planes anteriores a este
control requieren volver a redactar todo. Se puede bajar cada borrador por separado. El paquete
está listo para enviar con un anexo actual, los cuatro documentos fijos, los alcaldes que
correspondan y todos los Word activos en su versión generada con revisión completa. Si alguien
quitó un alcalde necesario, usa *Devolver*. Lo que falte se muestra como puntos por resolver
antes de enviar, pero el ZIP se descarga igual con los Word vigentes. La ruta solo devuelve
HTTP 409 si falta un archivo del paquete o cambió la entidad.

Los cruces con claves vacías o ambiguas dejan vacías las columnas complementarias.
Los problemas del cruce, las tablas que no se pudieron armar, los códigos DANE inválidos
o duplicados, las matrículas incompletas y las contradicciones de identidad o de cantidades
detectadas en código son puntos por resolver. Los hallazgos de la lectura de Hugo son avisos
para el equipo.

## Lo que falta en cada documento

Hugo clasifica cada pendiente por quién lo resuelve (`domain/pendientes.ts`): `firma` si el
expediente contradice algo que se va a firmar, `equipo` si lo decide quien estructura y `entidad` si
lo completa quien firma. La etiqueta del documento cuenta primero lo que impide firmar y no cuenta lo
que llena la entidad. El código corrige la clase de lo que siempre pone quien
firma, como su nombre y la fecha. Lo que es de todo el proyecto, como un presupuesto sin conciliar, se anota una
sola vez al preparar la propuesta (`fichaMaestra.pendientes`) y no se repite en cada documento. Los
documentos de antes guardaron solo el texto y se muestran como puntos por revisar.

## Autocorrección al redactar

Los controles de código corren también sobre cada documento antes de generar su Word. Si
falla alguno (identidad, códigos DANE de la tabla de sedes, cifra de sedes o activos de la
ficha, tablas sin armar), Hugo recibe los errores y los datos confirmados y entrega el
documento corregido una vez. También revisa la estructura (`domain/estructura.ts`): que estén
los `numerales` del tipo con texto, que diga que certifica y que las notas internas no queden en
lo que se firma. Si después de corregir sigue incompleto, no se guarda: el paso se reintenta y el
documento queda `fallido` con el motivo. Si el modelo se queda escribiendo espacios, la respuesta
se corta y se pide otra vez. Un código DANE de un municipio ajeno al proyecto es un error.

Las tablas que siempre van las arma el código con el anexo (`domain/tablas-fijas.ts`), sin que Hugo
las defina: ámbito territorial y diagnóstico por municipio en afectación, los instrumentos de ordenamiento
por llenar en planeación, y establecimientos y planta de personal en la secretaría del sector. Hugo recibe sus cifras para el texto. La lista de sedes no
habitables o de uso restringido se agrega así al final de la nota en planeación y alcaldes.
Si el anexo no trae las columnas, las arma Hugo. Cada tabla se ubica por el título de su numeral. Si Hugo
lo cambió, va por el orden de los numerales y recupera el título, y si tampoco así tiene lugar, el
documento está incompleto.

En precios la tabla por componente sale del presupuesto armado (`domain/precios.ts`). Si no hay, Hugo
pone los componentes y las referencias y el código deja los valores por llenar. Sin esa tabla el
documento está incompleto. El riesgo no mitigable y los servicios públicos llevan entre corchetes lo
que hay que confirmar, salvo que el riesgo cite el acuerdo de cada municipio que adoptó los estudios.
La nota para la entidad que llega casi vacía o muy larga se escribe otra vez en
una llamada corta, sin rehacer el documento.

En una cotización la carta se firma primero: el código pasa las secciones después de la firma y quita
las que el modelo entrega en los dos lados. Sus tablas de sedes llevan todos los municipios, porque
el ámbito es el grupo de ítems y no un municipio. En el anexo, el código DANE de la sede queda
siempre con el título `Código DANE sede`, aunque Hugo lo escriba de otra forma.

Después el código remata lo que se puede fijar sin preguntar.
Pone el nombre del proyecto y el ID MGA de la ficha maestra, la cifra de sedes del anexo en
la ficha y, en el certificado del alcalde, la tabla de sedes del anexo de su municipio. En un
documento municipal, toda tabla filtrada por municipio usa el del documento, aunque Hugo cite
la de otro. Las diferencias entre fuentes, como dos matrículas distintas, no se corrigen solas. Los campos de firma, las notas y las validaciones de la entidad permanecen en el Word.

La primera hoja conserva el inventario del libro principal. Si tiene Municipio, Resumen
agrupa las filas y suma la matrícula cuando existe. Los estados documentales y de habitabilidad
se cuentan por separado. Los valores son una foto del momento de generación. Si cambia una
fuente hay que regenerar el paquete.

Con la columna Código DANE sede, el sistema busca los códigos de doce dígitos en el texto
extraído de los PDF del expediente. Referencias relaciona cada coincidencia con el nombre
y la versión del PDF. Una mención requiere verificación humana. No acredita por sí sola un
daño ni determina la habitabilidad. Los PDF asociados son fuentes del paquete. Los PDF
sin texto se cuentan en los avisos. Se necesita un inventario de sedes o activos en Excel
o CSV y, si aplica, un libro complementario.

## Prueba local de Risaralda

La variable CERTIFICADOS_RISARALDA admite una carpeta descomprimida o la ruta del ZIP generado.
Los originales se leen localmente. Sin la variable, las pruebas sintéticas siguen funcionando.

```sh
CERTIFICADOS_RISARALDA="/ruta/al/paquete.zip" pnpm exec vitest run src/features/certificados/server/risaralda.test.ts
```

El caso de referencia comprueba los 24 Word, el ID MGA, las menciones de los firmantes,
las cantidades municipales, los tres planes de vida y las cuatro cotizaciones. Contrasta
el resumen con las 306 sedes, los 12 municipios y la matrícula total de 30.216.
