# Investigación, evidencias y precios en Hugo

Registro de la sesión del 13 de diciembre de 2026. Para consultar el comportamiento vigente,
ver el [README del proyecto](../../README.md), [Ideación](../producto/ideacion.md) y
[El expediente en el contexto del modelo](../arquitectura/expediente-en-el-contexto.md).

## Objetivo y alcance

El equipo quería que Hugo encontrara antecedentes de inversión en Colombia, recuperara cifras
de documentos extensos y permitiera revisar de dónde salía cada dato. Se adaptaron ideas y
algoritmos de Licitarus sin conectar las bases de datos ni depender de su despliegue.

| Cambio | Resultado |
|---|---|
| Base, `32b4cf5` | Lectura por página o frase, consultas de Datos Abiertos, cotejo de citas y SearXNG de respaldo para Tavily |
| Fase 1, `b5d8108` | Columnas de PDF por coordenadas, identificadores de evidencia, comprobación de importes y consumo de Tavily |
| Fase 2, `a958697` | Nueve conjuntos de datos y catálogo local de 2.711 clases UNSPSC |
| Fase 3, `df0c040` | Comparación de precios, índices nacionales del DANE y alertas presupuestales |
| Fase 4, en el commit de este registro | Recuperación por conceptos, lectura del expediente por tramos, contratos similares y diagnóstico de fuentes |

Entre las piezas de referencia se usaron `licitarus:lib/documents/texto-tabla-pdf.ts`,
`licitarus:lib/estructuracion/evidencia.ts`, `licitarus:lib/socrata.ts`,
`licitarus:lib/unspsc/catalogo.json`, `licitarus:lib/precios/parsers/` y
`licitarus:lib/secop/semantic-search.ts`. Se conservaron los proyectos de Obras por Impuestos
en las búsquedas del DNP porque son antecedentes relevantes para esta aplicación.

## Pruebas y decisiones

- **Documentos.** El plan de desarrollo de Mocoa pesaba 44,6 MB y excedía el límite general
  de 15 MB. Se admitieron hasta 48 MB para PDF de dominios gov.co. El lector procesó las
  249 páginas y separó filas numéricas en las páginas 122 y 123. Hubo errores de caracteres
  en un encabezado. La página original sigue siendo necesaria para interpretar las columnas.
  El PDF escaneado de la ART requirió OCR. La prueba se hizo con el OCR de pago apagado.
- **Evidencia.** Una URL encontrada puede servir para orientar la búsqueda. Para cotejar una
  cita de una lectura se comprueban URL, identificador y texto. Una coincidencia literal
  no demuestra la interpretación del modelo. Las fuentes nativas de Claude sin lectura
  se distinguen en el informe. Los totales de contratos y órdenes consultados mediante
  los conectores no se aceptan como precios unitarios.
- **Fuentes públicas.** SECOP I identifica Mocoa como San Miguel de Mocoa. Se probaron ambos
  nombres. Desde la localización del DNP se recuperó el BPIN `20200214000051`, su ficha y
  dos registros de ejecución. La consulta de contratos asociados no devolvió filas. Una
  respuesta vacía no prueba la inexistencia de contratos.
- **Mercado.** Se procesaron 415 observaciones mensuales. El IPC llegó a noviembre de 2026
  y los índices ICOCIV e ICOCED a octubre de 2026. Para actualizar se multiplica el precio
  por el índice de destino dividido por el de origen, sin extrapolar. Las observaciones
  muestran estimaciones y señalan atípicos desde cuatro precios. Se conserva la referencia
  original con el tratamiento de IVA del presupuesto.
- **Recuperación.** La consulta «pupitres de colegios» recuperó las páginas 54 y 79 de la
  sección de educación del Anexo 1. En SECOP II, buscar mobiliario escolar por sector
  también traía guías y computadores. Tras exigir coincidencia de bien y sector, se
  descartaron los 11 registros de la muestra de Putumayo y se obtuvieron cuatro candidatos
  entre 40 registros nacionales. Son muestras de 2025. La revisión de comparabilidad
  técnica sigue a cargo del equipo.

## Cómo repetir las comprobaciones

| Comando | Qué verifica |
|---|---|
| `pnpm quality` | Documentación, lint, tipos y pruebas. La fase 4 pasó 847 pruebas en 117 archivos |
| `pnpm fuentes:verificar` | Campos y fecha de actualización reportada para los nueve conjuntos públicos. Todos respondieron durante la sesión |
| `node --env-file=.env.local --conditions=react-server --import tsx scripts/evaluar-busqueda.ts` | Compara consultas de matrícula, contratación y territorio. Puede consumir créditos de Tavily |
| `pnpm indices:actualizar 2026-11 2026-10` | Regenera las series del corte de esta sesión. Escribe en `contenido/indices-dane.json` después de validar los anexos |

## Límites y trabajo pendiente

La búsqueda local usa palabras y grupos de conceptos. El reordenamiento por similitud
coseno se probó con vectores simulados. Activar un proveedor real implica enviarle la consulta
y hasta 24 fragmentos, que pueden incluir contenido privado. Antes de habilitarlo hay que
elegir un servicio autorizado y evaluar calidad, latencia y costo con preguntas representativas.

No se creó un índice persistente con pgvector ni una sincronización incremental con Inngest.
La huella comprueba si el texto cambió, sin determinar cuál de dos documentos tiene vigencia
jurídica. Quedan por evaluar el índice persistente, la actualización programada de fuentes
y el flujo integral con cada modelo. No hubo migraciones ni despliegue durante la sesión.
