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

**Pasos 3 a 5 hechos para el evaluador.** El proyecto guarda su línea de inversión (las 14 del
Anexo 1), que se elige en el asistente al crearlo. `src/features/referencia/server/referencia.ts` elige lo que va a
cada agente: los documentos con su uso en el manifiesto, filtrados por `modalidades` (el Manual
OXI-R y el Decreto 1389 solo van a Reconstrucción), y del Anexo 1 solo la sección de la línea.

- El evaluador recibe entre 78.000 y 141.000 tokens de referencia en OXI-R y entre 18.000 y
  81.000 en la modalidad ordinaria, según la línea (educación es la más larga).
- La referencia va después del catálogo de requisitos y antes del expediente, con su propio punto
  de caché de una hora (`CACHE_1H`). Con el de 5 minutos casi nunca se reusaba: dos proyectos de
  la misma modalidad y línea rara vez se evalúan tan seguido. Con una hora lo reusa sobre todo la
  reevaluación de un proyecto tras subir los soportes que faltaban. Escribirlo cuesta el doble de
  la entrada normal, frente a 1,25 veces el de 5 minutos. Ocupa hasta el 40 % del presupuesto. Si no cabe, entra primero lo más corto y el
  prompt nombra lo que quedó fuera (pasa con el worker local de poco contexto). El expediente
  recibe lo que queda.
- Un proyecto sin línea de inversión (los creados antes de pedirla) no recibe sección sectorial,
  y el prompt le dice al evaluador que no dé por cumplidos ni por faltantes esos requisitos. Lo
  mismo si la sección no cupo en el presupuesto.
- Los textos se leen del disco. `next.config.ts` los incluye en la función de `/api/inngest`.

**Paso 3 hecho para el chat.** El chat no carga la biblioteca: recibe un índice (id, título,
versión, tamaño y para qué sirve cada documento, con la sección del Anexo 1 de la línea del
proyecto marcada), que ocupa unos 3.000 tokens y entra en el caché con el expediente. Lee
bajo demanda con dos herramientas (`src/features/chat/server/herramientas-referencia.ts`):

- `leerReferencia(documento, desde?, desdeTexto?)` lee tramos de 30.000 caracteres. Con
  `desdeTexto` empieza en un numeral o título, fuera de la tabla de contenido. Si falta texto,
  la respuesta dice desde dónde seguir y le pide al modelo no concluir que algo no está.
- `buscarEnReferencia(consulta, documento?)` busca palabras sin tildes en toda la biblioteca y
  devuelve fragmentos con documento, página y el `desde` para leerlos completos. A este tamaño
  (1,3 millones de caracteres) una búsqueda literal basta y no hace falta un índice semántico.

El chat consulta todos los documentos de la modalidad (también plantillas y ejemplos). Un turno
admite hasta 6 pasos. Las respuestas anteriores vuelven al modelo solo con su texto, sin lo que
leyó de la biblioteca, para que las lecturas no se acumulen turno a turno. La lógica pura está en
`src/features/referencia/server/consulta-referencia.ts`, con sus pruebas.

Sigue el formulador, cuando exista.

**Listas de Convenio y de prefactibilidad (dic. 2026).** Entraron el Anexo 21 (factibilidad,
Convenio), el Anexo 7 (prefactibilidad, Fiducia) y el Anexo 20 (prefactibilidad, Convenio), los
tres de ago. 2026. El Anexo 21 va también al evaluador. Los de prefactibilidad solo van al chat y al
formulador, porque la app evalúa solo factibilidad.

El catálogo ordinario (`data/requisitos/oxi_tradicional.json`) se contrastó con el Anexo 21 y
ahora sirve para las dos opciones: cada requisito dice qué cambia en Convenio. El proyecto no
guarda la opción, así que el evaluador la deduce de la carta (Anexo 11 o 22) o de la MGA. Lo que
cambia en Convenio:

- Carta en el Anexo 22 y, si presenta un contribuyente, manifestación de interés, declaración de
  renta y certificación de que el proyecto no supera el 30 % de su patrimonio (ORD-01).
- Territorio: ZOMAC, PDET y departamentos amazónicos de menos de 85.000 habitantes (ORD-02).
  Jurisdicciones no ZOMAC estratégicas por el Anexo 3 y, en Santa Marta, Valledupar y Ciénaga
  (PDET no ZOMAC), certificación de alineación con el PATR (ORD-02A).
- Sectores: 13 en Convenio frente a 6 en Fiducia (ORD-03). Ninguna de las dos listas nombra
  turismo, que sí tiene sección en el Anexo 1.
- Buenaventura: fuera de los territorios del MEC no se pide la certificación de la alcaldía
  (ORD-14).
- El estudio de vulnerabilidad (ORD-16) solo lo pide el Anexo 10.
- El Anexo 21 cita el Anexo 13 de estructura de costos, aunque la tabla de formatos de la ART
  pone el Anexo 23 para Convenio. ORD-10 acepta los dos.

## Pendientes

- **Medir el caché de una hora del evaluador.** Un proyecto OXI-R de educación manda unos 141.000
  tokens de referencia y escribirlos cuesta el doble de la entrada normal. Si en evaluaciones
  reales `cacheEscritura` casi nunca va seguido de `cacheLectura`, el de 5 minutos sale más barato.
  Otra salida es que el evaluador también lea bajo demanda, como el chat, aunque arriesga que omita
  la norma de algún requisito.
- **Probar el chat con preguntas reales** sobre la norma: si usa `buscarEnReferencia` y
  `leerReferencia` cuando debe, cuántos pasos gasta y si cita bien documento y página.
- **Worker local con poco contexto:** la referencia del evaluador cabe en el 40 % del
  presupuesto, y con el worker la sección sectorial casi siempre queda fuera (`no_cupo`).
  Para comparar modelos locales conviene subir `IA_LOCAL_CONTEXTO` o que el evaluador lea bajo
  demanda.
- **Anonimizar los ejemplos** antes de compartir el repositorio: el documento técnico de ejemplo
  trae nombres, correos y teléfonos de personas.
- **Decreto 1389 con ruido de OCR:** conseguir una versión digital y regenerar con
  `pnpm referencia:extraer`.
- **Formulador:** recibe plantilla y ejemplo del documento que redacta cuando exista.

## Preguntas abiertas

- ¿El documento de 271 páginas es el Anexo 1 del Manual? ¿Hay versión vigente más reciente?
- Falta el Anexo 6 del Manual OXI-R (lista OxI-R de factibilidad). Al llegar entra a la
  biblioteca y se contrasta con el catálogo de reconstrucción.
- Faltan documentos que nombra la tabla de formatos de la ART: el Manual Operativo ordinario
  (versión 6, ago. 2026), el Anexo 5 (instructivo de la PIIP), las cartas de prefactibilidad
  (Anexos 6 y 19) y de factibilidad en Convenio (Anexo 22), y el modelo de costos de Convenio
  (Anexo 23). Sin el Manual ordinario, la modalidad ordinaria se evalúa sin su manual.
- ¿Guardar en el proyecto la opción (Fiducia o Convenio) y la fase (prefactibilidad o
  factibilidad)? Con los Anexos 7, 20 y 21 ya se puede armar un catálogo por modalidad, opción y
  fase. Hoy el ordinario es de factibilidad y cubre las dos opciones con texto, y el evaluador
  deduce la opción. Guardarla quitaría esa deducción, y con la fase la app podría evaluar
  prefactibilidad. Las líneas que se ofrecen al crear el proyecto también dependerían de la
  opción (6 sectores en Fiducia).
- Vivienda VIS y VIP es línea de OxI-R (artículo 4 del Decreto 1389), pero el Anexo 1 no tiene
  sección para ella. ¿Con qué requisitos sectoriales se evalúa? Hasta saberlo no se ofrece al
  crear el proyecto (`LINEAS_POR_MODALIDAD` en `src/features/proyectos/lineas-inversion.ts`).
- Los municipios PDET que no son ZOMAC son elegibles en la modalidad ordinaria solo en Convenio
  (Anexos 20 y 21). En Fiducia, los Anexos 7 y 10 piden ZOMAC.

Relación con otros planes: esto adelanta el "corpus normativo" que la fase 3 de
[Chat del expediente: siguientes fases](2026-12-chat-expediente-siguientes-fases.md) lista como
motivo para un RAG. Con secciones y una herramienta de lectura, no hace falta RAG para este
tamaño.
