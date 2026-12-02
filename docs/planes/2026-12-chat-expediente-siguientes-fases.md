# Chat del expediente: siguientes fases y qué reutilizar de licitarus

La fase 1 ya está implementada: un chat por proyecto que manda el expediente completo
al modelo con caché (ver [la decisión](../decisiones/2026-12-chat-en-route-handler.md)). Este plan
ordena lo que sigue y señala qué piezas de `licitarus` sirven, que ya resolvió un chat sobre
pliegos de SECOP con documentos parecidos a los nuestros.

Regla para reutilizar: **portar, no copiar**. licitarus usa AI SDK 6 y el cliente de Supabase
directo; aquí van AI SDK 7, Drizzle y la estructura por features. Se trae la lógica y sus pruebas,
y se adapta a `data/` y `server/`.

## Fase 2: texto extraído de cada documento

Al subir un documento, una función de Inngest extrae su texto una vez y lo guarda. Sirve para
tres cosas: leer Word y Excel (hoy se marcan como no legibles), mandar texto en lugar de PDF
(más barato por página) y tener la base de un RAG si llega a hacer falta.

De licitarus (repositorio hermano, rutas relativas a su raíz):

| Pieza | Archivo | Para qué |
|---|---|---|
| Extracción por tipo | `lib/documents/extract.ts` | PDF con `pdf-parse` (incluye el filtro de miles de warnings de pdfjs que tumbaban el proceso), DOCX con `mammoth`, XLSX |
| Excel con celdas combinadas | `lib/documents/extract-xlsx.ts` | Rellena merges, detecta secciones y subtablas. Los presupuestos y matrices MGA son ese tipo de hoja |
| Ecuaciones en Word | `lib/documents/docx-ecuaciones.ts` | Fórmulas de memorias de cálculo |
| ¿El texto sirve? | `lib/documents/texto-util.ts` | Decide si un PDF es escaneado y necesita OCR |
| OCR de respaldo | `lib/documents/ocr-claude.ts`, `ocr-pdf.ts` | Solo cuando el PDF no trae texto |
| Comprimidos | `extract-7z`, `extract-rar` (pruebas en `lib/documents/`) | Expedientes que llegan en .zip, .rar o .7z |
| Guardar el texto | `lib/documents/texto-extraido.ts` | Texto comprimido en un bucket privado y solo metadatos en Postgres |

## Fase 3: RAG, solo si aparece la necesidad

Se activa con alguno de estos casos: preguntas que cruzan proyectos, un corpus normativo (manuales
MGA, reglamentación de Obras por Impuestos) o expedientes que no caben en el contexto. Con Claude y
expedientes normales no hace falta: el piloto de licitarus
(`docs/decisiones/2026-10-06-piloto-rag-doc-directo-splash.md`) concluyó que el RAG es obligatorio
para documentos de más de 70.000 caracteres con modelos locales, no con Claude.

| Pieza | Archivo |
|---|---|
| Referencia completa del pipeline | `docs/rag-chunking-reference.md` |
| Troceado por títulos con ventana deslizante | `lib/secop/chunking.ts` |
| Cliente de Voyage con costos por modelo | `lib/ai/voyage.ts` |
| Búsqueda vectorial y armado de fuentes | `lib/chat/retrieve.ts` |
| Índice HNSW sin reconstrucciones | `docs/decisiones/2026-07-17-no-rebuild-indice-hnsw.md` |
| Herramientas de lectura | `lib/chat/tools/buscar-en-pliego.ts`, `leer-documento.ts` |

## Robustez del chat (se puede hacer antes de las fases 2 y 3)

Lecciones de licitarus medidas en producción, en orden de prioridad:

1. **Detener de verdad.** Hoy "Detener" solo corta la conexión del navegador; el servidor termina
   y guarda la respuesta completa. licitarus usa una señal por turno que el servidor revisa cada
   2 s (`lib/chat/turno-en-segundo-plano.ts`).
2. **Citas que abren el documento.** El modelo cita `[nombre.pdf]`. El siguiente paso es
   convertir esas citas en enlaces a una URL firmada del documento (`lib/chat/citations.ts` y
   `components/licitaciones/detail/chat/sources-footer.tsx`).
3. **Verificar lo que dice que "no aparece".** En licitarus, el chat negó datos que sí estaban en
   cinco respuestas de un mes. `lib/chat/verificar-ausencias.ts` busca cada negación en los
   documentos y corrige la respuesta. Con contexto completo pasa menos, pero conviene medirlo.
4. **Un reintento ante un corte de red** antes de la primera palabra (`lib/chat/reintento-turno.ts`).
5. **Cálculos exactos con una herramienta** (`lib/chat/tools/calcular.ts`, `sumar-en-documento.ts`):
   el modelo suma mal presupuestos largos.
6. **Cierre garantizado** cuando el modelo agota los pasos usando herramientas y no escribe nada
   (`lib/chat/cierre.ts`). Aplica cuando el chat tenga herramientas.
7. **Exportar la conversación** a PDF o Word (`lib/pdf/conversacion-asistente-documento.tsx`,
   `lib/chat/tools/entregar-en-word.ts`).
8. **Tope de uso por persona** (`lib/ai/limite-uso.ts`). Baja prioridad mientras el acceso sea por
   lista de correos.

Ya cubierto en la fase 1: el razonamiento de turnos anteriores no se reenvía al modelo (en
licitarus su firma inválida hacía caer la llamada, ver `lib/chat/sin-razonamiento.ts`), la
respuesta se termina y se guarda aunque la persona salga, y un turno fallido guarda un aviso en
lugar de una burbuja vacía.

## Qué no traer

- El panel de chat de licitarus (`chat-sidebar.tsx`, 1.300 líneas): mezcla voz, sesiones,
  esfuerzo y funciones de SECOP. El panel de aquí crece por partes según lo pida el equipo.
- El armado de contexto de `lib/chat/turno-licitacion.ts` (RUP, empresa, adendas, marco legal):
  es propio de licitaciones.
