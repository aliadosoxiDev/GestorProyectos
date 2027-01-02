# Modelo MGA: el proyecto como datos

El modelo MGA guarda el proyecto de inversión con la estructura de la MGA y no como prosa:
identificación, sitios de intervención, cadena de valor, preparación (alternativas, oferta y
demanda, riesgos, operación y beneficios), evaluación y programación (método, fuentes de
financiación, focalización y metas por vigencia), con un id estable por elemento y el respaldo de
cada cifra. Es la base sobre la que las fases siguientes del
[plan del modelo central MGA](../planes/2026-12-modelo-central-mga.md) montan las comprobaciones de
coherencia, el trabajo de Hugo y los documentos generados. Las comprobaciones de coherencia y la
elegibilidad del régimen están desde la fase 2. Desde la fase 3, Hugo lo cambia desde los hilos
(ver [Hugo sobre el modelo](#hugo-sobre-el-modelo)).

## Qué guarda

Una fila por proyecto en `modelos_mga` (`db/schema/modelos-mga.ts`), con el modelo en `jsonb`, una
`version` que sube con cada guardado y las fuentes con que se armó.

| Parte | Contenido |
|---|---|
| Identificación | Alineación con instrumentos de planeación, problema central y su magnitud, causas y efectos en dos niveles, participantes con su interés y su contribución, población afectada y objetivo con sus características, objetivo general con sus indicadores y objetivos específicos con las causas que atienden |
| Sitios | Sedes o sitios de intervención con municipio, código oficial, coordenadas y beneficiarios |
| Cadena de valor | Productos con el objetivo que atienden, el componente del presupuesto que los costea, sus sitios, indicadores y actividades |
| Preparación | Alternativas (la del proyecto y las descartadas, con su motivo), necesidades con oferta y demanda por año, riesgos del objetivo general, de un producto o de una actividad con su supuesto, análisis técnico y factores de localización, quién opera y mantiene con su costo anual, y beneficios, costos evitados o ingresos por año |
| Evaluación | El método (costo-beneficio o costo-eficiencia), el año 0, el horizonte en años y el código de los parámetros del DNP con que se calcula |
| Programación | Fuentes de financiación por vigencia con su aporte, categorías de focalización con sus beneficiarios, la meta de cada indicador por vigencia e indicadores de gestión |

Cada cifra (magnitud del problema, población, beneficiarios, metas, las de la preparación, el aporte de cada fuente, los beneficiarios de cada focalización, las personas de cada característica y las metas de los indicadores del objetivo general y de gestión) lleva su respaldo: **con
fuente** (cita verificada a un documento del expediente), **confirmado** (lo fijó una persona) o
**sin respaldo**. El panel lo muestra con un punto de color junto al dato.

Lo que se calcula no se guarda: valor total, árboles, regionalización, costos por beneficiario,
el déficit de cada año (demanda menos oferta), el flujo económico y los indicadores de decisión.
Las metas por vigencia son números sin respaldo propio: reparten la meta del indicador, que sí lo
lleva. El costo de la alternativa del proyecto es el total
del presupuesto: el modelo solo guarda el de las descartadas, para compararlas.

## Cómo se arma

`armarModelo` (`features/mga/domain/armado.ts`) lo arma con lo que ya existe del proyecto:

| Del modelo | Sale de |
|---|---|
| Problema, causas y efectos | Árbol de problemas del documento técnico (la última formulación aprobada o, si no hay, la última con documento). Sin documento, de la idea aprobada, todas como directas |
| Objetivo general y específicos | Árbol de objetivos o, sin él, la idea aprobada |
| Población objetivo y alineación | La idea aprobada. Si la fuente que escribió Hugo nombra un documento del expediente y ese documento trae la cifra como número suelto, la cantidad queda con fuente, con el fragmento y la página (`citaDesdeFuente`). Si no, queda sin respaldo con esa fuente como nota |
| Sitios | Uno por municipio del proyecto, sin beneficiarios |
| Productos | Un producto por componente del presupuesto, con las actividades del cronograma de ese componente. Sin presupuesto, los productos de la idea |
| Alternativas | La de la idea aprobada, con el nombre de la idea, como la del proyecto |
| Necesidades, riesgos, operación y beneficios | Ninguna fuente: empiezan vacíos y los llenan el equipo o Hugo |
| Evaluación y programación | Ninguna fuente: empiezan sin fijar y vacías |
| Participantes, características de la población, indicadores del objetivo general y de gestión, análisis técnico, factores de localización y coordenadas | Ninguna fuente: los llenan el equipo o Hugo, y volver a armar los conserva |

Los textos llegan sin las referencias a fuentes del perfil ("[1]", "[1, 3]"), que en el modelo no llevan a ningún lado (`sinCitas`). Las relaciones solo se atan cuando no hay duda: un objetivo atiende la causa directa de su misma
posición si hay tantos objetivos como causas directas, un producto atiende el objetivo de su
posición si hay tantos productos como objetivos y va al único sitio si el proyecto tiene uno. Lo
demás queda sin vincular y se ve así en el panel.

Se arma solo al aprobar la idea, y desde el panel con **Armar el modelo** o **Volver a armar**.
Volver a armar conserva los ids de lo que sigue (por texto, municipio, componente o actividad del
cronograma) y lo editado que sigue teniendo sentido (`conservarEdiciones`): las cifras con fuente o
confirmadas, los sitios de los municipios que siguen en el proyecto, las causas que atiende cada
objetivo, de cada producto su objetivo, código, unidad, sitios, indicadores y las actividades que
no salen del cronograma, la preparación entera salvo los riesgos de un producto o una actividad
que ya no está, y la evaluación y la programación salvo las metas por vigencia de un indicador que
ya no está. Si había alternativas, la de la idea no se agrega otra vez. Lo que se agregó a mano y no sale de ninguna fuente (una causa nueva, por
ejemplo) no sigue. El panel avisa cuando la idea, el documento técnico o el presupuesto cambiaron
después del último armado.

Las metas que cuentan sedes o unidades salen del [alcance](alcance.md#al-volver-a-armar-el-modelo-mga) confirmado.

## Integridad

Antes de cada guardado, `guardarModeloMga` valida el modelo con `modeloMgaSchema` y con
`revisarReferencias` (`features/mga/domain/referencias.ts`): ningún id repetido, ninguna relación
hacia un elemento que no existe y ninguna causa o efecto que cuelgue de otro indirecto. Si algo
falla no se guarda. También revisa que cada riesgo apunte a lo de su nivel (nada para el objetivo
general, un producto o una actividad), que haya a lo sumo una alternativa elegida y que una serie no
repita un año. Como en el presupuesto, quien guarda dice qué versión leyó y un guardado en el
medio no se pisa.

Esa revisión no juzga la coherencia (una causa sin objetivo, un objetivo sin producto): de eso se
encargan las comprobaciones de coherencia.

## Costo de los productos

Como en la MGA, los productos suman el total del proyecto. `costosDeCadena`
(`features/presupuesto/domain/costos-cadena.ts`) le da a cada producto el costo de su componente, con el
[AIU de su obra](presupuesto.md#aiu-de-la-obra) como una actividad, y
al **producto principal** le agrega los costos transversales como actividades: gerencia,
interventoría, pólizas, encargo fiduciario, rubro contingente y gravamen a los movimientos
financieros. No se guardan: salen del presupuesto cada vez.

El principal es el que elija el equipo en el panel o por Hugo (`principal` en el producto). Sin
elegir, es el del componente más costoso. El panel, el documento técnico, la plantilla MGA y Hugo
leen el mismo reparto. Un costo al que le faltan cifras sale por confirmar, y el panel avisa si un
componente no tiene producto o costea varios. Las actividades propias no llevan costo por separado:
el cronograma no dice qué partidas ejecuta cada una.

## Coherencia

`revisarCoherencia` (`features/mga/domain/coherencia.ts`) revisa el modelo sin llamar a un modelo de
lenguaje y devuelve observaciones con severidad, de la más grave a la más leve. El panel las muestra
encima de la identificación.

| Comprobación | Severidad |
|---|---|
| Falta el problema central, las causas directas, el objetivo general o los objetivos específicos | alta |
| Causa directa que ningún objetivo específico atiende | alta |
| Objetivo específico sin producto | alta |
| Sitio en un municipio que no está en la ficha del proyecto | alta |
| Población objetivo mayor que la afectada | alta |
| Producto sin objetivo, sin indicador, sin actividades o sin sitio | media |
| Producto que ningún componente del presupuesto costea, o componente sin producto | media |
| Indicador sin meta | media |
| Árbol sin causas indirectas o sin efectos indirectos | media |
| Falta la población objetivo, o los beneficiarios de los sitios suman más que ella | media |

La preparación suma observaciones que avisan y no bloquean, porque un proyecto armado antes no
tenía dónde ponerla:

| Comprobación | Severidad |
|---|---|
| Sin alternativa, o ninguna elegida como la del proyecto | media |
| Necesidad sin oferta y demanda en todos sus años, o sin déficit en ningún año | media |
| Proyecto con productos y sin riesgos, o riesgo sin mitigación | media |
| Proyecto con productos y sin quien opere y mantenga, o con la operación en cero sin una fuente que lo diga | media |
| Proyecto con productos y sin estudio de necesidades | media |
| Alternativa descartada sin costo o sin motivo, ningún riesgo del objetivo general, operación sin costo anual, beneficio sin cifras en todos sus años | baja |

La programación también avisa y no bloquea:

| Comprobación | Severidad |
|---|---|
| Las metas por vigencia de un indicador no suman su meta | media |
| Una categoría de focalización pasa de la población objetivo | media |
| Proyecto con productos y sin fuentes, fuente sin aporte, focalización sin beneficiarios | baja |

Cuando el modelo ya tiene productos, se pide además lo que traen las MGA aprobadas que revisamos
(ver [Cinco expedientes](../planes/2026-12-hugo-cinco-expedientes-mga.md)). También avisa y no
bloquea, y junta en una observación lo que se repite por elemento:

| Comprobación | Severidad |
|---|---|
| Sin participantes, ninguno beneficiario, alguno sin interés o sin contribución, con datos por confirmar, o falta la entidad territorial, la entidad nacional de la línea, la ART o el DNP | media |
| Objetivo general sin indicador, proyecto sin indicador de gestión, o alguno de ellos sin meta o sin fuente de verificación | media |
| Una característica de la población pasa de la población objetivo, o falta la población afectada | media |
| Problema sin magnitud, población sin caracterizar, ningún riesgo de producto o de actividad, riesgo sin supuesto, sin análisis técnico, sin factores de localización, sitio sin coordenadas | baja |

Las coordenadas van en grados decimales y las operaciones rechazan las que no son de Colombia. También
rechazan un código de indicador de gestión sin la forma del catálogo (9900G054). Hugo no le atribuye a
un participante compromisos sin fuente: los deja por confirmar.

Lo que cada entidad hace en todo proyecto (ministerio, ART, DNP, contribuyente, entidad territorial y
comunidad) es un texto fijo de `src/features/mga/domain/participantes.ts`. Hugo dice qué papel tiene el
participante y agrega solo lo propio del proyecto. El equipo puede reescribirlo en el panel.

Que las fuentes sumen el valor total del proyecto no es una observación de coherencia: lo revisa el
control de [evaluación y financiación](#evaluación-económica-y-programación), que calcula el presupuesto.

Con el catálogo del DNP se suman las de código: producto sin código (media), código que no existe
(alta), producto que ya no está vigente (media), indicador sin código o que no es de su producto
(media), producto sin su indicador principal (media), dos productos con el mismo código (media) y
producto que no es de los programas de la línea (media, `features/catalogos/sectores-linea.ts`). Las observaciones entran en los controles de
radicación como **Modelo MGA coherente**, que desde la fase 3 bloquea: sin modelo o con una
observación grave el proyecto no se declara listo. A su lado, **Cifras clave del modelo con
respaldo** bloquea mientras falte la magnitud del problema, la población afectada u objetivo, los
beneficiarios de un sitio o la meta de un indicador, o alguna esté sin respaldo. Las dos llevan
**Pedirle a Hugo**. Las cifras de la preparación no entran en ese control: sus faltas las marca la
coherencia, y los supuestos que entran al flujo económico los exige el control de
[evaluación y financiación](#evaluación-económica-y-programación).

## El producto del catálogo del DNP

Hugo busca el producto con `buscarCatalogoDnp` (`features/mga/server/herramienta-catalogo-dnp.ts`), por
palabras o por el comienzo del código. La búsqueda lee el nombre y la descripción, y pone primero los de los
programas de la línea. El catálogo nombra lo que recibe la población, no cada bien que se compra: tres
máquinas son un solo producto, «banco de maquinaria».

## Hugo sobre el modelo

En cualquier hilo del proyecto Hugo lee el modelo con el id de cada elemento y lo que dice la
coherencia, y lo cambia con tres herramientas (`features/agentes/server/agente-modelo.ts`):

| Herramienta | Qué hace |
|---|---|
| `leerModeloMga` | El modelo como va en el turno, con los cambios que Hugo ya hizo |
| `cambiarModeloMga` | Cambios de estructura y de texto: atar un producto a su objetivo o un objetivo a sus causas, códigos DNP, agregar o quitar causas, efectos, objetivos, sitios, productos, indicadores, actividades, alternativas, necesidades, riesgos, operación y beneficios, participantes, características de la población, indicadores del objetivo general y de gestión, análisis técnico, factores de localización y coordenadas, y la evaluación, las fuentes, la focalización y las metas por vigencia |
| `fijarDatoModelo` | Fija una cifra con su respaldo |

Las operaciones (`features/mga/domain/operaciones.ts`) son las mismas que usará el panel. Se
aplican en orden sobre una copia y pasan por el esquema y por `revisarReferencias`: si una falla, no
cambia nada y Hugo recibe el motivo. Quitar una causa directa se lleva sus indirectas y la saca de
los objetivos, quitar un objetivo o un sitio lo saca de los productos y quitar un producto o una
actividad se lleva sus riesgos. Elegir una alternativa deja las otras sin elegir, y cambiar los años
de una necesidad o un beneficio conserva las cifras de los años que siguen.

Una cifra queda **con fuente** si Hugo cita un fragmento de lo que leyó en el turno y el código
comprueba que la cita está en el documento y trae el número (`fragmentoTraeNumero`), con la
página de la marca anterior. Si la persona dijo la cifra en el hilo y Hugo no la encuentra, queda
**confirmada** por quien la dijo. Sin cita ni persona, **sin respaldo**, con la nota de Hugo. Hugo
no cambia a otro valor una cifra confirmada o con fuente: cuenta la diferencia y el equipo decide.

Como un capítulo o un requisito, el cambio se guarda con la respuesta solo si el modelo sigue como
Hugo lo leyó, sube la versión y se puede deshacer desde el hilo.

## Módulos en la carpeta MGA

La carpeta sigue los cuatro módulos de la MGA Web: **Identificación** (con las alternativas), **Preparación**
(con los sitios y la cadena de valor), **Evaluación** y **Programación**. Cada una muestra solo las observaciones y las
cifras por revisar que se corrigen en ella (`features/mga/domain/modulos.ts`).

## Árboles de problemas y de objetivos

La primera pieza de la carpeta (`mga/arboles`) dibuja los dos árboles: efectos o fines arriba, el
problema o el objetivo general al centro, y causas o medios abajo. Lo indirecto queda más lejos del
centro. Cada nodo lleva su número: la causa dice qué objetivo la atiende, el objetivo a qué causa
responde, y cada uno enlaza al otro. Se ve desde Ideación, cuando el modelo está armado, y se corrige en su sitio donde lo
permite `modeloEditableEn`.

- **Lógica**: `features/mga/domain/arboles.ts` numera, relaciona y dice qué falta para completarlos.
- **Dibujo**: `features/mga/components/dibujo-arbol.tsx` solo conoce niveles y ramas. Desde 44 rem de
  ancho, hasta tres ramas son una columna cada una y desde cuatro van de a dos, con la línea al centro.
  En menos ancho van en una sola columna, con la línea a la izquierda.
- **Fines y medios indirectos**: el modelo no los guarda. Salen del árbol de objetivos del documento
  técnico y no se editan ahí. Los medios indirectos siguen a su objetivo por el texto y, si cambió de
  redacción, por la posición (`indirectosPorObjetivo`, la misma regla del PDF). Sin documento, la pantalla dice que faltan y por qué.
- **Avisos**: sin modelo, dice de dónde sale. Con el árbol incompleto, nombra lo que falta. Si cambió
  una fuente después del último armado, lo avisa como los demás módulos.

## Edición en el panel

Mientras el proyecto está en Estructuración o en Formulación (`modeloEditableEn`), el equipo cambia
el modelo en su sitio desde la carpeta **MGA**
(`features/mga/components/edicion-modelo.tsx`), con las mismas operaciones que usa Hugo:

- Textos (problema, objetivos, causas, efectos, sitios, productos, indicadores, actividades) con el
  lápiz que aparece al pasar el cursor.
- Vínculos: las causas que atiende un objetivo, el objetivo y los sitios de un producto, y el
  componente del presupuesto que lo costea.
- Códigos DNP: el de un producto se busca en el catálogo por código o nombre, y el de un indicador
  se elige entre los del producto.
- Agregar y quitar elementos. Quitar pide confirmación y dice qué se lleva.
- La preparación, en su tarjeta (`features/mga/components/preparacion-modelo.tsx`): la decisión y
  el motivo de cada alternativa, los años de una serie (`2024, 2025` o `2024-2026`), el nivel, el
  tipo, la probabilidad y el impacto de cada riesgo, y cada cifra con su respaldo como las demás.

El guardado lee el modelo vigente, aplica las operaciones por id y lo guarda con quien lo cambió. Si
Hugo u otra persona guardó en el medio, lo aplica otra vez sobre lo nuevo.

### Respaldo con un clic

Una cifra que escribe una persona queda **confirmada** por ella. Junto a una cifra sin respaldo
están **Confirmar**, que la deja confirmada sin cambiarla, y **Buscar respaldo**, que busca en los
fragmentos del expediente vigente (`fragmentos_documento`, sin las copias de la biblioteca) los que
traen el número suelto (387 no está en 1.387) y muestra hasta tres, primero los que traen las
palabras del dato (el nombre del sitio, "población", la unidad). Un clic en uno deja la cifra **con
fuente**: el código vuelve a comprobar que el fragmento trae el número y guarda como cita el tramo
alrededor de él, con el documento, la versión y la página. Nada de esto llama al modelo.

## Catálogo del DNP

El catálogo de productos de la MGA vive en `catalogo_productos_dnp` y `catalogo_indicadores_dnp`
(`db/schema/catalogo-dnp.ts`): sector, programa, producto con su descripción y cómo se mide, si es
nacional o territorial, las tipologías de la MGA donde está activo y sus indicadores, con el
principal marcado. La versión es la fecha de descarga que trae el Excel. La biblioteca revisa el catálogo
diariamente y permite sincronizarlo a pedido. Los códigos que desaparecen quedan como no vigentes
para conservar las referencias de proyectos anteriores, incluso si el DNP corrige la misma edición.

La copia inicial de abril de 2025 contiene 4.927 productos y 11.087 indicadores.
`pnpm db:seed` la carga solo si la tabla de productos está vacía. Para renovar esa copia de
arranque se usa `pnpm catalogo-dnp:actualizar <ruta del Excel>`.

## Elegibilidad

`revisarElegibilidad` (`features/elegibilidad/domain/elegibilidad.ts`) dice si el proyecto cabe en
su régimen con lo que tiene la ficha. Cada regla cita la norma de la que sale.

| Regla | Cumple | Queda por sustentar |
|---|---|---|
| Línea de inversión | Es de las que admite la opción (Manual Operativo, Ilustraciones 1 y 5) o la modalidad de Reconstrucción (Decreto 1389 de 2026, artículo 4) | Nunca: si no está, no cumple |
| Territorio, modalidad ordinaria | Todos los municipios son ZOMAC o PDET. En Convenio basta que lo sean algunos (Anexos 20 y 21, numeral 2) | Un municipio no focalizado: se sustenta con el Anexo 3 o, en Convenio, como departamento amazónico de menos de 85.000 habitantes según el DANE |
| Territorio, Reconstrucción | Cada municipio está nombrado en una cita vigente del reporte de la UNGRD o de la certificación de la entidad territorial que adjuntó el equipo (ver [Soporte del territorio](#soporte-del-territorio-en-oxi-r)) | Los municipios sin esa cita (Decreto 1261 de 2026, modificado por el Decreto 1348). Ser ZOMAC o PDET no cuenta |

Un municipio que no es del departamento en la DIVIPOLA no cumple. Lo que queda por sustentar no
bloquea en la modalidad ordinaria. En Reconstrucción impide declarar el proyecto listo. La tarjeta de elegibilidad se ve en Ideación desde que el proyecto tiene modalidad, entra en
los controles de radicación y en la validación del documento técnico, donde lo que no cumple es una
observación alta y lo que queda por sustentar, una baja. El validador ya no lo juzga.

## Fotos

`versiones_modelo_mga` guarda una copia inmutable del modelo al aprobar el documento técnico, al
declarar el proyecto listo para radicar (ver [Formulación](formulacion.md#declarar-listo-para-radicar))
y al moverlo a Radicado, con la versión, las fuentes y quién lo hizo. Si el proyecto no tenía modelo, se arma antes de la foto.
Un fallo al tomarla queda en el registro y no deshace el cambio de estado.

## Documentos desde el modelo

- **Documento técnico.** Las tablas de alineación, oferta y demanda, población, alternativas,
  involucrados, cadena de valor, riesgos, operación y mantenimiento y productos, los árboles y las cifras de la prosa salen del modelo al armar el PDF (ver
  [Formulación](formulacion.md#documento-al-día-con-los-datos)). Un cambio en el modelo pone al día
  el documento en revisión, y las observaciones de coherencia entran en su dictamen.
- **Evaluación y financiación.** Cuando el código puede calcular la evaluación, el capítulo de
  alternativas lleva el flujo a precios cuenta, los indicadores de decisión, la sensibilidad y los
  parámetros con su fuente. Con fuentes en el modelo, el capítulo de presupuesto lleva las fuentes
  de financiación por vigencia. Las dos tablas se resuelven con los datos al armar el PDF, como las
  demás.
- **Plantilla de requerimientos MGA.** Al llenarla, el código escribe con el modelo las hojas de
  problemática, participantes, población, objetivos con el indicador del general, cadena de valor,
  alternativa, análisis técnico, localización y riesgos encima
  de lo que haya puesto Hugo (`features/formatos/domain/plantilla-mga.ts`). Lo que no cabe en las casillas de la
  plantilla va a los pendientes del formato. Ver [Formatos](formatos.md). La hoja Riesgos lleva los
  del objetivo general, los de los tres primeros productos de la cadena de valor y los de las dos
  primeras actividades con riesgos. Los indicadores de gestión y los supuestos no tienen casilla: salen
  en los pendientes para pasarlos a la MGA Web. Las hojas de necesidades, de beneficios y de evaluación no se
  escriben todavía: no tenemos sus celdas verificadas contra el original de la ART.

## Evaluación económica y programación

La evaluación económica la calcula el código (`features/evaluacion-economica/domain/flujo.ts`), no
un modelo de lenguaje, con lo que ya está en el modelo y el presupuesto. Nada de esto se guarda:
cambia una cifra y el resultado cambia con ella.

| Del flujo | Sale de |
|---|---|
| Inversión | El total del presupuesto, repartido por partes iguales en los meses del cronograma. El año 0 son los doce primeros meses desde la primera actividad. Sin cronograma, toda va en el año 0 |
| Operación y mantenimiento | El costo anual de la operación, cada año después del último año de inversión hasta el horizonte |
| Beneficios | Cantidad por valor unitario de cada beneficio, costo evitado o ingreso, en el año que dice su serie. Lo que cae fuera del horizonte no entra y se avisa |
| Precios cuenta | Cada costo y beneficio por la RPC de su hoja. El saldo de activos se recupera al cierre como salvamento |

Con el flujo calcula el valor presente de los costos, el costo anual equivalente y el costo por
persona de la población objetivo. En costo-beneficio suma el valor presente de los beneficios, el
valor presente neto, la tasa interna de retorno (si el flujo cambia de signo) y la relación
beneficio costo. La sensibilidad repite el cálculo con los costos 10 % más altos y, en
costo-beneficio, con los beneficios 10 % más bajos y con los dos. Si falta algo (el método, el
horizonte, el año 0 en costo-beneficio, los parámetros, el total del presupuesto, el costo de
operación, la población objetivo en costo-eficiencia o los beneficios del horizonte), no calcula y
dice qué falta.

Los indicadores siguen las fórmulas de la MGA Web, deducidas de cinco MGA impresas que
`flujo.test.ts` reproduce (`indicadoresDelFlujo`). El valor presente de los costos no resta el
salvamento, y de él salen el costo por beneficiario y la relación beneficio costo. Esa relación
suma el salvamento a los beneficios con un año más de descuento. El costo anual equivalente es el
valor presente neto repartido en todos los periodos, contando el 0. Las cinco son de
costo-beneficio y sin costo de operación. En costo-eficiencia falta contrastar: el costo anual
equivalente reparte los costos menos el salvamento en los años del horizonte.

**Parámetros del DNP.** La tasa social de descuento y la razón precio cuenta están en
`parametros_evaluacion` (`db/schema/parametros-evaluacion.ts`), cada fila con su fuente y su
vigencia, y el modelo nombra la que usa por su código. Se cargan desde
`contenido/parametros-evaluacion.json` con `pnpm db:seed` (y `pnpm db:seed:prod`), y una fila
cargada no cambia: para otros valores se carga un código nuevo. El piloto general usa el 9 % efectivo anual de la
[Resolución 1092 de 2022](https://colaboracion.dnp.gov.co/CDT/Normatividad/Revista%20OAJ/Segunda%20edici%C3%B3n/Resoluci%C3%B3n%201092%20de%202022.pdf).
Los proyectos ambientales requieren una tasa específica. La fecha de inicio es la del piloto interno.
El archivo `contenido/catalogos-rpc-mga.json` conserva el SHA-256 y las filas del Excel de
[catálogos complementarios del DNP](https://www.dnp.gov.co/LaEntidad_/subdireccion-general-inversiones-seguimiento-evaluacion/direccion-proyectos-informacion-para-inversion-publica/Paginas/catalagos.aspx).
La copia inicial tiene 21 insumos, 363 ingresos y beneficios y 17 activos con su vida útil.
Cuando cambia la huella del Excel, la biblioteca registra otra versión del piloto con la misma
tasa y la fecha de detección en Colombia. Cada proyecto mantiene la versión que eligió.

En **Evaluación** elige **Piloto MGA general**. Clasifica las partidas,
los costos transversales, la operación y los beneficios desde los selectores o pídeselo a Hugo.
Hugo busca en la hoja con `leerModeloMga` y guarda la fila mediante `clasificarRpc`. Al cambiar
de parámetros se borran las selecciones. El código separa fletes (transporte), IVA y GMF
(impuestos) y contingente (imprevistos). Transporte tiene RPC 0,80 como insumo y 0,75 como
beneficio. Una RPC de cero es válida. Si falta clasificar un costo o beneficio del flujo,
el panel indica cuál falta.

Un ítem de obra puede llevar varios insumos. Hugo lo reparte con `desglosarInsumo`, citando el análisis de
precios unitarios, y la evaluación usa la RPC de cada parte. Elegir un solo insumo en el selector borra el
desglose. Con estos insumos y los ítems que ejecuta cada actividad, el código calcula el costo por actividad
que pide la MGA Web (`features/evaluacion-economica/domain/costo-insumos.ts`).

**Financiación y regionalización** (`features/evaluacion-economica/domain/programacion.ts`). Las
fuentes cuadran cuando todas dicen cuánto aportan y suman el total del presupuesto, con un peso de
tolerancia. La regionalización reparte cada partida entre los municipios de sus sitios en
proporción a la [distribución](#afectaciones-oxi-r) de sus cantidades. Una partida sin repartir va
al municipio de los sitios de su producto cuando es uno solo. Lo demás queda sin regionalizar, y los
costos transversales y financieros van aparte porque no hay una regla de reparto, salvo que todo lo
directo caiga en un mismo municipio.

**Dónde se ve.** En **Evaluación** y **Programación**, en la carpeta MGA. Se editan en
Estructuración y en Formulación. El equipo elige ahí el método, el año 0, el horizonte y los
parámetros, agrega las fuentes y la focalización con sus cifras y su respaldo, y reparte la meta de
cada indicador entre las vigencias de las fuentes y el año 0. Hugo la lee en su contexto con lo que
calcula el código y la cambia con `cambiarModeloMga` y `fijarDatoModelo`. No calcula ni estima los
indicadores, y no inventa parámetros.

**Control de radicación.** **Evaluación económica y fuentes de financiación** bloquea si las
fuentes no suman el total o alguna no dice cuánto aporta. Con parámetros validados fuera del piloto también bloquea si
la evaluación no se calcula o si un supuesto del flujo no tiene respaldo (el costo anual de operación
y, en costo-beneficio, las cifras de los beneficios del horizonte). Lleva **Pedirle a Hugo** y entra
en `queFalta`.

**Supuestos del piloto.** Gerencia, interventoría y operación se clasifican cada una como un
solo concepto. La inversión se reparte por igual entre meses del cronograma. Marcar una partida
como activo es opcional. Se toma su base sin IVA ni flete, se aplica la RPC del activo y se
calcula el saldo por depreciación lineal desde el fin de la inversión. Solo se recupera el saldo
al cierre, sin duplicar la depreciación como gasto. Contrastar estas decisiones y los indicadores
con un proyecto real de MGA Web antes de habilitar el bloqueo. Mientras solo haya parámetros
de piloto el control de evaluación avisa y las fuentes siguen siendo obligatorias.

## Dónde se ve

En la carpeta **MGA** del escritorio, en Árboles (`features/mga/components/panel-arboles.tsx`) y en
Identificación y Preparación (`features/mga/components/panel-modelo-mga.tsx`). Editarlo y volver a
armarlo solo está disponible en Estructuración y en Formulación. Volver a armar pide confirmación, porque lo agregado a
mano que no sale de ninguna fuente se pierde.

## Evidencia automática

Cuando termina la extracción de una subida o sincronización de Drive, Inngest ejecuta
`evidencia-mga` si existe un modelo editable. Se excluyen las copias de la biblioteca, las
versiones anteriores y los documentos eliminados. El lector recibe hasta diez fragmentos con
números y palabras del modelo. Propone cifras con citas literales. El código comprueba la cita
y el número antes de guardar la sugerencia en la versión del texto y al aplicarla. El equipo
revisa el significado. La selección de fragmentos puede dejar evidencia por fuera.

**Cifras por revisar** reúne primero las cifras faltantes, sin respaldo o con cita vencida,
y luego las demás propuestas y posibles contradicciones. Una persona puede aceptar una fuente,
reemplazar expresamente el valor o descartar la propuesta para el equipo. La aceptación comprueba
la versión del modelo y avisa al documento técnico. Una propuesta por sí sola nunca cambia valores.

Si la cita se conserva en un fragmento de la nueva versión, se actualizan su página y versión.
La comprobación ignora cambios de espacios y saltos de línea. Si desaparece el soporte o cambia
el texto citado, la cita anterior sigue visible y bloquea la declaración de listo. El equipo puede
buscar otra fuente o confirmar la cifra sin cita. Las fotos anteriores no cambian.

## Soporte del territorio en OXI-R

El Decreto 1261 de 2026 cubre los municipios del anexo del Reporte Situacional No. 36 de la UNGRD y los demás
donde se demuestre una afectación concreta por el sismo. No encontramos ese anexo publicado, así que no está en la app.
En **Afectaciones**, el equipo sube al expediente el reporte o, si la afectación no está ahí, la
certificación del representante legal de la entidad territorial (Manual OXI-R, numeral 2.1), y adjunta hasta
30 citas literales. La app comprueba que cada cita esté en un documento vigente del proyecto y que nombre algún
municipio de la ficha, sin distinguir tildes ni mayúsculas y aceptando el nombre común («Cali» por
«Santiago de Cali»). Que el documento sea el oficial lo verifica quien lo adjunta. Queda en
`soporteTerritorio` del modelo, con quién y cuándo, y volver a armar el modelo lo conserva. Si cambia la ficha
o la cita pierde vigencia, el municipio vuelve a quedar por sustentar. Un proyecto que cubre todo un
departamento debe elegir sus municipios.

Mientras falta el soporte, la tarjeta de elegibilidad y la ficha que lee Hugo dicen qué se sabe del
municipio (`features/catalogos/municipios-oxi-r.ts`). Es orientación y no decide nada:

| Señal | Qué dice |
|---|---|
| Está en el Registro Único de Damnificados (409 municipios, corte del 17 de septiembre de 2026) | Hay damnificados, con familias y viviendas |
| Solo está en el Anexo 2 de la ART (771 municipios) | Es elegible para la ART y falta probar la afectación |
| En ninguna de las dos | Solo cabe si se demuestra una afectación concreta |

Las fuentes están en `contenido/municipios-oxi-r.json`. Las cifras del registro vienen de la copia de datosdelterremoto.org
y no se contrastaron con el sitio de la UNGRD, que exige captcha.

## Afectaciones OXI-R

El evento es siempre el sismo del 10 de agosto de 2026 (`features/mga/domain/evento-oxi-r.ts`) y no se
escribe. Una acreditación guardada antes con otro texto no cuenta hasta que el equipo la revise y la guarde de nuevo.


En Estructuración y Formulación, el equipo registra para cada sitio el estado previo,
daño, registro o certificación, intervención y relación con el daño. Adjunta de una a ocho citas
literales de documentos vigentes. La app verifica los fragmentos y guarda quién acreditó el daño
y cuándo. La evaluación de la certificación corresponde al equipo. Si una cita pierde vigencia,
se revisa la acreditación completa. Para cambiar la identidad del sitio se retira primero la acreditación.

Cada partida se reparte por cantidades entre los sitios del producto vinculado al componente.
Se admiten borradores parciales. El cálculo de cobertura prorratea el costo con IVA y flete por
unidades. Cuenta únicamente las cantidades con acreditación vigente. Si el reparto supera el total,
repite un sitio o quedó apuntando a un sitio ajeno al producto, no se acredita nada de esa partida.
Los demás costos, incluidos los transversales y financieros, se muestran aparte.

El control de radicación de Reconstrucción exige que estén acreditados todos los sitios vinculados
a productos y que las partidas estén completamente distribuidas. También aparece en `queFalta`.
Los proyectos de OXI tradicional no tienen este control.
