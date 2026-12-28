# Cómo mejorar a Hugo a partir de cinco expedientes MGA

Propuesta del 21 de diciembre de 2026. Empezaría por **reconstruir el recorrido de cada cifra desde el anexo hasta la MGA**. En los cinco expedientes hay documentos que corresponden a distintos momentos del proyecto. Incluso cuando el presupuesto cuadra al peso, una cantidad puede cambiar dentro del mismo documento técnico.

El primer entregable sería una vista de revisión con dos casos de prueba. En Córdoba, Hugo debe poder explicar y comprobar una corrección de precio. En Segovia, debe mostrar una diferencia de cinco niños en una sede y pedir el soporte que permita resolverla. Ambos casos se pueden ensayar con archivos reducidos antes de cambiar el proceso de formulación.

**Para retomar:** lo hecho está en [Avance](#avance-al-27-de-diciembre-de-2026), lo que sigue, en orden, en [Cómo retomar](#cómo-retomar) y lo que mostraron las pruebas con Qwen y DeepSeek en [Pruebas de Hugo](#pruebas-de-hugo).

## Alcance y uso de las fuentes

Se revisaron los cinco BPIN de la carpeta externos. Se compararon los cinco PDF BPINMGA con una selección de documentos técnicos, presupuestos, hojas de cálculo, cadenas de valor, observaciones y respuestas. La carpeta propia de conectividad queda fuera de la muestra. Las referencias de página cuentan desde la primera hoja del PDF. Los importes son pesos colombianos. En Excel se consultaron valores guardados y fórmulas de total, sin recalcular los libros.

Se tomó como referencia la MGA de la raíz de cada carpeta. Las cinco copias interiores coinciden con sus respectivas copias exteriores. El nombre de la carpeta del Eje omite un cero que sí figura en el archivo BPINMGA. Conviene conservar ambos identificadores para localizar la fuente.

La aprobación es el contexto aportado por el equipo. Los documentos consultados no acreditan por sí solos el cierre de todas las rondas. En Córdoba las fichas de viabilidad 145910 y 12267 muestran resultados distintos. En Santa Rosa la ficha 181643 del 24 de febrero de 2026 registra un control posterior no viable. Una respuesta acredita lo que el formulador declaró haber corregido. La aceptación de la entidad requiere su propio soporte. No se deduce de estos ejemplos una obligación general ni su aplicabilidad automática a OxI-R.

## Cómo se construyó cada MGA

### 1. Eje Cafetero, BPIN 20210214000063

**Del diagnóstico a la entrega.** Palestina, Salento y Balboa reúnen 30.746 personas afectadas y 2.260 objetivo. El anexo técnico TIC Eje, p. 3, y el documento técnico ajustado de diciembre, p. 39, respaldan las 2.260. La MGA separa acceso, apropiación y conectividad. Entre las metas figuran 84 docentes y 203 módems. La cadena mide tres ambientes y tres establecimientos apoyados, con actividades de equipos, licencias e internet. Ver MGA pp. 9 a 13, 27 a 30, 45 y 48.

**Qué cambió.** El presupuesto detallado, p. 3, habla de 24 meses. El consolidado de respuestas al MEN, p. 10, explica la reducción a 12. El documento técnico ajustado, pp. 63 y 68, y la MGA, pp. 18 y 28, ya dicen 12. La respuesta distingue además tres años de garantía de fábrica y un año de póliza. El presupuesto general Eje, p. 1, registra $7.911.559.782. El técnico ajustado, pp. 63 y 67, y la MGA, pp. 27 y 51, coinciden en $7.943.206.021. La diferencia de $31.646.239 es el gravamen a los movimientos financieros: el 4 por mil de $7.911.559.782, que la MGA registra como actividad 2.1.6. El presupuesto general es el subtotal antes de ese gravamen.

**Para Hugo.** Separar por sede los equipos, usuarios, duración de servicio, garantía, póliza y responsable de continuidad. Mostrar qué anexos aún dicen 24 meses y si pertenecen al conjunto que se pretende radicar. Conservar el antecedente sin generar una alerta por cada copia histórica.

### 2. Córdoba, BPIN 20240214000227

**De dos causas a dos productos.** La MGA distingue 27.211 personas afectadas y 10.214 objetivo. La baja integración pedagógica se atiende con formación de 378 docentes y el acceso limitado con 378 ambientes dotados. El resultado esperado es 90 % de apropiación docente, verificable mediante certificación. Los dos valores de 378 tienen unidades distintas. Ver MGA pp. 9, 10, 14, 22, 23, 33 y 34 y DocumentoTecnico04032025, p. 71.

**Cómo se corrigió el costo.** RespuestaObservaciones04032025, observación 3, recoge el cuestionamiento al precio del diplomado y la diferencia entre presupuesto y MGA. Tras solicitar nuevas cotizaciones, Presupuesto04032025, p. 1, actividad A.1.1.1, y MGA, pp. 22 y 24, permiten comprobar el ajuste.

- 378 docentes × $2.904.000 = $1.097.712.000 de formación.
- Formación + $8.449.893.916 del segundo objetivo = $9.547.605.916.
- El beneficio de la formación se valora aparte con una referencia de diplomado. La MGA también estima el ahorro de materiales de consulta por hogar, p. 29.

**Para Hugo.** Vincular renglones por descripción, unidad y producto aunque cambie el código entre rondas. Comprobar cantidad, precio y subtotal antes del total. Mantener separados el costo contratado, la valoración del beneficio y la meta porcentual.

### 3. Santa Rosa del Sur, BPIN 20250214000119

**Del problema al servicio.** El diagnóstico del parque existente sustenta la limitación para responder a emergencias. El técnico V4, pp. 13 a 16 y 27, aborda inventario y sostenibilidad municipal. La MGA, pp. 9 a 11, 15 y 23, registra 18.961 personas afectadas y objetivo, compara compra y alquiler y programa una emergencia atendida. La retroexcavadora, la motoniveladora y la excavadora son adquisiciones que permiten prestar el servicio.

**Del precio al beneficio.** El presupuesto general V4, p. 1, suma $2.762.986.667 de maquinaria y $498.422.194 de otros costos. El IVA ya está incluido en el promedio. En versión 5, hoja Presupuesto General, G20 suma G13 y G19 y redondea a $3.261.408.861, igual a la MGA. El riesgo de alza de precios figura en la p. 17. El beneficio del periodo 0 en la p. 18 equivale a 100 días de alquiler evitado × $5.200.000 = $520.000.000.

**Para Hugo.** Cruzar la fecha de evaluación con la vigencia de cada oferta. La ficha 181643, p. 4, y el Documento aclaratorio subsanación muestran que se cuestionaron dos de tres cotizaciones y se reportó su renovación sin cambio de monto. Pedir las ofertas actualizadas y verificar fechas aunque el total siga igual. Para valorar el ahorro, pedir evidencia de días de uso, tarifa comparable, inicio de operación y costos de mantenimiento.

### 4. San Rafael, BPIN 20260214000011

**Del tramo a la programación.** La MGA, pp. 10, 15 y 16, mide vía secundaria mejorada. Los tramos PR 32+760 a 33+446 y PR 33+616 a 38+200 suman 686 + 4.584 = 5.270 metros. Usar los extremos exteriores añadiría 170 metros. El técnico de Subs 3 1 v3, pp. 23 y 26, y Subs 1 1 Cadena de valor, p. 1, respaldan el alcance o su costo. Dos aportes de $14.988.787.807 en los periodos 0 y 1 suman $29.977.575.614 en la MGA, p. 31. La cadena V4 MGA v1312026, p. 1, registra $30.236.973.951. El sufijo V4 por sí solo llevaría a otra cifra.

**Qué queda por explicar.** En el ahorro de mantenimiento vehicular, la MGA, p. 25, describe 354.600 vehículos y calcula el primer periodo con 365.400. Además, $4.125 por km × 5,27 km da $21.738,75 por vehículo frente a los $12.416 de la tabla. El técnico de Subs 3 1, pp. 29 y 30, también presenta bases distintas. Hace falta la memoria de cálculo para saber si intervienen otro periodo, longitud o factor. La subsanación de observaciones Ministerio 2, pp. 3 y 4, ilustra la revisión de análisis de precios unitarios (APU) y memorias.

**Para Hugo.** Sumar tramos separados, ligar cantidades de obra a memorias y APU, y conciliar la cadena con las vigencias. Recalcular cada beneficio desde su explicación y mostrar las dos bases antes de proponer un cambio.

### 5. Segovia, BPIN 20260214000020

**Dos sedes, tres poblaciones.** La MGA, pp. 7, 13 a 16 y 26, distingue 39.343 personas afectadas, 373 objetivo y 72 niños para valorar el beneficio de dos CDI. El técnico corregido del 10 de febrero, pp. 31 y 32, incluye familias y personal en las 373 personas. Reporta 30 niños en Arca de los Sueños 2 y 42 en Renacer. El estudio de necesidades del mismo técnico, p. 38, y la MGA, p. 10, dicen 25 y 42. La base económica es 72 × $6.056.340 = $436.056.480 por periodo durante diez periodos.

**Qué sí cuadra.** En la hoja PRESUPUESTO, F277, el libro 21 Presupuesto Segovia redondea a $2.667.870.312 y el 21 Corregido a $2.578.090.146. El segundo coincide con 22 Ajustado Presupuesto General, p. 1, 24 Ajustado Flujo de Caja, p. 2, y MGA, pp. 13 y 33.

**Para Hugo.** Mostrar al formulador una pregunta concreta antes de modificar la demanda o el beneficio.

> ¿Los 25 de Campo Alegre corresponden a cupos por intervenir y los 30 a matrícula, o cambió el corte? Adjunta el reporte por sede de CUÉNTAME 2025 o la certificación que explique la diferencia. Renacer registra 42 en ambas fuentes.

Si la población comparable fuera 67, el beneficio por periodo bajaría $30.281.700 manteniendo el unitario. Es un escenario para priorizar la revisión. Se conserva el valor registrado hasta resolver el alcance.

## Avance al 23 de diciembre de 2026

**Hecho**

- **Indicadores económicos.** Con el flujo impreso de las cinco MGA, Hugo ya da los mismos
  indicadores. Antes difería el costo anual equivalente en las cinco y, con salvamento (Eje y Santa
  Rosa), también la relación beneficio costo, el valor presente de los costos y el costo por
  beneficiario. Los cinco flujos quedaron como pruebas. Ver
  [Evaluación económica](../producto/modelo-mga.md#evaluación-económica-y-programación).
- **Costos transversales.** Las cinco MGA los llevan en el producto principal. Hugo ya lo hace y los
  productos suman el total del proyecto. Ver
  [Costo de los productos](../producto/modelo-mga.md#costo-de-los-productos).
- **Lo que las cinco MGA traen y el modelo no podía guardar.** Hugo y el panel ya llenan
  participantes, características de la población, indicadores del objetivo general y de gestión,
  supuestos, análisis técnico, factores de localización y coordenadas. La coherencia avisa si
  faltan. Ver [Coherencia](../producto/modelo-mga.md#coherencia).
- **Costos contados dos veces.** El presupuesto avisa si una partida parece repetir el gravamen, la
  fiducia, la interventoría, la gerencia o el contingente.
- **Preguntas del evaluador.** El validador del documento técnico revisa la prosa con las preguntas
  del evaluador que el código no puede comprobar (ver [Qué preguntan los evaluadores](#qué-preguntan-los-evaluadores)).

- **Participantes completos y sin compromisos inventados.** Salió de las pruebas con Hugo. La
  coherencia dice si falta la entidad territorial, el ministerio, la ART o el DNP y si algo quedó por
  confirmar.

**Pendiente en la MGA**

- **Contrastar dos casos.** Las cinco son de costo-beneficio y sin costo de operación. Falta una MGA
  con operación y otra de costo-eficiencia.
- **Costo de cada actividad.** La MGA lo pide y el cronograma no dice qué partidas ejecuta cada una.
- **Catálogo de indicadores de gestión.** El código tiene que tener la forma del catálogo, pero nada
  comprueba que exista. El catálogo (1.888 códigos) está como documento en la biblioteca y se puede
  cargar a la base como el de productos.
- **Vigencia de las cotizaciones.** `FuenteCifra.fecha` es la fecha de consulta y no la de
  vencimiento de la oferta. En Santa Rosa el DNP encontró vencidas dos de tres.
- **Una cifra en varios anexos.** Es la entrega 2 del plan y sigue siendo la mejora de mayor efecto.
- **Topes de la plantilla de Excel.** Admite 4 actividades por producto y 8 participantes. Eje,
  Córdoba, San Rafael y Segovia pasan el primero (Segovia tiene 22 actividades), y Eje y Córdoba, con
  12 participantes, el segundo. Lo que no cabe sale en los pendientes del formato.

## Avance al 27 de diciembre de 2026

Se separaron los expedientes aprobados en lo que Hugo puede leer (cotizaciones, estudios, certificados) y
la respuesta aprobada, que no ve. Con eso se repitieron en local Córdoba, Santa Rosa, San Rafael y Segovia,
y se comparó cada resultado con su MGA. Los resultados están en [Pruebas de Hugo](#pruebas-de-hugo).

**Hecho**

- **Precios del expediente.** El código exigía la carpeta y las tildes exactas en la cita, y descartaba
  precios que sí tenían documento. Los reemplazaba con precios de internet o los dejaba vacíos.
- **IVA de las cotizaciones.** Se coteja con el subtotal, el IVA y el total del documento. En Córdoba se
  sumaba dos veces.
- **AIU de la obra y varias cotizaciones por ítem.** Ver [Presupuesto](../producto/presupuesto.md).
- **Producto del DNP.** La búsqueda lee la descripción y pone primero los programas de la línea. La
  coherencia avisa si el producto es de otra línea o si dos llevan el mismo código.
- **Modelo más completo.** La coherencia pide causas y efectos indirectos, magnitud, población afectada,
  estudio de necesidades y fuentes. Ya no sugiere poner en cero la operación.
- **Cambios anunciados que no se hicieron.** Si Hugo dice que guardó y ninguna herramienta lo registró, el
  turno se lo vuelve a pedir y, si sigue sin quedar, se lo dice al equipo.
- **Ideación.** Un segundo pedido cuando el modelo no devuelve ni perfil ni preguntas, y un aviso cuando
  propone prefactibilidad para una dotación ya cotizada.

**Pendiente**

- **Producto del DNP.** Con Qwen solo acertó en Córdoba. Es lo que más separa la MGA de Hugo de la aprobada.
- **Gerencia e interventoría.** Quedan con cifras vacías cuando el expediente no trae el equipo de trabajo.
- **Evaluación económica.** Queda incompleta: faltan beneficios y clasificar costos.
- **Componentes huérfanos.** Al juntar dos productos en uno, el componente del que se quita queda sin
  producto.
- **Cifras de un solo año tomadas como anuales**, como los $532 millones de 2025 en Santa Rosa.
- **Población de Córdoba.** Cuenta 26.038 estudiantes y no suma los 1.173 docentes.
- **Eje Cafetero.** No se ha corrido: sus insumos traen partes de la respuesta aprobada.
- **Variación entre corridas.** Con Qwen y con DeepSeek, el mismo expediente da presupuestos distintos (ver
  [Presupuesto con AIU y cotizaciones](#presupuesto-con-aiu-y-cotizaciones)).
- **Componente omitido.** Si Hugo no pone una sede entera y tampoco la anota en su lista, solo se nota si el
  AIU no cuadra.
- **Decidir con el equipo** si se compra todo a un proveedor cuando cada oferta trae todos los equipos. Hoy se
  escoge por ítem: el promedio en educación y justicia si hay tres, y la más barata en lo demás.
- **Confirmar con Paula cómo se promedia.** Los estudios de mercado de Medio Atrato no siguen una sola regla: en
  equipos Colombia Compra entra en el promedio y en conectividad no, y ahí se promedian solo dos ofertas. El
  código exige tres proveedores y deja a Colombia Compra solo como tope. En dos portátiles el promedio supera ese
  tope con cualquiera de las dos cuentas.
- **Columnas vacías de un cuadro en PDF.** El texto extraído las pierde y Hugo puede darle a un proveedor el precio del
  de al lado. El código lo nota solo si una cifra es el promedio de las otras.
- **Excel del proveedor.** Ya sale de cada solicitud de cotización, ver [Certificados](../producto/certificados.md).
  Falta que Sara y Paula lo prueben con proveedores y abrirlo en Excel. Por decidir: si el total del flete por
  municipio pasa solo al cuadro, hoy lo pasa el proveedor a mano. Una solicitud redactada antes con la relación de
  sedes recortada sigue así hasta usar *Rehacer*.
- **Formación repetida en Córdoba.** Se quita si el desglose de la oferta lo prueba. Si Hugo solo anota la del ITM
  ($1.058.400.000), queda sumada y con aviso: la decide el equipo.
- **Últimos cambios de repetidos.** Se comprobaron sobre respuestas guardadas y falta correrlos con el modelo.

## Qué preguntan los evaluadores

La ART mira que el expediente esté completo, el ministerio lo técnico y los precios, y el DNP la
viabilidad con preguntas casi fijas. Lo que más se repite en los cinco:

| Tema | Lo que devolvieron | Dónde se atiende en Hugo |
|---|---|---|
| Problema | Magnitud escrita como meta, sin comparar con la media territorial o nacional. Problema dicho como la falta de la solución | Validador |
| Objetivo | Indicador que mide lo entregado y no el cambio. En Córdoba se cerró con docentes que apropian las TIC, 90 % | Modelo, coherencia y validador |
| Participantes | Sin intereses ni contribución (Eje y Santa Rosa) | Modelo y coherencia |
| Seguimiento | Indicador de gestión que repite la longitud de la vía en vez de contar informes (San Rafael) | Instrucciones de Hugo |
| Riesgos | Matriz ausente o sin riesgos propios, como el dólar o el cierre de sedes | Modelo y coherencia |
| Presupuesto | Gravamen contado dos veces, transporte duplicado, contingente por encima del 10 %, un presupuesto distinto en cada anexo | Alertas del presupuesto, salvo el transporte y los anexos distintos |
| Precios | Cotizaciones vencidas o sin todas las características, salario mínimo de otro año | Pendiente |
| Cantidades | Sin decir cómo se calculó la cantidad por sede | Validador |
| Cronograma | Sin preparación, fiducia, interventoría o cierre. Contratación en seis semanas | Validador, salvo los plazos poco realistas |
| Sostenibilidad | Certificado sin fuente de recursos permanente | Validador |
| Respuesta | No dice en qué documento y página quedó la corrección | Pendiente |

Tres reglas que parecían claras no se programaron, porque una MGA aprobada las contradice: que el
déficit baje a cero con el proyecto, que dos bienes no repitan la misma demanda y que el gravamen
nunca vaya como actividad.

## Qué trae cada MGA, campo por campo

Leídas completas las cinco, salvo parte del estudio de necesidades y de la cadena de valor del Eje.

| Campo | Lo que traen |
|---|---|
| Participantes | De 6 a 12, siempre con interés y contribución: ART, DNP, ministerio, municipio, departamento, contribuyente y comunidad. San Rafael nombra al contribuyente real después de una observación |
| Indicador del objetivo general | En las cinco, con meta, tipo de fuente y fuente de verificación. El Eje trae nueve |
| Indicador de gestión | 9900G054 informes de interventoría realizados (Córdoba, 8). 1100G073 informes de seguimiento de las interventorías (San Rafael, 10). 0600G136 informes de interventoría revisados (Segovia, 8). 9900G019 convenios suscritos (Santa Rosa, 1). 0700G042 y 0700G028 (Eje) |
| Riesgos | En los tres niveles: objetivo general, producto y actividad |
| Supuestos | Uno por riesgo y redactado en positivo en Córdoba, Santa Rosa y San Rafael. El Eje y Segovia copiaron la mitigación, y esa práctica no se imita |
| Población | Las características suman la población objetivo en cada clasificación |
| Localización | Análisis técnico, factores de la lista cerrada y coordenadas por sitio, en grados o en MAGNA-SIRGAS origen nacional |
| Evaluación | Costos evitados a las familias o en vehículos. RPC de 0,80, y 0,77 en maquinaria |

El modelo solo recibe coordenadas en grados decimales. Las que vengan en MAGNA-SIRGAS hay que
convertirlas antes.

**Errores que llegaron a la versión final.** Muestran qué conviene comprobar en código:

- El problema central del Eje dice Pensilvania donde el resto del documento dice Palestina.
- La latitud de Segovia es 715,1798812. Una sede de Córdoba tiene longitud -71,95, dentro del
  rango de Colombia pero lejos de Córdoba: la comprobación actual no la detecta.
- San Rafael usa 354.600 y 365.400 vehículos para el mismo beneficio.
- Segovia da 25, 42, 67 y 72 niños según la sección, y escribe la magnitud como meta.

## Pruebas de Hugo

El 23 de diciembre se probó en local con un proyecto inventado: un modelo MGA anterior, sin los campos
nuevos y sin expediente. Los datos de prueba se borraron.

- **Panel, en el navegador.** Abre un modelo anterior sin errores y guarda los campos nuevos. El aviso
  de error salía fuera de la pantalla y ahora queda fijo.
- **Qwen, desde el chat de la app.** Tres turnos, con el guardado incluido.
- **DeepSeek V4.1 en DeepInfra, sin pasar por la app.** 40 corridas del agente, sin guardar. Con el
  pedido detallado tardó de 13 a 21 segundos, y con «Resuelve lo que marca la coherencia», de 28 a 47.

| Lo que hizo Hugo | Modelo | Qué se cambió |
|---|---|---|
| Dio por completos los participantes con solo el contribuyente | Qwen | La coherencia nombra los que faltan |
| Escribió «Agencia Renovatoria de Territorios» | Qwen | Los nombres oficiales van en la observación y en las instrucciones |
| Atribuyó compromisos sin fuente: asumir sobrecostos, poner contrapartida | DeepSeek | Los deja por confirmar, y la coherencia lo avisa. No se repitió en 21 corridas |
| Marcó factores de localización sin sustento | DeepSeek | Solo los que algo del proyecto muestra |
| Usó como código de gestión el 000000531, que en la biblioteca es de una actividad de otro catálogo | DeepSeek | Se rechaza lo que no tenga la forma 9900G054 |
| Copió los ids con corchetes y la operación falló | DeepSeek | Se quitan antes de aplicar |

**El papel de cada entidad** cambiaba entre corridas. Quedó fijo en código, con la MGA del Eje Cafetero
como base y las otras para completar, porque al Eje le observaron que no decía las funciones de cada
entidad. Las MGA no coinciden en dos puntos:

- **Quién formula o presenta.** El contribuyente en San Rafael, y el municipio formula en Segovia y Santa
  Rosa. El texto fijo no lo dice.
- **Quién da la viabilidad.** El DNP en Santa Rosa, y la entidad del sector en San Rafael y Segovia. El
  texto fijo sigue a las dos últimas.

En las siete corridas finales los seis participantes salieron con su texto fijo. Quedan dos límites: un
modelo que ya tiene participantes no cambia hasta que se le pida a Hugo, y la plantilla de Excel llenada
sin modelo MGA todavía la redacta Hugo.

**Cómo repetirla.** Sembrar en la base local un proyecto en Formulación con el modelo de
`test/fixtures/modelo-mga.ts` sin los campos nuevos, y borrarlo al terminar. Después se arma el turno
como en `scripts/evaluar-chat.ts`, con dos diferencias: se guarda el registro de ediciones para leer
`ediciones.modelo(proyectoId)` y revisarlo con `revisarCoherencia`, y se pasa un autor a
`herramientasProyecto` para que lo dicho por el equipo quede confirmado. `pnpm eval:chat` solo califica
el texto de la respuesta y no ve cómo quedó el modelo. Para usar DeepSeek sin cambiar `.env.local`, el
proveedor va después de `con-entorno.ts`, que pisa las variables anteriores:

```bash
tsx scripts/con-entorno.ts .env.local no-produccion env IA_PROVEEDOR=deepinfra tsx --conditions=react-server <script>
```

El script de esta prueba no quedó en el repositorio. Si se va a repetir, conviene agregarlo como un
eval del modelo MGA.

### Presupuesto con AIU y cotizaciones

El 27 de diciembre, en local con Qwen4 35B. El código cambió entre rondas a partir de cada falla, así que las
corridas no son repeticiones del mismo código.

| Proyecto | Última ronda | Contra el documento |
|---|---|---|
| San Rafael | AIU de $5.692.699.277, 24 ítems de obra | Igual al del ingeniero |
| Segovia, corrida 1 | AIU de $420.746.412, 22 ítems de obra | Igual al del ingeniero |
| Segovia, corrida 2 | Sin AIU y sin el CDI de Campo Alegre | Mal. Avisó por el AIU, no por la sede |
| Santa Rosa, dos corridas | Tres equipos y $2.653.730.000 con IVA en ambas | Precios e IVA iguales a los de las tres ofertas |
| Córdoba, dos corridas | Aulas Amigas a $19.274.567 en ambas | Precio igual al aprobado, con costos de más |

En Córdoba el paquete aprobado cuesta $7.285.786.312. Una corrida sumó además software, transporte y una
formación, y la otra $1.058.400.000 de formación con el ITM. La primera avisó de la formación y del software. En
la segunda solo lo dijo Hugo en sus observaciones.

**Con DeepSeek V4.1 Flash en DeepInfra**, el mismo día, fueron 16 corridas por unos US$1,80. San Rafael, Santa Rosa y
Segovia quedan con los costos directos correctos. En Córdoba, el paquete sale bien y la formación repetida se quita o
queda con aviso. Las rondas, las fallas y cómo repetirlo están en
[Presupuesto con DeepSeek](../archivo/2026-12-presupuesto-con-deepseek.md).

Lo que falló en el camino y ahora atrapa el código, descrito en [Presupuesto](../producto/presupuesto.md):

| Falla de Hugo | Dónde |
|---|---|
| Puso un equipo de tres, y otra vez ninguno: quedó en $0 como listo | Santa Rosa |
| Descontó un IVA que el precio no traía, o lo descontó dos veces | Santa Rosa |
| Trajo el AIU y no marcó la obra, o lo dejó vacío | San Rafael, Segovia |
| Dio por completa una oferta sin software | Córdoba |
| Sumó un flete que el precio ya incluía | Córdoba |
| Citó un precio que no está en el documento, o no citó ninguno | Córdoba |

## Cómo retomar

Los expedientes separados están en `~/Desktop/proyectos/limpios`, fuera de Git. Lo pendiente de las pruebas está en
[Avance al 27 de diciembre](#avance-al-27-de-diciembre-de-2026). Lo que más separa la MGA de Hugo de la aprobada es
el producto del DNP. Después, en este orden:

1. **Papel de cada entidad.** Ya está fijo en `src/features/mga/domain/participantes.ts`. Falta que Paula
   revise los seis textos.
2. **Excel de la MGA y documento técnico con un proyecto real.** Los campos nuevos solo están
   cubiertos por pruebas automáticas. Generar los dos y revisar las hojas Objetivos, Localización,
   Análisis técnico y Participantes contra el modelo. Tampoco se ha corrido el validador con las
   preguntas del evaluador.
3. **Vigencia de las cotizaciones.** Guardar hasta cuándo vale cada oferta y avisar si vence antes de
   radicar.
4. **Una cifra en varios anexos.** Entrega 2 del [plan](#plan-de-entrega). Es la de mayor efecto y la
   más grande. El caso para empezar es el de 25 y 30 niños de Segovia.
5. **Catálogo de indicadores de gestión.** Cargarlo a la base desde el documento de la biblioteca para
   comprobar que el código existe y que Hugo lo pueda buscar.
6. **Respuesta a observaciones punto por punto**, con el documento y la página de cada corrección.
   Entrega 5 del plan.

También faltan las dudas para Paula de [Qué subir a la biblioteca](#qué-subir-a-la-biblioteca), y subir
esos documentos.

## Qué subir a la biblioteca

De cada proyecto, dos o tres documentos. Los cinco expedientes suman 617 archivos y 1,2 GB.

| Documento | Categoría |
|---|---|
| MGA final y último documento técnico del Eje, que formuló Aliados Oxi | Proyectos de Aliados Oxi |
| MGA final y último documento técnico de los otros cuatro | Proyectos aprobados |
| Conceptos de los ministerios y el DNP, con la respuesta del formulador | Observaciones de evaluadores |

- **Lo que no se sube:** planos, cotizaciones, versiones anteriores, cédulas y tarjetas
  profesionales. Antes de subir un documento se revisa si trae datos personales.
- **Quién los lee:** se dejan sin otros agentes marcados, para que no copien cifras de otro proyecto.
  Lo que enseñan llega por **Aprender de este proyecto**, con aprobación del equipo
  (ver [Criterios por línea](../producto/criterios.md)).
- **Escaneados:** algunos conceptos de Santa Rosa no tienen texto en el PDF. La tercera ronda también
  está en Excel, que se lee mejor.

**Por confirmar con Paula**

- Si los cuatro proyectos externos quedaron aprobados. Solo Córdoba trae fichas con resultado viable.
  Las últimas fichas de San Rafael, Segovia y Santa Rosa dicen no viable, aunque sus MGA son
  posteriores.
- La línea de inversión de Segovia: primera infancia no encaja con claridad en ninguna de las 14.

## Plan de entrega

Hugo ya dispone de [modelo MGA y evidencia](../producto/modelo-mga.md), [versiones del expediente](../producto/expediente.md), [criterios por línea](../producto/criterios.md) y [observaciones de radicación](../producto/requisitos.md). El armado inicial propone un sitio por municipio y un producto por componente. Segovia y Santa Rosa muestran dónde hace falta revisar esas propuestas. La preparación empieza vacía y ofrece un punto claro para incorporar supuestos con fuente.

| Orden | Entrega y responsable propuesto | Prueba de aceptación |
|---|---|---|
| 1. Referencia | Formulación y calidad preparan extractos anonimizados de Córdoba y Segovia. Registran página o celda, resultado esperado y qué duda sigue abierta. | Con los documentos en distinto orden se obtiene la misma respuesta. Se conserva la diferencia de Campo Alegre sin marcar como error que 373 y 72 sean distintos. |
| 2. Versiones y cifras | Ingeniería amplía el panel Cifras por revisar. Agrupa por BPIN, tipo de anexo y ronda. Muestra fuentes coincidentes, discrepancias y soporte pendiente. | Un duplicado no cuenta como segunda confirmación. Al retirar el corregido de Segovia, Hugo señala el presupuesto faltante o discrepante. Con ambos libros explica la diferencia de $89.780.166. |
| 3. Formulación guiada | Producto y formuladores revisan la relación entre causa, objetivo, producto, indicador, sitio y actividades antes de redactar. Hugo propone vínculos con evidencia y deja pendientes los ambiguos. | Dos CDI en un municipio, un servicio con tres máquinas, dos productos de 378 con unidades distintas y dos tramos discontinuos de una vía. |
| 4. Costos y beneficios | Ingeniería conecta presupuesto, cronograma y evaluación económica con los supuestos citados. Contrasta el texto del técnico y las tablas de la MGA contra el cálculo. | Detecta las dos diferencias de San Rafael, reproduce el alquiler evitado y distingue IVA incluido de IVA adicional. Una cotización vencida genera una revisión aunque conserve el precio. |
| 5. Subsanación y aprendizaje | El revisor enlaza cada observación con la versión anterior, respuesta, soporte actualizado y resultado de la entidad. Desde la biblioteca propone criterios por línea para aprobación humana. | Se puede reconstruir el cambio de 24 a 12 meses y el precio del diplomado. Una renovación informada sin anexos queda pendiente de verificación. Ningún criterio aprendido modifica por sí solo un requisito. |

### Cómo funcionaría la revisión

1. **Al cargar documentos**, Hugo extrae candidatos con archivo, versión, página o celda, fragmento, concepto, unidad, sede o tramo, periodo y población de referencia. Distingue oferta, presupuesto, ejecución y beneficio. Usa el contenido para proponer la ronda. Si dos versiones plausibles compiten, pide escoger y registra el motivo.
2. **Al comparar**, el código normaliza moneda, unidades y redondeo declarado. Calcula subtotales, cantidades y vigencias con precisión original. Hugo explica diferencias y solicita el soporte específico. Una cifra repetida en un contexto distinto no basta como evidencia.
3. **Al corregir**, una persona confirma el dato y ve las salidas afectadas. Por ejemplo, cambiar los meses de conectividad obliga a revisar cotización, presupuesto, cronograma, cadena y técnico. Se vuelven a comprobar las salidas afectadas y se conserva la versión anterior. La extracción larga y la revisión con IA se ejecutan en Inngest.
4. **Al responder**, se aprovecha la foto del modelo que ya toma radicación. Se separan respuesta enviada, ajuste verificado internamente y pronunciamiento externo. Una nueva ronda se vincula a la anterior sin sobrescribirla.

### Cómo medir el avance

Aplicar el [plan de calidad de agentes](2026-12-calidad-agentes-proyectos.md) con cinco pares de casos. Cada variante cambia solo una condición. Conservar los originales fuera de Git y usar datos sintéticos para las pruebas repetibles.

| Caso | Variante | Resultado esperado |
|---|---|---|
| Eje | El cronograma vigente conserva 24 meses | Señalar el cronograma y citar el acuerdo de 12 meses. Si solo aparece en un histórico, mostrar el antecedente. |
| Córdoba | Cambiar el unitario manteniendo fijo el subtotal | Localizar la partida y calcular el desfase aunque el total impreso cuadre. |
| Santa Rosa | Retirar una renovación de oferta | Identificar qué oferta queda sin vigencia demostrada y mantener el monto como dato independiente. |
| San Rafael | Reemplazar dos tramos por el intervalo continuo | Detectar 170 m adicionales y señalar las cantidades y beneficios que dependen de la longitud. |
| Segovia | Aportar un certificado que distinga matrícula de cupos intervenidos | Conservar ambos valores con su alcance y revisar qué universo sustenta el beneficio. |

Medir primero el comportamiento actual y repetir después con el mismo modelo y los mismos documentos, tres veces por caso con IA. Como meta inicial, exigir los cinco cálculos deterministas correctos, las cinco variantes identificadas con fuente en cada corrida y cero correcciones silenciosas o declaraciones de aceptación sin soporte. Registrar por separado falsas alarmas, omisiones, costo y tiempo. Son metas propuestas, aún sin medición. Reservar el expediente propio de conectividad para comprobar transferencia con revisión del equipo antes de ampliar el uso.
