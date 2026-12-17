# El expediente en el contexto del modelo

El evaluador y el chat incluyen en el contexto inicial las partes del expediente que caben. Lo arma
`partesDeExpediente` en `src/lib/ai/partes-documento.ts`, a partir de lo que prepara
`entradasExpediente` en `src/features/proyectos/server/textos-expediente.ts`.

## Consulta por tramos

En el chat de proyecto, `src/features/chat/server/herramientas-expediente.ts` ofrece
`buscarEnExpediente` y `leerExpediente` sobre el texto extraído para el turno. La búsqueda
incluye tramos que se recortaron al preparar el contexto. Quedan fuera los archivos sin
texto y las copias de la biblioteca, que tienen sus propias herramientas. Para ampliar
un fragmento se comprueban el identificador del documento y la huella del texto.

`src/lib/ai/recuperacion.ts` separa páginas y genera ventanas de 1.200 caracteres con
200 de solapamiento. Ordena candidatos con BM25 sobre términos, grupos de conceptos con
menor peso y pares de palabras contiguas de la consulta. La frase literal completa va primero.
`pnpm eval:recuperacion` mide la calidad con preguntas sobre la biblioteca de referencia
(`test/fixtures/consultas-recuperacion.ts`) y la prueba falla si baja de los mínimos.
Mide `buscarEnBiblioteca`, el mismo camino de `buscarEnReferencia`. Hasta diciembre de 2026
la herramienta probaba primero una búsqueda literal y BM25 solo si esa no encontraba nada. La
literal respondía 19 de 22 preguntas y acertaba entre los ocho primeros en 50 %, frente a 73 %
de BM25. Darle puntos extra a la coincidencia literal dentro de BM25 tampoco mejoraba, así que
se quitó.
Si se configura un servicio de embeddings, se le envían la consulta y hasta 24 fragmentos
para reordenarlos. Si falla se usa el resultado local. El chat de cartera no recibe las
herramientas del expediente.

Con `EMBEDDINGS_URL` y `EMBEDDINGS_MODELO`, `pnpm eval:recuperacion` mide también el camino
híbrido y guarda los vectores en `node_modules/.cache/embeddings-eval`. En diciembre de 2026 se
midió con bge-m3 local (llama.cpp en Docker) sobre las 22 preguntas:

| Variante | En 1 | En 3 | En 8 | MRR |
| --- | --- | --- | --- | --- |
| BM25 | 32 % | 45 % | 73 % | 0,43 |
| Reordenar 24 candidatos (actual) | 27 % | 64 % | 73 % | 0,45 |
| Reordenar 50 candidatos | 27 % | 64 % | 77 % | 0,46 |
| Solo vectores, todo el corpus | 23 % | 55 % | 73 % | 0,43 |
| Fusión por rangos (RRF, k=20) de BM25 y vectores | 36 % | 59 % | 82 % | 0,51 |

Reordenar los 24 primeros tiene techo: solo 17 de las 22 preguntas tienen su pasaje entre esos
candidatos. Las que faltan quedan en las posiciones 25 a 28 de BM25 o más allá de la 200, donde
solo las alcanza una búsqueda por vectores en todo el corpus. La fusión necesita los vectores
de todos los fragmentos (2.250 en la biblioteca), así que conviene calcularlos una vez por versión
del texto. Con 22 preguntas, y la variante elegida entre cuatro sobre esas mismas preguntas, la
diferencia es de una o dos preguntas. Hay que confirmarla con preguntas apartadas antes de
cambiar la herramienta.

## Presupuesto

`presupuestoExpediente` en `src/lib/ai/models.ts` dice cuánto cabe:

| Proveedor | Tokens para el expediente | PDF |
|---|---|---|
| DeepSeek V4.1 Flash en DeepInfra | 500.000 | Texto extraído, con OCR de Claude para escaneos |
| Claude | 500.000 | Como archivo hasta 500 páginas y 22 MB, el resto como texto |
| Worker local | 60 % del contexto que informa el worker en `/status` (131.072 si no responde) | Siempre como texto |

En el evaluador, la biblioteca de referencia ocupa hasta el 40 % de ese presupuesto y el
expediente usa lo que sobra. `seleccionarReferencia` mete las piezas de la más pequeña a la más
grande y deja por fuera las que no caben. Con un worker de poco contexto suelen quedar por fuera
las grandes, como la sección del Anexo 1 de la línea o los manuales. El evaluador las guarda en
`evaluaciones.referencia_omitida` y el panel avisa que se evaluó sin ellas.

El contexto es un tope, no una meta: si el expediente y la referencia que aplica pesan 100.000
tokens, eso es lo que se manda aunque el modelo admita 600.000.

## Cómo se ajusta

1. **Documentos de la biblioteca.** Al extraer el texto se guarda el SHA-256 del archivo en
   `textos_documento.sha256`. Si coincide con una fuente del índice de la biblioteca
   (`documentoDeReferencia` en `src/features/referencia/server/referencia.ts`), el documento no se
   manda: va su encabezado y un aviso de que es referencia y no soporte. La página del proyecto
   lo marca en la lista de documentos para que quien lo subió lo pueda quitar.
2. **PDF a texto.** Los PDF más pesados pasan de archivo a texto extraído hasta que caben las
   páginas, los bytes y los tokens.
3. **Reparto parejo.** Los textos cortos van completos y los largos se recortan todos al mismo
   tope.
4. **Muestras y omisión.** Si el reparto baja de 2.000 tokens por texto, el evaluador
   reserva hasta 2.000 por soporte prioritario y admite muestras de al menos 1.000 tokens
   para los demás textos largos. La prioridad se estima por la categoría de Hugo o el nombre (MGA, documento
   técnico, presupuesto y cronograma). Si tampoco caben, primero se omiten los anexos
   largos de mayor tamaño y se vuelve a repartir. Los otros agentes mantienen el umbral
   de 2.000 tokens. Cada omitido lleva un encabezado y un aviso en el contexto.

5. **Evidencia de secciones posteriores.** En la evaluación, `src/lib/ai/muestras-expediente.ts`
   busca en textos recortados con espacio para al menos 3.000 caracteres. Prepara una consulta
   por requisito con el nombre, la descripción y las preguntas aplicables (hasta 400 caracteres).
   Reutiliza un índice BM25 local por lote de hasta 800 tramos. Considera hasta cuatro
   coincidencias por consulta y lote. Conserva al menos la mitad del espacio para el inicio y
   añade fragmentos literales con página o posición. Si no encuentra coincidencias usa el
   recorte habitual. Los omitidos quedan fuera de esta búsqueda y los veredictos se siguen
   consolidando por votación.

El evaluador registra la cobertura de la primera corrida por versión en
`evaluacion_versiones.cobertura`. Se distingue el archivo original, texto extraído,
recorte, omisión por espacio, falta de texto y copia de referencia. Esto mide qué se
envió al modelo. La extracción puede haber resumido información antes del reparto.

`ExpedienteDemasiadoGrandeError` queda para lo que omitir no arregla: escaneados o imágenes que
superan páginas o bytes, o un expediente en el que no cabe ni un documento.

## Límites conocidos

- El reparto no cuenta los encabezados ni las notas de recorte (unos cientos de tokens).
- Omitir el más pesado puede dejar sin leer un soporte central (por ejemplo, el documento técnico
  del proyecto). El aviso lo hace visible, pero no lo resuelve. Para expedientes que no caben de
  forma habitual, la salida es el RAG o el map-reduce por documento descritos en el
  [plan archivado](../archivo/2026-12-expediente-que-no-cabe.md).
- La huella reconoce solo copias exactas del archivo. Una versión distinta o un PDF re-exportado
  del mismo documento no se reconoce.
