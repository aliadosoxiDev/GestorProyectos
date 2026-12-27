# Presupuesto y cronograma en Estructuración

Hugo arma el presupuesto y el cronograma del proyecto en Estructuración, después del expediente y
antes de la evaluación. El comportamiento vigente está en [Presupuesto](../producto/presupuesto.md). Antes nadie los armaba: Ideación los deja fuera a propósito porque necesitan
costos o estudios (`features/formatos/domain/catalogo.ts`), la evaluación los exige en los requisitos
`presupuesto` y `mga` (`features/requisitos/domain/documentos.ts`) y Formulación los deja *por confirmar*
en los capítulos `presupuesto` y `cronograma` (`features/formulacion/domain/capitulos.ts`).

## Por qué en Estructuración

- Es la etapa en que el proyecto aterriza costos, estudios y tiempos. Ideación solo da un orden de
  magnitud (`costoEstimado` de la ficha).
- Si se arman antes de evaluar, la evaluación los ve y la revisión humana aprueba un expediente
  completo.
- Formulación los toma como fuente y no los inventa: el total y la duración del documento técnico
  salen de ahí.

La página queda en cuatro pasos: Expediente, **Presupuesto y cronograma**, Evaluación y Revisión.

## De dónde salen las cifras

El equipo a veces recibe las cantidades y los precios (del contribuyente, la entidad territorial o
un estructurador) y a veces los calcula. Hugo cubre los dos casos y cada partida guarda su origen:

| Origen | Qué es | Cómo se muestra |
|---|---|---|
| `expediente` | Sale de un documento: cotización, APU, estudios y diseños, certificado de precios unitarios, presupuesto recibido | Con el documento y la fila o página |
| `equipo` | Una persona la escribió o la corrigió | Con quién y cuándo |
| `calculado` | Hugo la estimó porque nadie la trae | Con la fuente (página de precios, lista oficial, acuerdo marco) y la fecha de consulta |
| `estimado` | El equipo le pidió a Hugo en el hilo llenar un vacío con un estimado | En ámbar, con la base del estimado. Por confirmar: bloquea pasar a Formulación y el certificado (ver [Agentes de fase](../producto/agentes-de-fase.md)) |

Reglas:

1. **Lo recibido manda.** Si el expediente trae un presupuesto completo, Hugo lo pasa a la
   plantilla, revisa la aritmética y la estructura de costos y no recalcula nada.
2. **Hugo completa lo que falta.** Las cantidades salen de los estudios y diseños si los hay. Si
   no, de los productos de la ficha (sedes, unidades de dotación, metros), marcadas como
   estimadas. Los precios que faltan los busca con la búsqueda web de Hugo y los cita.
3. **Los ejemplos de la biblioteca dan la forma, no los precios.** El ejemplo de presupuesto es de
   otro proyecto y otra región, como ya rige en Formulación.
4. **Rehacer no pisa al equipo.** Al volver a armar (p. ej. después de subir una cotización), una
   partida `calculado` se reemplaza si ahora hay soporte, pero una partida `equipo` no se toca.
5. **El código hace las cuentas.** El modelo propone partidas (componente, ítem, unidad, cantidad,
   valor unitario, IVA, flete, origen y fuente). El código calcula subtotales, totales por
   componente, la estructura de costos y el total, y en el Excel escribe fórmulas, no valores.

## Presupuesto

- **Componentes** desde los productos de la alternativa de la ficha, para que el presupuesto, la
  cadena de valor de la MGA y el documento técnico usen los mismos nombres.
- **Estructura de la plantilla** (`15. Plantilla Presupuesto.xlsx`): componentes con sus ítems
  (valor total = (valor unitario + IVA del 19 %) × cantidad + flete), y costos transversales:
  gerencia, pólizas, encargo fiduciario, interventoría y rubro contingente. Al final, el 4 por mil
  de gastos financieros sobre el subtotal general.
- **Estructura de costos de los Anexos 13 (Fiducia) y 23 (Convenio)**: gerencia e interventoría se
  costean con su equipo de trabajo (dedicación, valor mensual, meses, factor multiplicador,
  logísticos, administración y utilidad), no como porcentaje del proyecto. El contingente es como
  máximo el 10 % de los costos directos. En Fiducia, gerencia, interventoría y fiducia son
  obligatorias. En Convenio, la gerencia y la interventoría solo si la entidad las pide, y la
  fiducia solo si hay interventoría.
- **Según la fase.** En prefactibilidad lo que se presupuesta son los estudios y diseños que faltan
  para estructurar el proyecto (`features/catalogos/fases.ts`), con precios estimados. En
  factibilidad es el proyecto completo, por ítem, con precios unitarios con soporte.
- **Certificado de precios unitarios.** Con precios `calculado`, Hugo llena también el modelo de
  certificado de la secretaría de planeación con esos precios, para que la entidad los avale.
- **Alertas** que calcula el código: total fuera del rango de `costoEstimado` (con 20 % de
  holgura), partidas sin precio o sin cantidad, reglas de los anexos y, en factibilidad, precios
  `calculado` o cantidades estimadas sin soporte.

## Cronograma

- Las cinco secciones de la plantilla (preparación, gerencia, interventoría, ejecución y cierre),
  con sus actividades fijas, y las actividades propias del proyecto en ejecución, enlazadas a un
  componente del presupuesto: cada componente tiene al menos una.
- Por semanas desde la semana 1 del mes 0 y con responsable, como la plantilla de la biblioteca,
  que llega hasta el mes 15.
- Los meses que se pagan de gerencia, interventoría y fiducia no pasan de lo que duran en el
  cronograma.
- La duración total sale de aquí y Formulación la usa tal cual.
- Si el expediente trae un cronograma, manda, igual que con el presupuesto.

## Diseño

1. **Datos estructurados como fuente de verdad**, no el Excel: la tabla `presupuestos`, una fila
   por proyecto con el presupuesto y el cronograma en `jsonb` (tipos en `db/schema/presupuestos.ts`).
   Solo guarda insumos, los valores los calcula `features/presupuesto/domain/calculo.ts`. Cada guardado
   sube `version` y no se guarda si alguien guardó después de leer, así una corrida de Hugo y una
   edición del equipo no se pisan. Los Excel y el certificado se generan desde ahí al
   descargarlos, así llevan lo último que corrigió el equipo. No entran al expediente: Hugo lee el
   expediente para armar el presupuesto y tomaría sus propias cifras como recibidas.
2. **Función de Inngest `armar-presupuesto`**, por pasos: extraer lo que trae el expediente,
   completar cantidades, buscar precios que faltan, armar el cronograma, calcular y escribir los
   Excel desde las plantillas con `features/formatos/server/xlsx.ts`.
3. **Edición en la página**: tabla con el origen de cada partida, editar cantidad o precio (pasa a
   `equipo`), alertas y botón *Volver a armar*. Más adelante, el hilo del agente de Estructuración
   la edita por herramientas (ver [Agentes de fase con hilos](2026-12-agentes-de-fase-con-hilos.md)).
4. **Evaluación**: el evaluador sabe qué partidas son `calculado` sin soporte. Un presupuesto con
   precios sin cotización ni certificado cumple a medias el requisito `presupuesto`.
5. **Formulación**: los capítulos `presupuesto` y `cronograma` se arman desde los datos, y el
   validador revisa que el total y la duración del documento coincidan.

## Pasos

1. Hecho: esquema, cálculo con las fórmulas de la plantilla (`features/presupuesto/domain/calculo.ts`),
   alertas (`alertas.ts`), resumen del cronograma (`cronograma.ts`), lectura del rango de costo de
   la ficha (`rango-costo.ts`) y la regla de conservar lo que escribió el equipo al volver a armar
   (`conservar-ediciones.ts`), con tests.
2. Hecho: agente presupuestador (función de Inngest `armar-presupuesto`, acción `armarPresupuesto`).
   Un paso lee la biblioteca (norma de la modalidad, Anexos 13 o 23, plantilla, ejemplo y
   certificado de precios), el expediente y la ficha, y propone las partidas con la referencia de
   cada cifra (`propuesta.ts`). El código pone ids, origen y fecha: una cifra cuenta como del
   expediente solo si su referencia nombra un documento del expediente (lo que cita la norma queda
   como de Hugo, con la cita), y en este paso los precios sin documento quedan vacíos. Después,
   por lotes de 15, Hugo busca en internet los que faltan, y solo entran los que citan una página
   que de verdad consultó. Si la página trae el IVA incluido, el código lo quita. Al volver a armar
   reutiliza los precios que ya había buscado y conserva lo del equipo, también el contingente,
   que ahora guarda su origen. Las observaciones de Hugo y los documentos que no cupieron quedan
   en la fila. Pendiente para el paso 4: hoy un guardado del equipo deja el estado en `listo`
   aunque Hugo siga armando.
3. Hecho: cronograma en la misma función, en un paso que corre a la par de la búsqueda de precios
   y reutiliza del caché la biblioteca y el expediente de la llamada del presupuesto. El modelo da
   mes, semana y duración de cada actividad con la plantilla y los componentes del presupuesto
   (`propuesta-cronograma.ts`). El código calcula la semana de inicio, solo enlaza componentes que
   existen, alarga hasta el cierre el contrato de gerencia y el acompañamiento de la interventoría
   (como en la plantilla), conserva las actividades que editó el equipo y llena los meses de
   gerencia, interventoría y fiducia con lo que duran en el cronograma. El presupuesto los deja
   vacíos salvo que el expediente los fije, para que cuadren por construcción.
4. Hecho: paso 2 de Estructuración, entre el expediente y la evaluación (`components/panel-presupuesto.tsx`).
   Muestra el total, los costos directos y transversales y la duración, las alertas, lo que Hugo le
   dejó al equipo, la tabla con el origen de cada cifra, los equipos de gerencia e interventoría,
   los otros costos y el cronograma por meses. Las cifras se corrigen con un clic (`edicion.ts`,
   acción `editarPresupuesto`) y quedan como del equipo, igual que el IVA de un ítem y los ítems
   que el equipo agrega. Los que quita quedan en `quitadas`: Hugo los recibe para no proponerlos y
   el código los filtra por id o por concepto dentro de su componente, sin tocar nunca un ítem que
   el equipo corrigió. Un guardado del equipo ya no cambia el estado mientras Hugo arma. La acción
   deja el presupuesto en `armando` antes de pedírselo a Hugo, así la página lo muestra de una vez
   y un segundo clic no encola otra corrida. Una corrida dura como mucho 30 minutos, y una que
   sigue en `armando` después de eso se muestra como fallida y se puede volver a armar
   (`estado.ts`). Pendiente: cambiar el nombre o la unidad de un ítem, agregar o quitar
   componentes y mover actividades del cronograma.
5. Hecho: descargas del paso (`server/generar-archivo.ts`, ruta
   `/api/proyectos/[id]/presupuesto/[archivo]`). El presupuesto y el cronograma rehacen las hojas
   de las plantillas copiando sus filas con sus estilos (`server/hoja-xlsx.ts`), porque tienen
   tantas filas como ítems o actividades. El presupuesto lleva las fórmulas de la plantilla, cada
   una con el valor de `calculo.ts` guardado, y las hojas Gerencia e Interventoría. El cronograma
   agrega meses si pasa de 16. El certificado cambia la secretaría, el proyecto y el lugar, deja la
   fecha para la firma y agrega la tabla de los precios que tienen valor, también los del
   personal. Los tests evalúan cada fórmula del libro contra el cálculo.
6. Hecho: evaluación y formulación leen el presupuesto y el cronograma con el mismo texto
   (`texto-agentes.ts`): las cifras de `calculo.ts`, el origen de cada una, las alertas y el
   cronograma por etapas. El evaluador los toma como el entregable de presupuesto y los cita
   como "Presupuesto de Estructuración". Un precio que calculó Hugo, aunque cite una página,
   deja el requisito en parcial hasta que lo respalde una cotización, un estudio de mercado o el
   certificado. El texto entra a la huella, así que corregir una cifra habilita volver a evaluar.
   En Formulación el código pone las tablas de los capítulos `presupuesto` y `cronograma` y la
   duración (`features/formulacion/presupuesto.ts`), con los valores incompletos por confirmar,
   y el validador revisa que el texto no diga otro total ni otra duración. No se probó con el
   modelo: el proyecto de prueba no tiene expediente.

## Por decidir

- Los porcentajes de la estructura de costos cuando el manual de la modalidad no los fija.
- Si un precio `calculado` puede ir a radicación o siempre necesita cotización o certificado.
- Si pasar a evaluación exige un presupuesto sin partidas pendientes o solo lo advierte.
- Por qué el equipo cotiza la dotación en la región del departamento y no en la Nacional, si el ministerio
  lo exige y si las estampillas del 8,5 % aplican en Obras por Impuestos.
- Qué ítem del acuerdo marco sirve para guardar portátiles. El equipo usó el 160 y el 152, y el catálogo no
  tiene un gabinete de carga.

## Pendiente de la reunión del 21 de diciembre

La dotación ya se cotiza con la cuenta del simulador (ver
[Precios de acuerdos marco](../referencia/precios-acuerdos-marco.md#en-el-presupuesto)) y el contingente se
sustenta con la [matriz de riesgos](../producto/riesgos-del-contingente.md) del Anexo 7. Falta:

1. Viáticos y desplazamientos de gerencia e interventoría a todos los municipios. El campo existe, pero Hugo
   no busca ni calcula el valor. Sin una tarifa con fuente, queda por confirmar.
2. Que el equipo elija la región del simulador en cada proyecto y se respete al volver a armar.
