# Documentación

El `README.md` de la raíz cubre stack, estructura, entorno local y convenciones. Aquí va lo que
no cabe ahí: cómo funciona cada parte, por qué se decidió así y qué falló.

## Cómo se organiza

Las carpetas clasifican por **función del documento**, no por el cambio que lo originó. Cada una
se crea con su primer documento.

| Carpeta | Qué contiene |
|---|---|
| `arquitectura/` | Cómo funciona hoy el sistema |
| `producto/` | Comportamiento vigente por dominio (proyectos, evaluaciones…) |
| `referencia/` | Consulta: modelos, prompts, catálogos, tablas |
| `operaciones/` | Runbooks, configuración externa, procedimientos manuales |
| `decisiones/` | Decisiones técnicas todavía vigentes y su porqué |
| `incidentes/` | Fallos con diagnóstico o medidas reutilizables |
| `planes/` | Propuestas no implementadas o trabajo abierto |
| `archivo/` | Cambios ya completados; **no** son fuente de verdad |

## Reglas

1. Un documento empieza con un único título `#`.
2. `arquitectura/` y `producto/` describen el estado actual, nunca una cronología. El relato de
   cómo se llegó ahí va a `archivo/` o queda en Git.
3. Las series temporales llevan prefijo `AAAA-MM` (`incidentes/2026-12-storage-subida-42p10.md`).
4. Un plan no implementado vive en `planes/`, no en `arquitectura/`. Al implementarse, lo
   vigente pasa a `arquitectura/` o `producto/` y el plan se archiva.
5. Todo documento nuevo se enlaza desde este índice en el mismo cambio.
6. Al mover o renombrar un documento o un archivo de código citado, se actualizan los enlaces en
   el mismo cambio. Los documentos que registran un momento (`archivo/`, `incidentes/`) conservan
   las rutas de su fecha.
7. Una ruta de otro repositorio lleva su nombre como prefijo (`otro-repo:lib/archivo.ts`).
8. `pnpm docs:check` (incluido en `pnpm quality`) hace cumplir las reglas 1, 5 y 6: un único
   título, enlaces locales que existen, todo documento enlazado en este índice y rutas citadas
   entre backticks que existen. Una ruta de código vale relativa al documento o por sufijo
   (`features/chat/server/responder.ts` sin el `src/`). Los documentos que registran un momento no
   validan sus rutas de código, y una cita a un archivo eliminado a propósito se declara en
   `CITAS_DE_ARCHIVOS_ELIMINADOS` de `scripts/revisar-docs.ts`.

## Índice

### Arquitectura

- [Los agentes: Hugo conversa y los flujos trabajan](arquitectura/agentes.md)
- [El expediente en el contexto del modelo](arquitectura/expediente-en-el-contexto.md)
- [Conector de Claude: leer y escribir en el Gestor desde Claude por MCP](arquitectura/conector-claude.md)
- [Biblioteca de referencia: anexos de la ART y modelos de la firma en la base](arquitectura/biblioteca-de-referencia.md)

### Producto

- [Proyectos: ficha, cobertura y plazos de revisión](producto/proyectos.md)
- [Expediente: versiones de documentos y carpeta de Google Drive](producto/expediente.md)
- [Alcance: qué cubre el proyecto y quién decidió cada cambio](producto/alcance.md)
- [Ideación: agente de ideación y validador](producto/ideacion.md)
- [Formatos del expediente: Hugo llena las plantillas de la ART](producto/formatos.md)
- [Certificados de la entidad territorial: Hugo los redacta con el expediente](producto/certificados.md)
- [Documentos de Hugo: fichas, cartas e informes descargables](producto/documentos-de-hugo.md)
- [Formulación: agente formulador, validador y documento técnico](producto/formulacion.md)
- [Modelo MGA: el proyecto como datos](producto/modelo-mga.md)
- [Presupuesto: de dónde sale cada cifra y cómo se suma](producto/presupuesto.md)
- [Matriz de riesgos que sustenta el rubro contingente](producto/riesgos-del-contingente.md)
- [Requisitos a lo largo del ciclo: etapas, excepciones y observaciones de la radicación](producto/requisitos.md)
- [Agentes de Estructuración y Formulación: hilos con Hugo](producto/agentes-de-fase.md)
- [Criterios por línea de inversión: lo que Hugo aprende de proyectos aprobados y de los evaluadores](producto/criterios.md)
- [Novedades: qué hay de nuevo en la app](producto/novedades.md)

### Referencia

- [Precios de acuerdos marco de Colombia Compra Eficiente](referencia/precios-acuerdos-marco.md)
- [Precios unitarios de referencia de las gobernaciones](referencia/precios-unitarios-gobernaciones.md)
- [Honorarios de las gobernaciones en SECOP II](referencia/honorarios-gobernaciones.md)
- [Formularios de la MGA Web: campos, límites y comportamiento](referencia/formularios-mga-web.md)

### Operaciones

- [Tests contra Postgres real](operaciones/tests-contra-postgres.md)
- [Quién entra a la app y quién administra](operaciones/accesos.md)
- [Archivos en Cloudflare R2: configurar el bucket y pasar los de Supabase](operaciones/archivos-en-r2.md)
- [Google Drive: cuenta de servicio para leer las carpetas del expediente](operaciones/google-drive.md)
- [Medir a Hugo en los hilos del proyecto con preguntas de respuesta conocida](operaciones/eval-chat.md)
- [Conector de Claude: activarlo y conectar a una persona](operaciones/conector-claude.md)
- [Probar el conector de Claude con un modelo](operaciones/probar-conector-con-un-modelo.md)
- [Cuando Hugo no responde: saldo de DeepInfra y worker local](operaciones/hugo-no-responde.md)
- [Leer las trazas de producción en Langfuse](operaciones/trazas-langfuse.md)

### Decisiones

- [2026-12 El chat de cartera corre en un route handler, no en Inngest](decisiones/2026-12-chat-en-route-handler.md)
- [2026-12 Hugo llena el formulario de nuevo proyecto desde un route handler](decisiones/2026-12-lectura-expediente-en-route-handler.md)
- [2026-12 Catálogo de requisitos por modalidad, opción y fase](decisiones/2026-12-catalogo-por-modalidad-opcion-fase.md)
- [2026-12 Evaluación por votación de tres corridas](decisiones/2026-12-evaluacion-por-votacion.md)
- [2026-12 Comprobaciones por requisito y tipología del proyecto](decisiones/2026-12-comprobaciones-por-requisito.md)
- [2026-12 Los documentos de formulación se escriben en LaTeX y se compilan en un servicio aparte](decisiones/2026-12-documentos-en-latex.md)
- [2026-12 Un solo agente que conversa y flujos fijos, sin orquestador de subagentes](decisiones/2026-12-un-agente-con-flujos-durables.md)
- [2026-12 Hugo se usa desde Claude por MCP, y desde ahí se escribe casi todo menos aprobar](decisiones/2026-12-claude-por-mcp.md)
- [2027-01 Hugo busca por palabras, sin embeddings](decisiones/2027-01-busqueda-sin-embeddings.md)
- [2027-01 Lo que se le muestra a Hugo en un chat no es un soporte](decisiones/2027-01-archivos-del-chat.md)

### Planes

- [2027-01 Cargar la MGA Web con una extensión de Chrome](planes/2027-01-cargar-la-mga-web.md)
- [2027-01 Skills y formularios del conector de Claude: qué está hecho y qué falta probar](planes/2027-01-skills-y-formularios-en-claude.md)
- [2026-12 Mejoras de Hugo a partir de cinco expedientes MGA](planes/2026-12-hugo-cinco-expedientes-mga.md)

- [2026-12 Calidad de los agentes de creación de proyectos y casos de referencia](planes/2026-12-calidad-agentes-proyectos.md)
- [2026-12 Chat del expediente: siguientes fases y qué reutilizar de otro proyecto](planes/2026-12-chat-expediente-siguientes-fases.md)
- [2026-12 Biblioteca de referencia con los formatos de Aliados Oxi](planes/2026-12-biblioteca-referencia-aliados-oxi.md)
- [2026-12 Gestión de los datos de referencia desde la app](planes/2026-12-gestion-de-datos-desde-la-app.md)
- [2026-12 Agentes de fase con hilos, herramientas y ficha viva](planes/2026-12-agentes-de-fase-con-hilos.md)
- [2026-12 Presupuesto y cronograma en Estructuración](planes/2026-12-presupuesto-y-cronograma-en-estructuracion.md)
- [2026-12 Expediente indexado en Postgres: búsqueda sin cargar el texto y hojas en celdas](planes/2026-12-expediente-indexado-en-postgres.md)
- [2026-12 Modelo central MGA: el proyecto como datos y los documentos como vistas](planes/2026-12-modelo-central-mga.md)
- [2026-12 Escritorio del proyecto: Hugo al centro y el proyecto en carpetas](planes/2026-12-escritorio-del-proyecto.md)
- [2026-12 Un solo chat con Hugo: Ideación entra en los hilos del proyecto](planes/2026-12-un-solo-chat-con-hugo.md)
- [2026-12 Hugo conversacional: un asistente por proyecto, etapas como mapa y no como puertas](planes/2026-12-hugo-conversacional.md)
- [2026-12 Marco lógico estructurado, coherencia y respaldo de cada dato](planes/2026-12-marco-logico-y-coherencia.md)
- [2026-12 Revisión de la estructura: OxI, OxI-R y MGA, con plan por prioridades](planes/2026-12-revision-estructura-oxi-mga.md)
- [2026-12 Hugo ejecuta código: piloto en Ideación y Estructuración con Docker local](planes/2026-12-hugo-ejecuta-codigo.md)
- [2026-12 Hugo en expedientes grandes: respaldo de lo que afirma, datos estructurados y memoria](planes/2026-12-hugo-en-expedientes-grandes.md)
- [2026-12 Proyectos en varios departamentos: ficha hecha, faltan certificados, formatos y presupuesto](planes/2026-12-varios-departamentos.md)
- [2026-12 Alcance vigente: lo que decidió el equipo manda sobre los documentos viejos](planes/2026-12-alcance-vigente.md)
- [2026-12 Ideas de DeepSeek Harness para Hugo: qué se tomó, qué se descartó y qué falta](planes/2026-12-ideas-de-deepseek-harness.md)

### Incidentes

- [2026-12 Hugo leyó un cronograma con la herramienta y lo pintó a mano](incidentes/2026-12-cronograma-pintado-con-codigo.md)
- [2026-12 Un turno largo se perdió completo a los 300 segundos](incidentes/2026-12-turno-largo-perdido-a-los-300-segundos.md)
- [2026-12 Un cronograma corrido perdió tres hojas y dejó cortas las barras](incidentes/2026-12-cronograma-corrido-con-barras-cortas.md)
- [2026-12 El equipo corrigió sedes y equipos tres veces y las cifras quedaron solo en la tarjeta de la idea](incidentes/2026-12-correcciones-solo-en-la-tarjeta.md)
- [2026-12 Hugo cerró cinco respuestas con la misma advertencia, tres después de que el equipo la explicó](incidentes/2026-12-hugo-repetia-la-misma-advertencia.md)
- [2026-12 El equipo dejó las instrucciones en audios y Hugo no los puede oír](incidentes/2026-12-audios-que-hugo-no-oye.md)
- [Una solicitud de cotización perdió condiciones al cambiar de versión](incidentes/2026-12-solicitud-con-condiciones-perdidas.md)
- [2026-12 Las trazas del chat no decían quién escribió](incidentes/2026-12-trazas-sin-autor.md)
- [2026-12 Un prepliego y su Excel salieron sin tildes ni eñes](incidentes/2026-12-documentos-sin-tildes.md)
- [2026-12 Ideas casi vacías y palabras mal escritas con DeepSeek](incidentes/2026-12-ideas-casi-vacias-con-deepseek.md)
- [2026-12 Hugo dijo que unas barras habían quedado verdes y seguían grises](incidentes/2026-12-hugo-dijo-que-un-cambio-quedo-y-no.md)
- [2026-12 Ideación interrumpida por dos textos de la misma versión](incidentes/2026-12-ideacion-textos-concurrentes.md)
- [2026-12 Subida de documentos falla con `42P10` en Supabase local](incidentes/2026-12-storage-subida-42p10.md)
- [2026-12 La revisión humana de una evaluación no se refleja hasta recargar](incidentes/2026-12-revision-evaluacion-estado-desfasado.md)
- [2026-12 En producción ninguna función de Inngest corre: la app nunca se sincronizó](incidentes/2026-12-inngest-sin-sincronizar-en-produccion.md)
- [2026-12 Con DeepSeek, Hugo no usa herramientas en el hilo de la idea](incidentes/2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md)
- [2026-12 Al crear un proyecto desde el expediente, Hugo no pudo responder: repitió un cambio hasta el tope](incidentes/2026-12-entrevista-cortada-por-cambios-repetidos.md)
- [2026-12 Una ideación falló con "invalid status code: 500" porque un deploy cambió sus pasos a mitad de la corrida](incidentes/2026-12-ideacion-cortada-por-deploy.md)
- [2026-12 En Consultas, Hugo anunció un documento en PDF y Word y no lo generó: la llamada se cortó en el tope de salida](incidentes/2026-12-documento-cortado-en-consultas.md)
- [2026-12 El egress de Supabase subió a 1,9 GB en un día: lecturas repetidas del texto del expediente y de los originales](incidentes/2026-12-egress-de-supabase.md)
- [2026-12 En el hilo de la idea, Hugo perdió su respuesta por llamar a una herramienta después de escribirla](incidentes/2026-12-respuesta-descartada-por-herramienta-final.md)
- [2026-12 La plantilla MGA no se llenó: "could not parse the response" porque la respuesta se cortó en el tope de salida](incidentes/2026-12-plantilla-mga-cortada-en-el-tope-de-salida.md)
- [2026-12 Al crear un proyecto, todos los archivos fallaron con "Server Action was not found": la pestaña era de un deploy anterior](incidentes/2026-12-subida-con-pestana-de-deploy-anterior.md)
- [2026-12 La memoria del proyecto se detuvo sin avisar: el resumen estaba lleno y cada actualización se descartaba](incidentes/2026-12-memoria-del-proyecto-detenida.md)
- [2026-12 Al crear un proyecto, Hugo dijo que no tenía acceso a la carpeta de Drive: la entrevista no podía abrir archivos](incidentes/2026-12-entrevista-sin-acceso-a-los-archivos.md)
- [2026-12 En el chat de Ideación, Hugo recibió un correo cortado, no vio la carpeta de Drive y cruzó mal dos cuadros](incidentes/2026-12-mensaje-cortado-y-cruce-a-ojo-en-ideacion.md)
- [2026-12 El validador de ideas aprobaba en segundos sin buscar fallas](incidentes/2026-12-validador-aprobaba-sin-revisar.md)
- [2026-12 El validador de ideas daba por buenas cifras y fuentes que nadie había comprobado](incidentes/2026-12-validador-daba-por-buenas-cifras-sin-respaldo.md)
- [2026-12 Al armar el presupuesto con DeepSeek, algunos precios se perdían sin aviso y las cantidades por municipio salían mal](incidentes/2026-12-precios-perdidos-por-el-identificador.md)
- [2026-12 Al retomar una cotización de otro chat, Hugo perdía avisos, archivos y la región](incidentes/2026-12-hugo-retomaba-mal-otro-chat.md)
- [2026-12 La memoria del proyecto daba por hecho lo que el equipo deshizo o nunca confirmó](incidentes/2026-12-memoria-daba-por-hecho-lo-que-no-quedo.md)
- [2026-12 Las citas con página no se cotejaban: el dictamen reclamaba un número de página y los corchetes llegaban a la MGA](incidentes/2026-12-citas-con-pagina-sin-cotejar.md)
- [2026-12 Pidieron una ficha para una reunión y Hugo cambió la idea del proyecto](incidentes/2026-12-pidieron-una-ficha-y-cambio-la-idea.md)
- [2026-12 Hugo no sabía lo que el equipo decidió en Claude: seguía con un municipio y unas sedes que ya habían salido](incidentes/2026-12-hugo-no-sabia-lo-decidido-en-claude.md)

### Archivo

- [2026-12 LaTeX propio de Hugo: qué se midió antes de publicarlo](archivo/2026-12-latex-propio-de-hugo.md)
- [2026-12 Investigación, evidencias y precios en Hugo](archivo/2026-12-investigacion-y-precios.md)
- [2026-12 Expediente que no cabe en una llamada: priorizar y descartar la referencia](archivo/2026-12-expediente-que-no-cabe.md)
- [2026-12 Expediente sincronizado desde Google Drive](archivo/2026-12-expediente-desde-google-drive.md)
- [2026-12 Separar el expediente de la feature `proyectos`](archivo/2026-12-separar-expediente-de-proyectos.md)
- [2026-12 Búsqueda en internet de Hugo: qué se cambió y qué se midió](archivo/2026-12-busqueda-en-internet.md)
- [2026-12 Presupuesto con DeepSeek: qué se midió, qué falló y qué se cambió](archivo/2026-12-presupuesto-con-deepseek.md)
