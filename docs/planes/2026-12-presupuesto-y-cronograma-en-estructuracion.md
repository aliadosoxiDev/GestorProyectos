# Presupuesto y cronograma en Estructuración

Hugo arma el presupuesto y el cronograma del proyecto en Estructuración, después del expediente y
antes de la evaluación. Hoy nadie los arma: Ideación los deja fuera a propósito porque necesitan
costos o estudios (`features/formatos/catalogo.ts`), la evaluación los exige en los requisitos
`presupuesto` y `mga` (`features/requisitos/documentos.ts`) y Formulación los deja *por confirmar*
en los capítulos `presupuesto` y `cronograma` (`features/formulacion/capitulos.ts`).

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
- **Estructura de costos** de la modalidad: gerencia, interventoría, imprevistos, pólizas, fiducia
  según la opción. En factibilidad de OxI tradicional sigue el Anexo 13 (Fiducia) o el Anexo 23
  (Convenio).
- **Según la fase.** En prefactibilidad basta un presupuesto por componente con precios estimados.
  En factibilidad va por ítem, con precios unitarios y estructura de costos completa.
- **Certificado de precios unitarios.** Con precios `calculado`, Hugo llena también el modelo de
  certificado de la secretaría de planeación con esos precios, para que la entidad los avale.
- **Alertas** que calcula el código: total fuera del rango de `costoEstimado`, partidas sin precio,
  porcentajes de la estructura fuera de lo que fija el manual de la modalidad.

## Cronograma

- Actividades por etapa (preoperativa, ejecución, cierre) a partir de los componentes del
  presupuesto: cada componente tiene al menos una actividad.
- Por semanas y con responsable, como la plantilla de la biblioteca.
- La duración total sale de aquí y Formulación la usa tal cual.
- Si el expediente trae un cronograma, manda, igual que con el presupuesto.

## Diseño

1. **Datos estructurados como fuente de verdad**, no el Excel: tablas de presupuesto (versión,
   partidas con origen y fuente, estructura de costos) y de cronograma (actividades con semana de
   inicio, duración y responsable). El Excel se genera desde ahí y entra al expediente como los
   formatos llenados.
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

1. Esquema, cálculo en código y tests (sumas, estructura de costos, alertas).
2. Agente presupuestador con extracción desde el expediente y búsqueda de precios.
3. Cronograma.
4. Paso nuevo en la página de Estructuración con la tabla editable.
5. Excel desde las plantillas y certificado de precios unitarios.
6. Conectar evaluación y formulación.

## Por decidir

- Los porcentajes de la estructura de costos cuando el manual de la modalidad no los fija.
- Si un precio `calculado` puede ir a radicación o siempre necesita cotización o certificado.
- Si pasar a evaluación exige un presupuesto sin partidas pendientes o solo lo advierte.
