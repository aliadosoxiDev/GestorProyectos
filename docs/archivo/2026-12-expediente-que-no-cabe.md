# Expediente que no cabe en una llamada: priorizar y descartar la referencia

> Implementado en diciembre de 2026. Lo vigente está en
> [El expediente en el contexto del modelo](../arquitectura/expediente-en-el-contexto.md).

## Problema

Una evaluación falló con este mensaje:

> El expediente no cabe en una evaluación: sus documentos suman unos 514.952 tokens y el modelo
> admite 51.389. Quita o divide 4. Requisitos generales y especificos para la viabilidad
> Agos2026.pdf, 16. Ejemplo Documento Técnico.docx, manual-operativo-obras-por-impuestos-vs-6.0.pdf.

Hay dos causas:

1. **Hay documentos de referencia en el expediente.** Los tres archivos que nombra el error son
   fuentes de la biblioteca (`data/referencia/indice.json`, campo `archivo`): el Anexo 1 (239.000
   tokens), el Ejemplo de Documento Técnico (77.000) y el Manual Operativo (60.000). Ya llegan al
   evaluador por la biblioteca, así que en el expediente ocupan contexto dos veces y además el
   modelo puede tomarlos como soporte del proyecto. El plan de la
   [biblioteca de referencia](../planes/2026-12-biblioteca-referencia-aliados-oxi.md) ya anticipaba este caso.
2. **El reparto aborta en vez de degradar.** `ajustar` en `src/lib/ai/partes-documento.ts` reparte
   el presupuesto por igual entre los textos. Si a cada uno le tocan menos de
   `MIN_TOKENS_POR_DOCUMENTO` (2.000), lanza `ExpedienteDemasiadoGrandeError` y no hay evaluación.
   Con el worker local (`IA_PROVEEDOR=local` y `IA_LOCAL_CONTEXTO` de 131.072 por defecto) el
   expediente tiene unos 51.000 tokens después de la referencia, y pasa seguido.

Otro proyecto del mismo equipo (`licitarus:lib/lectura-pliego/leer.ts`) resuelve el mismo
problema sin fallar: ordena los documentos por utilidad, mete los que caben y salta el resto
(`recortarAlTope`). Si no hay lectura completa posible, recurre a RAG con anclas. Este plan
adopta lo primero. El RAG queda fuera (ver "Fuera de alcance").

## Propuesta

### 1. Reconocer los documentos de la biblioteca

**Huella del archivo.** Agregar `sha256` (texto, nullable) a `textos_documento`
(`src/db/schema/textos-documento.ts`). La calcula quien ya tiene los bytes: la función de Inngest
`src/inngest/functions/extraer-texto.ts` y `entradasExpediente` en
`src/features/proyectos/server/textos-expediente.ts`. Subir `VERSION_EXTRACCION` hace que los
textos viejos se vuelvan a extraer, y con eso se llenan las huellas que faltan sin un script
aparte.

**Coincidencia.** Una función pura en `src/features/referencia/server/referencia.ts`,
`documentoDeReferencia(sha256)`, devuelve el `DocumentoReferencia` cuyo `sha256` coincide, o
null. Solo huella exacta: el nombre no basta, porque una entidad puede llamar "Documento técnico"
a su propio documento.

**En el evaluador y el chat.** Un documento reconocido no se manda como expediente. Va una línea
en su lugar:

> [Documento de la biblioteca de referencia (Anexo 1, ago. 2026), subido al expediente. No es un
> soporte del proyecto: no lo cuentes en documentosSoporte.]

Así el modelo sabe que existe sin gastar contexto en él, y la instrucción que ya tiene ("La
biblioteca no es parte del expediente") se aplica también a esta copia.

**En la interfaz.** En la lista de documentos del proyecto, una etiqueta "Referencia" con un
ícono (sin borde lateral de color) y un texto que explique que la IA ya lo conoce y que se puede
quitar del expediente. No se borra solo: la decisión es de quien lo subió.

### 2. Saltar documentos en vez de fallar

Cambiar el último paso de `ajustar`. Si el tope parejo queda por debajo de
`MIN_TOKENS_POR_DOCUMENTO`:

1. Pasar a modo `omitido` el documento de texto más pesado y recalcular el reparto. Repetir
   hasta que el tope llegue al mínimo. Se empieza por el más pesado porque a ese tope se leería
   un porcentaje mínimo de él (2.000 de 200.000 tokens es el 1 %), mientras que los cortos caben
   completos.
2. Un documento omitido lleva solo su encabezado y un aviso:

   > [Documento presente en el expediente pero no leído: no cupo en esta llamada. No lo des por
   > cumplido ni por faltante. Indica en los requisitos que dependan de él que no se pudo
   > verificar.]

3. `partesDeExpediente` devuelve además la lista de omitidos. El evaluador la guarda con la
   evaluación y la vista la muestra como aviso ("No se leyeron por tamaño: ...", con la acción
   sugerida de dividir el archivo o usar un modelo con más contexto).
4. `ExpedienteDemasiadoGrandeError` queda solo para lo que no se arregla omitiendo: PDF
   escaneados o imágenes que superan páginas o bytes cuando el modelo no los puede leer como
   texto, o un expediente en el que no cabría ni un documento.

El chat usa la misma función y gana el mismo comportamiento. Su respuesta debe mencionar los
documentos omitidos si la pregunta depende de ellos.

### 3. Configuración del worker local

Documentar en `.env.example` y en el README que `IA_LOCAL_CONTEXTO` debe igualar el contexto con
que arrancó el worker, no el máximo del modelo. El modelo que sirve hoy el worker anuncia
1.048.576 tokens en `/v1/models`, y la app usa 131.072 si la variable no está.

## Orden y verificación

1. Parte 2 (saltar en vez de fallar). Sin cambio de esquema, con tests unitarios en
   `src/lib/ai/partes-documento.test.ts`: expediente que cabe completo, expediente que cabe
   recortado y expediente que obliga a omitir (se omite el más pesado y el resto respeta el
   mínimo).
2. Parte 1 (huella y reconocimiento). Migración con `pnpm db:generate`, test de
   `documentoDeReferencia` y test de base de datos para guardar la huella.
3. Parte 3 (documentación).
4. `pnpm quality` y `pnpm test:db`. Prueba manual: volver a evaluar el expediente que falló con
   el worker local y comprobar que los tres archivos salen como referencia y que la evaluación
   termina.

## Fuera de alcance

- **Map-reduce por documento** (una llamada por documento que diga qué requisitos soporta y una
  consolidación al final). Resolvería expedientes de cualquier tamaño, también con el worker
  local, pero multiplica las llamadas y cambia el prompt. Se evalúa si después de este plan
  siguen apareciendo expedientes que no caben.
- **RAG con embeddings**, como en `licitarus:lib/ai/requisitos-pliego.ts`. Exige pgvector,
  indexado al subir y anclas por requisito. Para completitud rinde menos que el map-reduce,
  porque el evaluador necesita saber qué documentos existen y no solo encontrar fragmentos.
