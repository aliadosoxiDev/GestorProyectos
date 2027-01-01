# Gestor de Proyectos — Aliados Oxi

Herramienta interna para formular proyectos de inversión pública (MGA) con agentes de IA.
Primera línea: **Obras por Impuestos para la Reconstrucción**.

## Stack

| Capa | Herramienta |
|---|---|
| App | Next.js 16 (App Router, Cache Components) + Tailwind 4 |
| Datos | Supabase Postgres + **Drizzle ORM** (migraciones con `drizzle-kit`) |
| Auth y archivos | Supabase Auth (Google y correo + contraseña, cuentas por invitación) + Supabase Storage (bucket privado), u opcionalmente [Cloudflare R2](docs/operaciones/archivos-en-r2.md) |
| IA | AI SDK 7. Según `IA_PROVEEDOR`: Claude (Sonnet 5.5 / Haiku 5.5), DeepSeek en DeepInfra o un worker local (ver [los agentes](docs/arquitectura/agentes.md)) |
| Orquestación | Inngest (pasos durables, reintentos, revisión humana) |
| Observabilidad | Langfuse vía OpenTelemetry |

## Estructura

```
src/
  app/                      Solo rutas: páginas, layouts y route handlers
  components/               UI genérica (documentos/, estado/, hugo/, layout/, preferencias/, providers/, ui/) sin dominio. No importa de features/
  db/
    index.ts                Cliente Drizzle
    expediente.ts           Consultas del expediente vigente que comparten los `data/` de varias features
    proyecto-existe.ts      La consultan las acciones de `proyectos/` y de `expediente/`
    schema/                 Un archivo por entidad + relaciones.ts; index.ts los reúne
  features/<nombre>/
    actions.ts              Server Actions ("use server"): validan sesión y entrada, orquestan
    domain/                 Reglas de negocio puras cuando la feature las necesita
    data/                   Consultas Drizzle, un archivo por operación (crear-proyecto.ts…)
    server/                 Terceros y orquestación: IA, Storage, servicios externos
    components/ hooks/      UI de la feature (puede ir al navegador)
    schemas.ts  types.ts    Zod y tipos, seguros para el cliente
    <modulo>.ts             Lógica que no es regla de negocio: armado de hilos y mensajes, texto
                            para los agentes, canales de Realtime
  inngest/                  Cliente, eventos tipados y funciones (solo orquestan)
  lib/
    ai/                     Modelos por rol (`models.ts`), modelos elegibles, OCR, reparto del expediente y `herramientas/` (búsqueda, fuentes públicas y precios)
    documentos/             Utilidades DOCX y XML. Extracción de texto de PDF, Word, PowerPoint, Excel, CSV, capas de mapa (shapefile) y texto plano
    esfuerzos.ts            Niveles de esfuerzo y opción de modelo, compartidos por el chat y los agentes
    auth.ts                 requireUser(): sesión + lista de correos autorizados
    rol-de-correo.ts        Rol del correo en la tabla `accesos` (lo usa auth.ts)
    storage.ts              Bucket privado de documentos: rutas, URL firmadas y operaciones
    almacen/                Dónde están los archivos: Supabase Storage o un bucket S3 como Cloudflare R2
    subir-archivo.ts        Subida del navegador con la URL firmada
    supabase/               Clientes server / browser / admin
    telemetria/             Langfuse + OpenTelemetry y el filtro de contenido para un Langfuse remoto
    rutas-publicas.ts       Única lista de rutas accesibles sin sesión
  proxy.ts                  Refresco de sesión y redirección a /login
test/arquitectura.test.ts   Reglas de estructura que hace cumplir el build
test/migraciones.test.ts    Integridad del journal de Drizzle
test/db/                    Base desechable y fixtures de los tests contra Postgres (*.db.test.ts)
docs/                       Arquitectura, decisiones, incidentes y planes (índice en docs/README.md)
contenido/acuerdos-marco/   Catálogos de precios de Colombia Compra Eficiente (`pnpm acuerdos:actualizar`)
contenido/precios-unitarios/ APU de referencia de las gobernaciones (`pnpm precios-unitarios:actualizar <departamento>`)
contenido/requisitos/       Carga inicial del catálogo de requisitos (JSON). Luego se edita en /requisitos
drizzle/                    Migraciones SQL generadas
scripts/                    seed.ts, con-entorno.ts (guardia de entornos de BD) y entorno local
supabase/config.toml        Supabase local (CLI): puertos, bucket y Auth; sin migraciones propias
services/latex/             Servicio de compilación LaTeX (Docker, desplegado en Render): clase `hugo`, API y documento de prueba
services/codigo/            Imagen de Docker donde Hugo ejecuta Python (piloto, solo local, sin red)
render.yaml                 Blueprint de Render para services/latex (solo cambios en esa carpeta lo redespliegan)
infra/langfuse/             Langfuse local en Docker Compose (solo desarrollo)
infra/searxng/              SearXNG local en Docker Compose: búsqueda en internet del worker local (solo desarrollo)
```

`src/features/conversaciones/` reúne la creación y consulta de hilos, lo común a sus
mensajes (títulos, espera de respuesta, respuestas sugeridas), la selección de modelo,
los pasos de trabajo de Hugo y los componentes que comparten los agentes de las distintas
fases. No depende de ninguna otra feature. También arma los documentos de Hugo en PDF, Word y
Excel (`server/generar-documento.ts` y los que usa). Los mensajes de las tres etapas se guardan en
`mensajes_fase` (`agentes/mensajes.ts`), y los de Ideación van atados a una versión de la idea. Lo que
se escribió en Ideación antes del chat común sigue en `mensajes_hilo` y se lee de ahí
(`ideacion/mensajes-hilo.ts`). Las
operaciones de edición y revisión de una idea, y los hallazgos que se suman a su informe,
siguen en `ideacion/`.

`src/features/expediente/` reúne los documentos de cada proyecto: versiones, texto extraído, índice
de búsqueda, las herramientas con que los agentes los leen y la carpeta de Google Drive. No depende
de `proyectos/`, que es la que lo usa. El asistente de creación se queda en `proyectos/` aunque lea
archivos, porque llena el formulario antes de que exista un expediente.

`src/features/catalogos/` reúne las listas fijas de la normativa y del territorio: modalidades,
opciones de vinculación, fases, líneas de inversión, tipologías, tipos de intervención, orígenes,
DIVIPOLA y los municipios ZOMAC. No depende de ninguna otra feature, así que cualquiera puede usarla.
Los datos de la DIVIPOLA están en `contenido/divipola.json` porque `src/lib/territorio.ts` también los usa.

`src/features/evaluacion-economica/` calcula con el modelo MGA y el presupuesto el flujo
económico, los indicadores de decisión, la sensibilidad, el cuadre de las fuentes de financiación
y la regionalización (ver [Modelo MGA](docs/producto/modelo-mga.md#evaluación-económica-y-programación)).
Va aparte de `mga/` porque `mga/` no puede depender de `presupuesto/`. Los parámetros del DNP se
cargan desde `contenido/parametros-evaluacion.json` con `pnpm db:seed`.

`src/features/biblioteca/` gestiona la pantalla `/biblioteca` y la carga, extracción,
clasificación y edición de los documentos que sube el equipo. Sus operaciones de gestión
usan la tabla `documentos_biblioteca`.

`src/features/referencia/` ofrece el índice, los textos y el acceso a los originales, todo
desde `documentos_biblioteca`: los anexos de la ART, los catálogos MGA del DNP y lo que sube el equipo. Los
agentes reciben los documentos según su columna `usos` (ver
[Biblioteca de referencia](docs/arquitectura/biblioteca-de-referencia.md)).

## Entorno local

Requiere Docker en marcha. La CLI de Supabase va como dependencia de desarrollo
(`pnpm exec supabase …`), así que no hace falta instalarla aparte.

```bash
pnpm install
pnpm supabase:start     # Postgres, Auth, Storage, Studio y Mailpit; crea el bucket `documentos`
pnpm supabase:env       # escribe las variables del Supabase local en .env.local
pnpm supabase:setup     # migraciones de Drizzle + catálogo de requisitos (URL local fija)
pnpm langfuse:start     # opcional: Langfuse local (genera infra/langfuse/.env con sus claves)
pnpm langfuse:env       # opcional: conecta la app a ese Langfuse
pnpm searxng:start      # opcional: buscador para el worker local (SEARXNG_URL en .env.local)
pnpm codigo:construir   # opcional: imagen donde Hugo ejecuta Python en los chats (CODIGO_IMAGEN en .env.local)
pnpm latex:start        # opcional: compilador LaTeX y Pandoc para Formulación, chat y agentes (LATEX_URL en .env.local)
```

Luego completa a mano en `.env.local` lo que no es de Supabase (`ANTHROPIC_API_KEY`,
`INNGEST_DEV=1`…) y arranca en dos terminales `pnpm dev` y `pnpm inngest:dev`.

| Servicio | URL |
|---|---|
| API de Supabase | `http://127.0.0.1:56321` |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:56322/postgres` |
| Studio | `http://127.0.0.1:56323` |
| Correos de Auth (Mailpit) | `http://127.0.0.1:56324` |
| Langfuse | `http://localhost:3033` (usuario y clave: `pnpm langfuse:credentials`) |
| Inngest Dev Server | `http://localhost:8288` |
| SearXNG | `http://localhost:8890` |
| Compilador LaTeX | `http://localhost:8891` (`pnpm latex:piloto` compila el documento de prueba) |

Los puertos 563xx, 3033, 8890 y 8891 no chocan con otros proyectos locales (543xx, 553xx, 3031, 3032).

- **Esquema**: lo crean las migraciones de Drizzle, igual que en remoto. `supabase/migrations/`
  no existe a propósito: dos sistemas de migraciones sobre la misma base terminan chocando.
  Después de `pnpm db:generate`, aplica con `pnpm supabase:setup` (migraciones y seed) o con
  `pnpm db:migrate` seguido de `pnpm db:seed`. El seed solo inserta los requisitos que faltan: el
  catálogo se edita en la app (`/requisitos`), por quien sea `admin` en la tabla `accesos` o esté en
  `ADMIN_EMAILS` (ver [accesos](docs/operaciones/accesos.md)).
- **Correo y contraseña en local**: no hay registro público. Invita tu correo desde Studio
  (*Authentication → Add user → Send invitation*) y abre el enlace en Mailpit
  (`http://127.0.0.1:56324`), donde también llegan los de recuperación. Cualquier correo invitado entra.
- **Login con Google en local**: crea un cliente OAuth de desarrollo en Google Cloud con la URI de
  redirección `http://127.0.0.1:56321/auth/v1/callback` y pon sus credenciales en `supabase/.env`
  (`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` y `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`); luego
  `pnpm supabase:stop && pnpm supabase:start`.
- **Langfuse local** recibe el contenido completo de prompts y documentos. Un Langfuse remoto
  solo recibe la medición (modelo, tokens, tiempos y errores sin su mensaje): lo filtra
  `src/lib/telemetria/sin-contenido.ts` según `LANGFUSE_BASE_URL`. Para depurar en producción,
  `LANGFUSE_CONTENIDO=true` manda también el contenido al remoto. Quitarla al terminar, porque
  Langfuse guarda esos documentos según su retención. `pnpm langfuse:env` se
  niega a escribir en `.env.local` si la base o Supabase no son locales, y `pnpm langfuse:env:off`
  quita sus variables.
- **Tests contra Postgres**: `pnpm test:db` corre los `*.db.test.ts` en una base desechable del
  Supabase local (ver `docs/operaciones/tests-contra-postgres.md`).
- **Otros comandos**: `pnpm supabase:status` (URLs y llaves), `pnpm supabase:stop` (conserva los
  datos), `pnpm supabase:reset` (borra base, usuarios y archivos y vuelve a correr `setup`),
  `pnpm langfuse:status`, `pnpm langfuse:stop`. Para borrar los datos de Langfuse:
  `docker compose -p gestor-proyectos-langfuse down -v`.

## Puesta en marcha con Supabase remoto

1. **Supabase**: crea el proyecto y activa los proveedores Google y Email en
   *Authentication → Providers*. En Email, deja *Confirm email* activo y pon la longitud mínima de
   contraseña en 8. Desactiva el registro público y carga la plantilla de invitación como explica
   [accesos](docs/operaciones/accesos.md). En *URL Configuration* agrega `http://localhost:3000/**` (y el dominio de
   producción con `/**`) a las URLs de redirección: la recuperación vuelve a `/auth/callback?next=…`.
   El SMTP por defecto de Supabase solo envía unos pocos correos por hora: en producción configura
   uno propio en *Authentication → Emails → SMTP Settings*.
2. **Variables**: `cp .env.example .env.local` y complétalas, incluida `DB_ENVIRONMENT=development`.
3. **Base de datos**:
   ```bash
   pnpm install
   pnpm db:migrate     # aplica drizzle/*.sql
   pnpm db:seed        # carga contenido/requisitos y crea el bucket privado
   ```
4. **Desarrollo** (dos terminales):
   ```bash
   pnpm dev
   pnpm inngest:dev    # Dev Server de Inngest en http://localhost:8288
   ```

## Flujo actual (hito 1)

1. Crear proyecto → subir expediente (directo del navegador a Storage con URL firmada).
2. *Evaluar completitud* → evento `evaluacion/solicitada` → función Inngest `evaluar-completitud`:
   - descarga los documentos y llama al agente evaluador (salida estructurada con Zod),
   - guarda un veredicto por requisito, riesgos y borrador de carta a la entidad,
   - queda esperando revisión, sin límite de tiempo. Lo que decida una persona lo registra otra función,
     `registrar-decision` (`evaluacion/decision`),
  - mientras corre se puede **detener** desde su panel (`evaluacion/cancelada`).

3. *Hugo*: un panel a la izquierda del detalle, junto al escritorio con las carpetas del proyecto, con los hilos del proyecto. Todo el equipo los ve,
   Hugo contesta en vivo desde Inngest, lee el expediente con herramientas y cambia el proyecto
   desde ahí (ver `docs/producto/agentes-de-fase.md`). En la página de inicio, el chat de cartera
   sobre todos los proyectos (ver `docs/decisiones/2026-12-chat-en-route-handler.md`).
4. *Ideación* (`docs/producto/ideacion.md`) y *Formulación* (`docs/producto/formulacion.md`): el
   agente formulador redacta el documento técnico por capítulos, el validador lo revisa y el
   servicio LaTeX arma el PDF para la revisión humana.

## Convenciones

- **Por feature y por rol.** `data/` habla solo con nuestra base de datos (Drizzle);
  `server/` habla con terceros (IA, Storage, Inngest) y compone pasos. Un módulo que
  lee la BD y luego llama a un proveedor va en `server/`. Las features solo dependen
  de las declaradas en `DEPENDENCIAS` de `test/arquitectura.test.ts`.
- **Cada tabla tiene una feature dueña** (`TABLAS`, en la misma prueba). Cualquiera puede
  leerla, pero solo la dueña la escribe. Otra feature guarda llamando a una operación de la
  dueña, que recibe la transacción si hace falta: por ejemplo, Certificados y Formatos
  registran sus archivos con `expediente/data/registrar-documento-generado.ts`.
- **Reglas de negocio.** En `domain/` van los cálculos, validaciones, estados y
  conversiones de datos del negocio, sin efectos externos (lo que Hugo puede editar,
  cómo se vuelve presupuesto lo que propone el agente, qué citas valen). En ejecución
  solo dependen de otros módulos de dominio, Zod, `node:crypto`, `features/catalogos/`
  y las utilidades puras de `lib/` (`url`, `formato`, `texto`, `hojas-calculo`, `capas-mapa`). Se
  permiten tipos compartidos con `import type`. Ver `src/features/presupuesto/domain/`.
  Que un módulo sea puro no basta para llevarlo a `domain/`: el texto para la interfaz o
  para un modelo, los contratos con Realtime, Storage o el navegador y las utilidades
  genéricas se quedan en la raíz de la feature. Por ejemplo, `presupuesto/texto-agentes.ts`
  (cómo leen el presupuesto los agentes), `agentes/trabajo.ts` (los pasos de Hugo que ve
  la interfaz), `expediente/canal-drive.ts` (el canal del popup de OAuth) y
  `biblioteca/slug.ts` (utilidad genérica).
- **Sesión en el punto de entrada.** Las páginas, route handlers y cada Server Action
  llaman a `requireUser()` antes de usar `data/` o `server/`. En una página va en el
  componente que lee los datos: la del layout no protege a la página. Los módulos de `data/` no validan
  sesión para que Inngest pueda reutilizarlos. Las tablas tienen RLS activo sin
  políticas, así que la llave pública de Supabase no puede leerlas.
- **Fronteras cliente/servidor.** Todo `data/` y `server/` empieza con
  `import "server-only"`. ESLint impide que `components/`, `hooks/` y la raíz de cada
  feature importen código de servidor (los `import type` sí se permiten).
- **Imports profundos, sin barriles**: `@/features/proyectos/data/crear-proyecto`,
  nunca un `index.ts` que reexporte. La única excepción es `src/db/schema/index.ts`.
  Dentro de una misma feature los imports son relativos (`../domain/calculo`). Hacia
  otra feature, con `@/`.
- **Cambios de esquema**: edita `src/db/schema/<entidad>.ts` → `pnpm db:generate` →
  revisa el SQL → `pnpm db:migrate` → `pnpm db:seed`. El seed va después de cada migración
  porque el catálogo de requisitos depende del esquema (una lista por modalidad, opción y fase):
  sin él, la evaluación falla con "No hay requisitos cargados". En producción,
  `db:migrate:prod` seguido de `db:seed:prod`. No uses `supabase migration`. CI falla si el
  esquema cambia sin su migración. Para SQL a mano (índices, backfills) usa
  `pnpm db:generate:custom` y llena el archivo vacío que crea: nunca edites el journal.
- **Entornos de BD**: cada archivo `.env*` declara `DB_ENVIRONMENT`. `db:migrate`,
  `db:studio` y `db:seed` se niegan a tocar producción; sus variantes `:prod` leen
  `.env.produccion` y exigen `CONFIRMAR_PRODUCCION=si pnpm db:migrate:prod`.
- **IA**: los modelos se eligen por rol en `src/lib/ai/models.ts`. Contexto estable
  (catálogo, documentos) va primero y marcado con `CACHE` para abaratar relecturas.
  Para probar sin gastar API, `IA_PROVEEDOR=local` en `.env.local` usa el worker
  local compatible con OpenAI (`IA_LOCAL_URL`, ver `.env.example`). El modelo y el
  contexto se leen del worker (`/v1/models` y `/status`, cada 30 s), así que basta con
  cambiar de modelo en Splash.
  Volver a Claude es poner `IA_PROVEEDOR=anthropic` y reiniciar `pnpm dev`.
  Con `IA_PROVEEDOR=deepinfra` todos los agentes usan DeepSeek V4.1 Flash en DeepInfra
  (`DEEPINFRA_API_KEY`). Claude queda solo para el OCR de PDF escaneados e imágenes
  (`src/lib/ai/ocr.ts`, Haiku, al extraer el texto) y para mirar los PDF que Hugo diseña
  (`modeloVision` en `src/lib/ai/models.ts`), y la búsqueda en internet va por
  Tavily (`TAVILY_API_KEY`). Si falla, usa SearXNG cuando está configurado. Fuera de producción
  usa SearXNG aunque haya llave, salvo con `BUSCADOR_WEB=tavily`.
- **Investigación web**. Claude, DeepSeek y el worker con búsqueda pueden consultar
  el catálogo de Datos Abiertos y hasta cinco filas por consulta, y abrir HTML,
  tablas, PDF por página o frase y Excel por hoja o frase. En PDF horizontales el lector usa las coordenadas
  para separar columnas. Con `tablas` muestra hasta 20 filas numéricas por lectura
  con valores en notación colombiana. Es una heurística, conviene revisar encabezados,
  unidades y totales en el original.
  Cada fragmento leído lleva un identificador derivado de URL, página y texto.
  Ideación coteja la cita y Presupuesto comprueba que el importe esté en el
  fragmento indicado. Ambas herramientas enlazan la página física. Las fuentes nativas de Claude
  sin lectura se identifican aparte. La cita se acepta tal cual o, si el modelo corrigió
  tildes, mayúsculas o comillas, sin esas diferencias. El cotejo no verifica la
  interpretación, pero una cifra del dato que no está en la cita queda anotada en el hallazgo.
  `pnpm eval:investigacion <proyectoId...>` investiga proyectos reales sin tocar la base
  y reporta qué parte de los hallazgos conserva su cita, cuántos pasan a *Sin confirmar*
  y, con `--esperados`, si el informe trae los datos que debería. Gasta búsquedas y tokens.
  `consultar_inversion_publica` consulta SECOP I, procesos y contratos de SECOP II,
  planes anuales de adquisiciones, órdenes de la Tienda Virtual y cuatro conjuntos
  del DNP. `proyectos` acepta municipio o departamento: trae los BPIN del
  territorio desde la localización del DNP (xikz-44ja, hasta 5.000, los más
  recientes primero) y luego sus datos básicos. El texto libre se busca en la
  localización. `obrasPorImpuestos` deja solo los proyectos con tipo "Obras por
  Impuestos" (unos 1.900, todos a cargo de la ART) y en `ejecucion` la fuente de
  financiación con ese nombre. `sector` usa los 30 sectores del DNP. Usa el BPIN
  para `ejecucion` y `contratos_bpin`, uno o hasta cinco por consulta, los de una
  página de proyectos. Con varios, `ejecucion` suma en Socrata vigente, comprometido,
  obligado y pagado de cada proyecto en una fila, y `contratos_bpin` hace una consulta
  por BPIN con sus tres contratos más recientes. Todos juntos con `in`, el portal tarda
  más de 30 segundos y un proyecto con miles de contratos ocupa toda la página.
  `bpinSinFilas` lista los BPIN sin registros. En Obras por Impuestos los contratos
  suelen quedar fuera porque el contribuyente contrata mediante fiducia. Algunos proyectos de Obras por Impuestos
  no tienen localización y solo aparecen sin filtro de territorio. En SECOP el municipio es el de la entidad compradora.
  Las filas de SECOP traen el orden de la entidad (`orden_entidad`, `ordenentidad`
  u `orden`). Una entidad nacional contrata desde su sede, así que su municipio
  no indica dónde se ejecuta. El dato no es exacto: SECOP II marca como nacional
  a corporaciones regionales como CORPOAMAZONIA.
  Cada fuente escribe distinto el territorio, por ejemplo "Cali", "Santiago de Cali"
  o "Valle del Guamuez/La Hormiga". `src/lib/territorio.ts` reconoce esas formas y
  consulta todas. Con municipios homónimos pide el departamento. Los alias salen de
  comparar las cuatro fuentes con la DIVIPOLA. La Tienda Virtual usa texto libre y
  solo coincide con nombres escritos completos.
  Las consultas devuelven hasta cinco filas con evidencia individual por página
  y consumen una búsqueda. Las filas de Datos Abiertos sirven como antecedentes
  y se excluyen de la asignación automática de precios unitarios.
  `consultar_unspsc` busca clases por tema o código sin llamadas externas.
  El filtro UNSPSC respeta el nivel del código: segmento (2 dígitos), familia (4),
  clase (6) o producto (8). `80110000` cubre la familia 8011 completa.
  `contenido/unspsc.json` es una copia del catálogo de Licitarus derivado de
  SECOP I (f789-7hwg). No certifica códigos de producto ni se actualiza solo.
  En `buscar_web` se pueden limitar hasta cinco dominios. La búsqueda avanzada de
  Tavily reserva dos unidades del presupuesto del turno. Si solo queda una se usa
  la básica. Langfuse registra créditos declarados por la API o, si faltan,
  estimados por modalidad. Los filtros de dominio se mantienen al pasar a SearXNG.
  El lector admite 15 MB, o 48 MB para PDF de dominios gov.co. Con `OCR_WEB=1`
  y llave de Anthropic puede transcribir un PDF escaneado de gov.co por turno
  (hasta 5 MB y 10 páginas). Esto consume tokens adicionales de Anthropic.
  Para comparar búsquedas públicas, ejecuta
  `node --env-file=.env.local --conditions=react-server --import tsx scripts/evaluar-busqueda.ts`.
  Hace tres búsquedas por proveedor configurado y dos consultas de Datos Abiertos.
  Cuenta coincidencias de términos en resultados oficiales, sin medir exactitud factual.
- **Búsqueda por conceptos**. Hugo busca y amplía tramos del texto extraído con
  `buscarEnExpediente` y `leerExpediente`. Solo usa los documentos del turno.
  En biblioteca, `buscarEnReferencia` ordena siempre con BM25, igual que el
  expediente. La búsqueda literal que iba primero acertaba menos. La huella
  del texto permite comprobar la versión antes de ampliar una lectura.
  Las búsquedas devuelven `sinCobertura` con las palabras de la consulta que
  ningún resultado contiene, ni literal ni por concepto, para que el modelo
  diga que los resultados no responden la pregunta completa.
  `leer_pagina` admite `tema`. En `consultar_inversion_publica`, `similaresA`
  compara hasta 40 antecedentes por página dentro de los filtros. Devuelve
  hasta cinco candidatos, no una evaluación de equivalencia técnica.
  Por defecto se ordena con BM25 sobre términos y grupos de conceptos locales.
  `pnpm eval:recuperacion` muestra los aciertos por pregunta sobre la biblioteca.
  Al definir
  `EMBEDDINGS_URL` (URL completa de un servicio compatible con /v1/embeddings)
  y `EMBEDDINGS_MODELO`, el servidor envía la consulta y hasta 24 fragmentos
  de 1200 caracteres al servicio para reordenarlos por similitud coseno. Puede
  incluir texto privado, usa solo un servidor autorizado. La clave opcional es
  `EMBEDDINGS_API_KEY`. Si falla la petición se conserva la clasificación local.
  No se guarda un índice vectorial entre turnos.
  `pnpm fuentes:verificar` comprueba los campos de los nueve conjuntos de
  Datos Abiertos y muestra la última actualización reportada por el portal.
- **Precios de mercado**. Hugo puede usar `comparar_precios` en el chat con referencias
  comparables en COP. Para llevar un precio al mes de destino se multiplica por el
  índice de destino y se divide por el de origen. Se usan los totales nacionales de
  ICOCIV (obras civiles), ICOCED (edificaciones) o IPC (consumo). No se proyectan
  meses ausentes. En el presupuesto la primera referencia válida conserva el precio
  de la fuente, sujeto al descuento habitual del IVA. Las estimaciones y medianas
  se muestran en las observaciones. Desde cuatro referencias se marcan los valores
  fuera de Q1 menos 1,5 rangos intercuartílicos a Q3 más 1,5 rangos, sin excluirlos.
  El equipo revisa las fechas, las especificaciones y la pertinencia del índice.
  Para renovar `contenido/indices-dane.json` ejecuta
  `pnpm indices:actualizar 2026-11 2026-10` con los cortes publicados del IPC y de
  construcción, respectivamente. El script valida los tres anexos antes de escribir.
  Las fuentes y los meses disponibles se incluyen en el archivo generado.
- **Trabajo largo** (llamadas a modelos, documentos grandes) va en funciones de Inngest,
  nunca en una Server Action. Los binarios se usan dentro del mismo `step.run`. Hay dos
  excepciones, que responden en vivo desde un route handler:
  [el chat](docs/decisiones/2026-12-chat-en-route-handler.md) y
  [la lectura del expediente](docs/decisiones/2026-12-lectura-expediente-en-route-handler.md)
  al crear un proyecto.
- **Texto visible**: lo que lee el usuario (páginas, botones, errores, títulos) no usa raya
  (—), semirraya (–), punto y coma ni interpunto (·). Se escribe con punto o coma, y los datos
  se separan con espaciado (`gap-x-*` en un contenedor flex) o, si hace falta una marca, con
  `border-l` y `pl-*`. Los comentarios y `docs/` escriben normal.
  `test/textos-visibles.test.ts` lo hace cumplir.
- **Commits**: `tipo(ámbito): descripción`, en español y en minúscula, sin punto final y en
  menos de 72 caracteres. La descripción dice cómo queda el comportamiento, no qué archivo se
  tocó (`fix(evaluaciones): reintentar no duplica los resultados`). El cuerpo explica el porqué.
  - Tipos: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `ci`, `chore`.
  - Ámbitos: la feature (`proyectos`, `evaluaciones`) o el área (`auth`, `db`, `ui`, `ia`,
    `inngest`, `deps`). Se omite si el cambio es transversal.
- **Calidad**: `pnpm quality` (docs:check, lint sin advertencias, typecheck y Vitest) debe pasar
  antes de subir cambios; CI lo corre junto con el build, gitleaks, Semgrep, la verificación
  de migraciones y `pnpm test:db`. Antes de un push a `main` corre también `pnpm test:db` en
  local, aunque el cambio no toque `data/` ni el esquema: Vercel despliega sin esperar a CI.

## Documentos del chat y de los agentes

En el chat de cartera, el de proyecto y los hilos de Ideación, Estructuración y Formulación,
Hugo puede generar documentos independientes con membrete de Aliados Oxi, ficha resumen,
notas de revisión, tablas, viñetas y firmas. XeLaTeX produce el PDF por defecto y Word
(`.docx`) se arma directo en OOXML con el mismo estilo de Certificados. Actualiza el servicio
con `pnpm latex:start` al cambiar la imagen.
El chat guarda archivos personales en `generados/<usuarioId>/` y los hilos los guardan con el proyecto en `<proyectoId>/generados/`.
Cada descarga requiere sesión y obtiene una URL firmada nueva.

## Pendiente

- Exportar a Word el documento técnico de Formulación (hoy sale en PDF y en su fuente LaTeX).

El trabajo abierto está en `docs/planes/` (ver el [índice](docs/README.md)).
