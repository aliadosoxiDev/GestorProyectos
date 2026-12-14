# Chat del expediente: siguientes fases y qué reutilizar de otro proyecto

La fase 1 ya está implementada: un chat por proyecto que manda el expediente completo
al modelo con caché (ver [la decisión](../decisiones/2026-12-chat-en-route-handler.md)). Este plan
ordena lo que sigue y señala qué piezas de un proyecto de referencia sirven, que ya resolvió un chat sobre
pliegos de SECOP con documentos parecidos a los nuestros.

Regla para reutilizar: **portar, no copiar**. El proyecto de referencia usa AI SDK 6 y el cliente de Supabase
directo; aquí van AI SDK 7, Drizzle y la estructura por features. Se trae la lógica y sus pruebas,
y se adapta a `data/` y `server/`.

## Fase 2: texto extraído de cada documento

**Hecho.** Al registrar un documento, la función de Inngest `extraer-texto` extrae su texto con
`src/lib/documentos/extraer-texto.ts` (`mammoth`, SheetJS y `unpdf`) y lo guarda en `textos_documento`.
El chat y el evaluador lo leen de ahí con `entradasExpediente`
(`src/features/proyectos/server/textos-expediente.ts`), y solo descargan de Storage los PDF e
imágenes que van al modelo como archivo. Si el texto falta (documento anterior a este cambio, o la
función aún no termina) o lo produjo una versión vieja del extractor, se extrae en ese momento y
se guarda. Para volver a extraer todo después de mejorar un lector, se sube `VERSION_EXTRACCION`.

El presupuesto del expediente (`src/lib/ai/partes-documento.ts`) estima los tokens de cada
documento y, si no caben, los PDF más pesados pasan de archivo a texto extraído y luego el texto se
reparte con un tope parejo. Un PDF escaneado sigue yendo como archivo, porque no hay OCR.

Pendiente de esta fase: OCR de escaneados, comprimidos y el texto como base de un RAG si llega a
hacer falta.

Del proyecto de referencia (otro repositorio; sus rutas llevan el prefijo `referencia:` y son relativas a su raíz):

| Pieza | Archivo | Para qué |
|---|---|---|
| Extracción por tipo | `referencia:lib/documents/extract.ts` | PDF con `pdf-parse` (incluye el filtro de miles de warnings de pdfjs que tumbaban el proceso), DOCX con `mammoth`, XLSX |
| Excel con celdas combinadas | `referencia:lib/documents/extract-xlsx.ts` | Rellena merges, detecta secciones y subtablas. Los presupuestos y matrices MGA son ese tipo de hoja |
| Ecuaciones en Word | `referencia:lib/documents/docx-ecuaciones.ts` | Fórmulas de memorias de cálculo |
| ¿El texto sirve? | `referencia:lib/documents/texto-util.ts` | Decide si un PDF es escaneado y necesita OCR |
| OCR de respaldo | `referencia:lib/documents/ocr-claude.ts`, `ocr-pdf.ts` | Solo cuando el PDF no trae texto |
| Comprimidos | `extract-7z`, `extract-rar` (pruebas en `referencia:lib/documents/`) | Expedientes que llegan en .zip, .rar o .7z |
| Guardar el texto | `referencia:lib/documents/texto-extraido.ts` | Texto comprimido en un bucket privado y solo metadatos en Postgres |

## Fase 3: RAG, solo si aparece la necesidad

Se activa con alguno de estos casos: preguntas que cruzan proyectos, un corpus normativo (manuales
MGA, reglamentación de Obras por Impuestos) o expedientes que no caben en el contexto. Con Claude y
expedientes normales no hace falta: el piloto del proyecto de referencia
(`referencia:docs/decisiones/2026-10-06-piloto-rag-doc-directo-splash.md`) concluyó que el RAG es obligatorio
para documentos de más de 70.000 caracteres con modelos locales, no con Claude.

| Pieza | Archivo |
|---|---|
| Referencia completa del pipeline | `referencia:docs/rag-chunking-reference.md` |
| Troceado por títulos con ventana deslizante | `referencia:lib/secop/chunking.ts` |
| Cliente de Voyage con costos por modelo | `referencia:lib/ai/voyage.ts` |
| Búsqueda vectorial y armado de fuentes | `referencia:lib/chat/retrieve.ts` |
| Índice HNSW sin reconstrucciones | `referencia:docs/decisiones/2026-07-17-no-rebuild-indice-hnsw.md` |
| Herramientas de lectura | `referencia:lib/chat/tools/buscar-en-pliego.ts`, `leer-documento.ts` |

### Expediente bajo demanda: el paso que queda para el límite de contexto

El chat ya lee la biblioteca de referencia con herramientas (ver
[Biblioteca de referencia](2026-12-biblioteca-referencia-aliados-oxi.md)), pero sigue mandando el
expediente completo en cada turno, hasta 500.000 tokens (`presupuestoExpediente()` en
`src/lib/ai/models.ts`). El caché abarata desde la segunda pregunta, pero cada conversación nueva
paga el expediente entero, y uno que no cabe se recorta o se rechaza.

Propuesta, cuando el costo o un expediente rechazado lo pidan:

1. Mandar al modelo solo un índice del expediente: nombre, tipo, páginas y tokens de cada
   documento, y un resumen corto si ya existe.
2. Dos herramientas sobre `textos_documento`, con la misma forma que las de la biblioteca
   (`src/features/referencia/server/herramientas-referencia.ts`): leer un documento por tramos y desde
   un numeral, y buscar palabras en todo el expediente. La lógica de `leerTramo` y
   `buscarEnTextos` (`src/features/referencia/server/consulta-referencia.ts`) sirve tal cual sobre otro texto.
3. Un umbral: un expediente que cabe holgado (por ejemplo menos de 100.000 tokens) sigue yendo
   completo, porque responde mejor y el caché lo abarata. Por encima, índice más herramientas.
4. Los PDF escaneados y las imágenes no tienen texto que buscar: van como archivo mientras no haya
   OCR.

Búsqueda semántica (troceado con embeddings) solo si la búsqueda literal falla en preguntas reales,
por ejemplo cuando el equipo pregunta con palabras distintas a las del documento. Las piezas del
proyecto de referencia están en la tabla de arriba.

Antes de hacerlo, medir: cuántos tokens trae un expediente típico y cuánto cuesta la primera
pregunta de una conversación (`cacheEscritura` en `mensajes_chat`).

## Robustez del chat (se puede hacer antes de las fases 2 y 3)

Lecciones del proyecto de referencia medidas en producción, en orden de prioridad:

1. **Detener de verdad.** Hoy "Detener" solo corta la conexión del navegador; el servidor termina
   y guarda la respuesta completa. El proyecto de referencia usa una señal por turno que el servidor revisa cada
   2 s (`referencia:lib/chat/turno-en-segundo-plano.ts`).
2. **Citas que abren el documento.** El modelo cita `[nombre.pdf]`. El siguiente paso es
   convertir esas citas en enlaces a una URL firmada del documento (`referencia:lib/chat/citations.ts` y
   `referencia:components/licitaciones/detail/chat/sources-footer.tsx`).
3. **Verificar lo que dice que "no aparece".** En el proyecto de referencia, el chat negó datos que sí estaban en
   cinco respuestas de un mes. `referencia:lib/chat/verificar-ausencias.ts` busca cada negación en los
   documentos y corrige la respuesta. Con contexto completo pasa menos, pero conviene medirlo.
4. **Un reintento ante un corte de red** antes de la primera palabra (`referencia:lib/chat/reintento-turno.ts`).
5. **Cálculos exactos con una herramienta** (`referencia:lib/chat/tools/calcular.ts`, `sumar-en-documento.ts`):
   el modelo suma mal presupuestos largos.
6. **Cierre garantizado** cuando el modelo agota los pasos usando herramientas y no escribe nada
   (`referencia:lib/chat/cierre.ts`). **Ya aplica**: el chat tiene herramientas y un tope de
   `MAX_PASOS` (`src/features/chat/server/responder.ts`). Si los gasta todos leyendo la
   biblioteca, hoy guarda el aviso genérico de respuesta fallida. Lo mínimo es un último paso sin
   herramientas que obligue a responder con lo leído.
7. **Exportar la conversación** a PDF o Word (`referencia:lib/pdf/conversacion-asistente-documento.tsx`,
   `referencia:lib/chat/tools/entregar-en-word.ts`).
8. **Tope de uso por persona** (`referencia:lib/ai/limite-uso.ts`). Baja prioridad mientras el acceso sea por
   lista de correos.

Ya cubierto en la fase 1: el razonamiento de turnos anteriores no se reenvía al modelo (en
el proyecto de referencia su firma inválida hacía caer la llamada, ver `referencia:lib/chat/sin-razonamiento.ts`), la
respuesta se termina y se guarda aunque la persona salga, y un turno fallido guarda un aviso en
lugar de una burbuja vacía.

## Qué no traer

- El panel de chat del proyecto de referencia (`chat-sidebar.tsx`, 1.300 líneas): mezcla voz, sesiones,
  esfuerzo y funciones de SECOP. El panel de aquí crece por partes según lo pida el equipo.
- El armado de contexto de `referencia:lib/chat/turno-licitacion.ts` (RUP, empresa, adendas, marco legal):
  es propio de licitaciones.
