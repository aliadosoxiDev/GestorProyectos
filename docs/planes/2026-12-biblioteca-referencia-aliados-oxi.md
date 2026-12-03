# Biblioteca de referencia con los formatos de Aliados Oxi

Hoy la experiencia de Aliados Oxi llega a la IA por un solo camino: el catálogo de requisitos
(`data/requisitos/oxi_reconstruccion.json` y `data/requisitos/oxi_tradicional.json`), armado a mano
desde el Manual Operativo OXI-R, el Decreto 1389 y el Anexo 10. Las plantillas, los ejemplos y la
normativa completa no los usa ningún agente. Si alguien los sube al expediente para que la IA
"los sepa", ocupan contexto en cada llamada y se mezclan con los documentos del proyecto
evaluado.

Este plan propone una biblioteca de referencia separada del expediente: el texto se extrae una
vez, se versiona y cada agente recibe solo la parte que le sirve.

## Inventario medido

Carpeta "1. Formatos Obras por Impuestos MGA" (27 archivos), leída con
`src/lib/ai/partes-documento.ts`. Tokens estimados con 3 caracteres por token.

| Grupo | Archivos | Tokens |
|---|---|---|
| Normativa | Requisitos generales y específicos para la viabilidad (271 págs.), Manual Operativo OXI-R (46 págs.), Decreto 1389 (17 págs.), Guía de vinculación a la plataforma | 304.000 |
| Listas de verificación | Lista de requisitos habilitantes en factibilidad (Anexo 10), Check List MGA, Matriz de riesgos, Tabla de contenido de formatos | 11.400 |
| Plantillas | Requerimientos MGA, Documento Técnico, Cronograma, Presupuesto, Carta de presentación, Estructura de costos, 7 certificados modelo, Encuesta y cuadros diagnósticos | 33.600 |
| Ejemplos | Documento Técnico, Cronograma, Presupuesto, Diagnóstico de dotación de una IE | 86.100 |

El documento de requisitos generales y específicos ocupa 239.000 tokens solo. Probablemente es el
Anexo 1 que citan OXIR-20 y ORD-15 (por confirmar con Aliados Oxi). Casi todo es requisitos
sectoriales por ministerio, y un proyecto usa uno solo.

## Propuesta

1. **Fuentes en Storage, texto en el repositorio.** Los originales van a un bucket privado. Un
   script (`pnpm referencia:extraer`) los pasa a Markdown con los mismos lectores del expediente y
   guarda el resultado en `data/referencia/`, con metadatos por archivo: tipo (normativa,
   plantilla, ejemplo, lista), modalidad, sector, versión (p. ej. "ago. 2026") y para qué agente
   sirve. El texto versionado deja ver en un diff qué cambió cuando llega una versión nueva.
2. **Partir la normativa por secciones.** El Anexo 1 se parte por sector (MinEducación,
   MinVivienda, etc.) y el Manual por numeral. Así se manda la sección de MinEducación a un
   proyecto de dotación educativa y no las 271 páginas.
3. **Qué recibe cada agente.**
   - Evaluador: secciones del Manual y del Decreto según la modalidad, más la sección sectorial
     del proyecto. Hoy evalúa OXIR-20 y ORD-15 sin saber qué exige el ministerio.
   - Formulador: plantilla y ejemplo del documento que redacta (Documento Técnico, Cronograma,
     Presupuesto, Requerimientos MGA).
   - Chat: un índice de la biblioteca y una herramienta `consultarReferencia(documento, seccion)`
     para leer bajo demanda. Así no carga la normativa en cada turno.
4. **Caché compartido.** La referencia va antes del expediente, con su propio punto de caché
   (`CACHE` en `src/lib/ai/models.ts`). Los proyectos de la misma modalidad y sector comparten
   ese prefijo.
5. **El presupuesto la cuenta.** `presupuestoExpediente()` resta los tokens de la referencia
   antes de repartir el expediente.

## Estado

**Pasos 1 y 2 hechos.** `pnpm referencia:extraer "<carpeta>"` lee el manifiesto escrito a mano
(`data/referencia/fuentes.json`: tipo, versión, para qué agente sirve y una descripción) y
regenera `data/referencia/textos/` e `indice.json`, con el hash de cada original y los tokens
estimados. Falla si la carpeta trae un archivo que el manifiesto no describe, o al revés, para
que una versión nueva no entre sin revisar. La lógica pura está en `scripts/referencia.ts`, con
sus pruebas.

- El Anexo 1 se parte en 15 secciones: portada y las 14 líneas de inversión, con los títulos de
  su tabla de contenido y una marca de página al inicio de cada una. Educación pública ocupa
  66.000 tokens y las demás entre 2.000 y 34.000, frente a 239.000 del anexo completo.
- El Manual (44.000 tokens) y el Decreto (16.000) van completos. Partir el Manual por numeral
  queda para cuando un agente necesite solo una parte.
- Los originales no se versionan ni se suben a Storage todavía: el script los lee de una carpeta
  local y el índice guarda su SHA-256 para saber de qué versión salió cada texto.
- El Decreto 1389 es un PDF escaneado con OCR: algunas palabras salen con ruido.
- Los tres ejemplos (documento técnico, cronograma y presupuesto) son de un proyecto real de
  dotación educativa en el Eje Cafetero. Entran completos por decisión del equipo (el repositorio
  es privado), aunque el documento técnico trae nombres, correos y teléfonos de personas. Si el
  repositorio se abre o se comparte, hay que anonimizarlos o marcarlos con `incluir: false`.

Siguen los pasos 3 a 5: conectar cada agente con su parte de la biblioteca, con su punto de
caché y descontada del presupuesto.

## Preguntas abiertas

- ¿El documento de 271 páginas es el Anexo 1 del Manual? ¿Hay versión vigente más reciente?
- Faltan el Anexo 6 (lista OxI-R de factibilidad) y el Anexo 21 (versión Convenio). Al llegar
  entran a la biblioteca y se contrastan con el catálogo de requisitos.

Relación con otros planes: esto adelanta el "corpus normativo" que la fase 3 de
[Chat del expediente: siguientes fases](2026-12-chat-expediente-siguientes-fases.md) lista como
motivo para un RAG. Con secciones y una herramienta de lectura, no hace falta RAG para este
tamaño.
