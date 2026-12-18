# Biblioteca de referencia con los formatos de Aliados Oxi

Antes de este plan, la experiencia de Aliados Oxi llegaba a la IA por un solo camino: el catálogo
de requisitos (`contenido/requisitos/`), armado a mano desde el Manual Operativo OXI-R, el Decreto 1389
y el Anexo 10. Las plantillas, los ejemplos y la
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
   guarda el resultado en `contenido/referencia/`, con metadatos por archivo: tipo (normativa,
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

**La biblioteca pasó a la base (dic. 2026).** Ya no hay manifiesto, índice ni textos en el
repositorio, ni scripts de extracción y subida: todo vive en `documentos_biblioteca` y los anexos
se sincronizan con la página de la ART. Lo vigente está en
[Biblioteca de referencia](../arquitectura/biblioteca-de-referencia.md). Lo que sigue es la
historia de cómo se armó, con las rutas de entonces.

**Pasos 1 y 2 hechos.** `pnpm referencia:extraer "<carpeta>"` lee el manifiesto escrito a mano
(`fuentes.json`: tipo, versión, para qué agente sirve y una descripción) y
regenera `contenido/referencia/textos/` e `indice.json`, con el hash de cada original y los tokens
estimados. Falla si la carpeta trae un archivo que el manifiesto no describe, o al revés, para
que una versión nueva no entre sin revisar. La lógica pura estaba en un script del repositorio, con
sus pruebas (el corte del Anexo 1 vive hoy en `src/features/referencia/domain/anexo-1.ts`).

- El Anexo 1 se parte en 15 secciones: portada y las 14 líneas de inversión, con los títulos de
  su tabla de contenido y una marca de página al inicio de cada una. Educación pública ocupa
  66.000 tokens y las demás entre 2.000 y 34.000, frente a 239.000 del anexo completo.
- El Manual (44.000 tokens) y el Decreto (16.000) van completos. Partir el Manual por numeral
  queda para cuando un agente necesite solo una parte.
- Los originales no se versionan: el script los lee de una carpeta local y el índice guarda su
  SHA-256 para saber de qué versión salió cada texto. `pnpm referencia:subir "<carpeta>"` los sube
  al bucket (ver abajo).
- El Decreto 1389 es un PDF escaneado con OCR: algunas palabras salen con ruido.
- Los tres ejemplos (documento técnico, cronograma y presupuesto) son de un proyecto real de
  dotación educativa en el Eje Cafetero. Entran completos por decisión del equipo (el repositorio
  es privado), aunque el documento técnico trae nombres, correos y teléfonos de personas. Si el
  repositorio se abre o se comparte, hay que anonimizarlos o marcarlos con `incluir: false`.

**Pasos 3 a 5 hechos para el evaluador.** El proyecto guarda su línea de inversión (las 14 del
Anexo 1), que se elige en el asistente al crearlo. `src/features/referencia/server/referencia.ts` elige lo que va a
cada agente: los documentos con su uso en el manifiesto, filtrados por `modalidades` (el Manual
OXI-R y el Decreto 1389 solo van a Reconstrucción), y del Anexo 1 solo la sección de la línea.

- El evaluador recibe entre 76.000 y 141.000 tokens de referencia, según la línea (educación es
  la más larga). Hasta que entró el Manual ordinario, la modalidad ordinaria recibía entre 18.000
  y 81.000.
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
- Los textos se leían del disco. Hoy se leen de la base.

**Paso 3 hecho para el chat.** El chat no carga la biblioteca: recibe un índice (id, título,
versión, tamaño y para qué sirve cada documento, con la sección del Anexo 1 de la línea del
proyecto marcada), que ocupa unos 3.000 tokens y entra en el caché con el expediente. Lee
bajo demanda con dos herramientas (`src/features/referencia/server/herramientas-referencia.ts`):

- `leerReferencia(documento, desde?, desdeTexto?)` lee tramos de 30.000 caracteres. Con
  `desdeTexto` empieza en un numeral o título, fuera de la tabla de contenido. Si falta texto,
  la respuesta dice desde dónde seguir y le pide al modelo no concluir que algo no está.
- `buscarEnReferencia(consulta, documento?, tipos?)` busca palabras sin tildes en toda la biblioteca y
  devuelve fragmentos con documento, página y el `desde` para leerlos completos. Empezó como
  búsqueda literal. Desde diciembre de 2026 ordena con BM25 y grupos de conceptos, sin índice
  semántico (ver `docs/arquitectura/expediente-en-el-contexto.md`).
  `tipos` limita la búsqueda (por ejemplo a normativa, listas y conceptos) para que los proyectos
  de ejemplo subidos a la biblioteca no ocupen los 8 resultados. Los textos subidos desde la app
  se traen en una sola consulta (`leerTextos`), no uno por archivo.

El chat consulta todos los documentos de la modalidad (también plantillas y ejemplos). Un turno
admite hasta 6 pasos. Las respuestas anteriores vuelven al modelo solo con su texto, sin lo que
leyó de la biblioteca, para que las lecturas no se acumulen turno a turno. La lógica pura está en
`src/features/referencia/server/consulta-referencia.ts`, con sus pruebas.

Sigue el formulador, cuando exista.

**Listas de Convenio y de prefactibilidad (dic. 2026).** Entraron el Anexo 21 (factibilidad,
Convenio), el Anexo 7 (prefactibilidad, Fiducia) y el Anexo 20 (prefactibilidad, Convenio), los
tres de ago. 2026. Las cuatro listas de la ART (con el Anexo 10) llevan `opciones` y `fases` en el
manifiesto, y el evaluador recibe solo la de la opción y la fase del proyecto. El chat ve las
cuatro en su índice, cada una con la opción y la fase a las que aplica, y la del proyecto marcada
`[LISTA DEL PROYECTO]`: las demás le sirven para comparar (qué cambia si el proyecto pasa a
Convenio, por ejemplo). Son listas del régimen ordinario, así que solo se marcan en proyectos de
esa modalidad. En uno OXI-R ninguna va marcada y el índice aclara que lo exigible sale del Manual
Operativo OXI-R y del Decreto 1389, con las listas ordinarias como complemento. Cada una es también
un catálogo de requisitos: ver
[Catálogo de requisitos por modalidad, opción y fase](../decisiones/2026-12-catalogo-por-modalidad-opcion-fase.md).

**Manual ordinario, PIIP, cartas y costos de Convenio (dic. 2026).** Entraron el Manual Operativo
de Obras por Impuestos (versión 6, ago. 2026, 60.000 tokens), el Anexo 5 (instructivo de la PIIP,
485 páginas y 122.000 tokens, casi todo capturas de pantalla), las cartas de presentación de los
Anexos 6, 19 y 22 y el modelo de costos de Convenio (Anexo 23).

- El Manual ordinario va al evaluador, al formulador y al chat, solo en la modalidad ordinaria.
  El evaluador de esa modalidad recibe ahora entre 76.000 y 141.000 tokens de referencia, como el
  de OXI-R.
- El instructivo de la PIIP es solo del chat, en las dos modalidades: OXI-R también registra en la
  MGA Web y la PIIP. Es demasiado largo para mandarlo entero a un agente.
- Las cartas (Anexos 6, 11, 19 y 22) y los modelos de costos (Anexos 13 y 23) llevan `opciones`
  y, las cartas, `fases`. El evaluador recibe solo el modelo de costos de la opción del proyecto.
  En el índice del chat la carta y el modelo de costos del proyecto van marcados
  `[FORMATO DEL PROYECTO]`.

**Listas OxI-R (dic. 2026).** Entraron los Anexos 5 (prefactibilidad) y 6 (factibilidad) del
Manual OXI-R, cada uno para Fiducia y Convenio. Con ellos cada modalidad tiene sus listas, y las
listas, cartas y modelos de costos del régimen ordinario llevan `modalidades: ["oxi_tradicional"]`.
Un proyecto OXI-R ya no los recibe como complemento: su carta es la de los Anexos 9 y 10 del Manual
OXI-R, que no están en la biblioteca, y su estructura de costos la Tabla 3 del Manual. El índice
del chat marca `[LISTA DEL PROYECTO]` en las dos modalidades. Los catálogos de reconstrucción se
rehicieron con la numeración de los anexos: ver
[Catálogo de requisitos por modalidad, opción y fase](../decisiones/2026-12-catalogo-por-modalidad-opcion-fase.md).

**Visor en la pantalla de requisitos (dic. 2026).** `/requisitos` muestra en dos paneles la lista
de requisitos y el documento de donde sale: la lista de verificación de la ART de esa modalidad,
opción y fase, y la normativa de la modalidad (el Manual y, en OXI-R, el Decreto 1389). Quedan
fuera el Anexo 1 y la normativa común.

- El visor muestra el texto extraído, en bloques (`src/lib/bloques-de-texto.ts`). Las filas
  de la lista llevan los códigos de los requisitos que salen de ellas. El código da el numeral
  (`ORD-02A` es el 2a). Si la lista no tiene el numeral con letra, la letra es un literal del
  numeral (`OXIRP-10B` es el literal B del 10). Si tampoco, el requisito no figura en la lista y
  la pantalla dice que sale del Manual o el Decreto.
- El documento abierto va en la URL (`fuente=<id>`). Elegir un requisito abre la lista en su
  numeral, y elegir un código en el visor lleva la lista al requisito.
- El original se descarga por `/api/referencia/<id>`, que pide sesión y redirige a una URL
  firmada de un minuto. `pnpm referencia:subir "<carpeta>"` (y `:prod`) sube los originales al
  bucket de documentos en `referencia/<sha256>.<ext>`: una versión nueva queda junto a la anterior
  y no se pisa nada. Falla si un archivo no tiene la huella del índice.
- El instructivo de la PIIP pesa 58 MB, así que el bucket admite hasta 100 MB por archivo
  (`supabase/config.toml` y `scripts/seed.ts`). Las subidas de la app siguen limitadas a 50 MB en
  sus esquemas. Un proyecto alojado en el plan gratuito de Supabase tiene tope global de 50 MB: ahí
  el instructivo no se sube y el visor responde que el original no está disponible.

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
  Para comparar modelos locales conviene arrancar el worker con más contexto o que el
  evaluador lea bajo demanda.
- **Anonimizar los ejemplos** antes de compartir el repositorio: el documento técnico de ejemplo
  trae nombres, correos y teléfonos de personas.
- **Decreto 1389 con ruido de OCR:** conseguir una versión digital y subirla en `/biblioteca` en
  lugar de la escaneada.
- **Formulador:** recibe plantilla y ejemplo del documento que redacta cuando exista.

## Preguntas abiertas

- ¿El documento de 271 páginas es el Anexo 1 del Manual? ¿Hay versión vigente más reciente?
- Las listas ordinarias no nombran turismo (Fiducia admite 6 sectores, Convenio 13), aunque el
  Anexo 1 tiene sección para esa línea. Hoy se ofrece solo con Convenio. ¿Es elegible?
- Vivienda VIS y VIP es línea de OxI-R (artículo 4 del Decreto 1389), pero el Anexo 1 no tiene
  sección para ella. ¿Con qué requisitos sectoriales se evalúa? Hasta saberlo no se ofrece al
  crear el proyecto (`lineasAdmitidas` en `src/features/catalogos/lineas-inversion.ts`).
- Los municipios PDET que no son ZOMAC son elegibles en la modalidad ordinaria solo en Convenio
  (Anexos 20 y 21). En Fiducia, los Anexos 7 y 10 piden ZOMAC.

Relación con otros planes: esto adelanta el "corpus normativo" que la fase 3 de
[Chat del expediente: siguientes fases](2026-12-chat-expediente-siguientes-fases.md) lista como
motivo para un RAG. Con secciones y una herramienta de lectura, no hace falta RAG para este
tamaño.
