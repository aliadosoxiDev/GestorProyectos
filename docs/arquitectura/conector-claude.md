# Conector de Claude: leer y escribir en el Gestor desde Claude por MCP

El equipo puede consultar los proyectos desde Claude (web, escritorio, celular o Claude Code). Claude
conversa y razona, y el Gestor le da los datos. El modelo de Hugo no interviene, así que una consulta
no gasta en DeepInfra ni en Anthropic, salvo el OCR de un documento que todavía no tenga texto.

**Hugo es la vía principal y Claude es un extra.** Ningún flujo de la app espera a Claude ni lo necesita. Lo que
Claude escribe lo lee, corrige, rehace y deshace Hugo o el equipo como cualquier otra cosa.

Escribe notas, ideas, certificados, presupuesto, modelo MGA, archivos, propuestas de alcance, y corrige la evaluación y el
documento técnico. Nunca aprueba ni deja una cifra confirmada: eso lo hace una persona en la app. Para
activarlo, ver [la guía](../operaciones/conector-claude.md). El porqué está en
[la decisión](../decisiones/2026-12-claude-por-mcp.md).

## Las piezas

| Pieza | Dónde |
|---|---|
| Servidor MCP (Streamable HTTP, sin estado) | `src/app/api/mcp/route.ts` y `src/features/mcp/server/servidor.ts` |
| Qué herramientas expone | `herramientas.ts`, `herramientas-lectura.ts`, `archivos-hugo.ts`, `herramientas-ideacion.ts`, `herramientas-certificados.ts`, `herramientas-archivos.ts`, `herramientas-revision.ts` y las de presupuesto y MGA, en `src/features/mcp/server/` |
| Skills: los recorridos paso a paso | `src/features/mcp/server/skills.ts` |
| Guardar un cambio con su Deshacer | `src/features/mcp/data/guardar-cambio.ts` |
| Validación del token | `src/features/mcp/server/autenticar.ts` |
| Descubrimiento de OAuth | `src/app/api/mcp/recurso/route.ts`, publicado en `/.well-known/` por `next.config.ts` |
| Guía para conectarse, con los datos para copiar | `src/app/(app)/conectar-claude/page.tsx` |
| Pantalla de permiso | `src/app/conectar/page.tsx` |

## Cómo entra una persona

1. Claude llama a `/api/mcp` sin token. La respuesta 401 le dice dónde está el descubrimiento.
2. El descubrimiento apunta a Supabase Auth, que es el servidor OAuth.
3. Supabase manda a `/conectar`. Sin sesión, la persona pasa antes por el login y vuelve.
4. Al permitir, Claude recibe un token de una hora y otro para renovarlo.

En cada llamada se comprueba la firma, que el token sea de un cliente de `MCP_CLIENTES` y que la
conexión siga viva. Una conexión revocada deja de servir en la llamada siguiente. La sesión normal de
la app no sirve en el conector, y el token del conector no abre la app (`requireUser`).

Ese token también lo acepta la Data API de Supabase, donde solo lo frena el RLS. Hoy ninguna tabla
tiene políticas y no lee nada. **Al agregar una política de RLS**, hay que excluir los tokens que
traen `client_id`.

## Las herramientas

Casi todas son las de Hugo, con su misma descripción y su mismo código. Las que son de un proyecto
reciben además `proyecto`: el BPIN, el ID MGA o el nombre. Si coincide con varios, Claude recibe los
candidatos para preguntar.

- **Proyectos:** `verCartera`, `consultarProyecto`, `queFalta` (con el siguiente paso, a quién le toca y el enlace), `crearProyecto`.
- **Pedirle trabajo a Hugo:** `pedirAHugo` lanza la evaluación, el presupuesto, el documento técnico o los formatos, con las
  mismas condiciones que los botones. Si ya hay algo hecho, exige `rehacer`.
- **Cada carpeta del escritorio:** `leerIdea` (la última versión propuesta, aprobada o no, y la
  elegibilidad), `leerEvaluacion`, `leerPresupuesto`, `leerModeloMga`, `leerDocumentoTecnico`,
  `leerCertificados`, `leerFormatos`, `leerRadicacion`.
  `leerCertificados` omite los identificadores de versión con que el código sabe si el paquete sigue vigente.
- **Lo que se habló:** `leerChats`, `buscarEnChats`, `leerMemoria`, `leerMisChatsDeInicio`.
- **Lo que Hugo entregó en un chat:** `verArchivosDeHugo` lista los PDF, Word, Excel y gráficas de un proyecto, y
  `leerArchivoDeHugo` abre uno con su enlace de descarga. No están en el expediente. Los del chat de inicio solo los
  abre su dueño. De un Excel llegan también las fórmulas. Están en `archivos-hugo.ts`.
- **Lo de antes:** `verHistorial` y `leerVersion`, con los archivos reemplazados o quitados del expediente.
- **Drive:** `revisarDrive`. Compara la carpeta en vivo y pide la copia de lo que falta. El pedido lleva un
  identificador estable por cinco minutos, para que dos llamadas seguidas no pidan dos copias.
- **Expediente:** `verExpediente`, `buscarEnExpediente`, `leerDocumentoExpediente`,
  `leerTablasExpediente`, `calcularTablasExpediente`, `cruzarTablasExpediente`.
- **Biblioteca y catálogos:** `verIndiceBiblioteca`, `buscarEnReferencia`, `leerReferencia`,
  `verRequisitos`, `leerCriterios`.
- **Alcance:** `leerAlcance`, `proponerAlcanceDesdeLibro`, `proponerCambioAlcance`. Dejan una propuesta que una persona confirma en la app. Ver [alcance](../producto/alcance.md).
- **Notas:** `guardarNota`.
- **Ideación:** `idear`, `responderPreguntasIdea`, `leerGuiaIdea`, `buscarCatalogoDnp`, `entregarIdea`.
- **Cuentas:** `calcular`, la calculadora de Hugo.
- **Certificados:** `prepararCertificados`, `leerGuiaCertificado`, `verHojasExcel`, `armarTabla`, `entregarCertificado`.
- **Presupuesto y MGA:** `leerGuiaPresupuesto`, `entregarPresupuesto`, `corregirPresupuesto`, `editarModeloMga`.
- **Corregir y revisar a Hugo:** `leerGuiaRevision`, `corregirRequisito`, `editarCapitulo`, `entregarRevision`.
- **Archivos:** `generarDocumento`, `editarDocumento`, `generarExcel`.
- **Precios:** `consultar_precios_unitarios`, `consultar_acuerdo_marco`, `consultar_honorarios`.

Claude puede leer todo lo que guarda un proyecto. **Al agregar una carpeta o un dato nuevo a la app**,
agrega también cómo se lee aquí. Queda por fuera lo que no es del proyecto: los accesos, el consumo de
tokens y los chats personales de otra persona, que en la app tampoco se ven.

Las lecturas largas llegan por tramos de 120.000 caracteres y dicen con qué `desde` seguir.

Al cambiar la descripción de una herramienta de Hugo cambia también lo que lee Claude. La lista
exacta está fija en `src/features/mcp/server/herramientas.test.ts`: agregar otra que escriba es una
decisión. La marca `destructiveHint` de MCP solo informa. No garantiza que Claude pida confirmación,
así que una acción que comprometa al equipo debe confirmarse en la app. `idear` y `prepararCertificados` sí
se lanzan desde Claude: cuestan una corrida de Hugo, pero su resultado lo aprueba una persona en la app.

## Reglas de lo que escribe

Valen para toda herramienta nueva que cambie algo:

- **Versión leída.** Cada entrega trae la versión que Claude leyó y se rechaza si cambió. Nunca se reintenta sobre lo
  nuevo. La comprobación va en la misma transacción que el guardado.
- **Un cambio y su mensaje, juntos.** `guardarCambio` guarda el antes y el después en un chat del proyecto, y se deshace
  con el mismo botón que lo de Hugo. Mientras Hugo contesta en un chat del proyecto, Claude no cambia nada.
- **Repetir no duplica.** El id sale del contenido de la entrega. Una que el equipo deshizo no vuelve a entrar sola.
- **Cada cifra con su cita.** `lecturas-de-citas.ts` relee el documento vigente y busca ahí la frase y el número. «Lo dijo el
  equipo» no se acepta: nadie comprueba que alguien lo dijo. Lo confirmado en el alcance ya está respaldado.
- **El criterio se marca.** Plazos sin cronograma, calificación de riesgos y años del horizonte se aceptan sin cita, como
  criterio de Claude, a la vista del equipo.
- **Lo no comprobado se dice**, en la respuesta y en el chat.
- **Esquemas cortos.** La meta es 6.000 caracteres. El detalle va en la guía de cada pieza.

## El presupuesto y el modelo MGA

- `entregarPresupuesto` recibe insumos y cronograma sin totales. El código descuenta el IVA declarado, suma, aplica el
  alcance y conserva lo que corrigió el equipo. La transformación es la misma de Hugo
  (`src/features/presupuesto/server/armado.ts`).
- Reemplazar un presupuesto existe solo por pedido explícito, y se deshace si nadie lo cambió después.
- No hace la búsqueda en internet, la segunda revisión de ítems repetidos ni una matriz de riesgos nueva: eso lo tiene
  solo el armado de Hugo.
- `editarModeloMga` va por bloques, con productos e indicadores que existan en el catálogo del DNP.

## Corregir y revisar lo de Hugo

- `leerGuiaRevision` trae lo dudoso de la evaluación sin el veredicto de Hugo, para que Claude no se ancle.
- `corregirRequisito` compara en la primera llamada y guarda en la segunda, con el comprobante de la primera. El
  veredicto lo calcula el código desde las respuestas. Para decir que algo no está, el servidor hace su propia búsqueda.
- `editarCapitulo` no deja perder los datos que vienen del presupuesto o del modelo.
- `entregarRevision` exige responder seis puntos y citar un fragmento que exista. Claude no revisa lo que escribió.

## Los archivos

- Salen con el membrete y los controles de Hugo, y Hugo los puede editar. No hay LaTeX libre ni ejecución de código.
- Un Excel dice «cotejo completo» solo si comparó cada columna numérica escrita a mano y usó cada libro citado. Si no,
  nombra lo que falta.
- Sin la fuente editable guardada no se entrega.

## Las skills

El conector también entrega skills, con la extensión `io.modelcontextprotocol/skills` de MCP. Son instrucciones que Claude
carga solo cuando las necesita, para los recorridos largos que no caben en las instrucciones del conector:

| Skill | Para qué |
|---|---|
| `revisar-trabajo-de-hugo` | Segunda opinión de la evaluación, el documento técnico o la idea, sin partir del dictamen de Hugo |
| `redactar-certificados` | De la propuesta al último Word, con la confirmación de una persona en medio |
| `llevar-proyecto-a-radicacion` | Qué sigue, quién lo hace y dónde se aprueba, a partir de `queFalta` |

- **Solo dicen el orden.** Los datos van en las herramientas `leerGuia...` y los controles en el código. Claude puede no
  cargar una skill y hay chats que no las reciben, así que ninguna regla puede vivir solo ahí.
- Si no cargan, queda en los logs y el conector sigue con sus herramientas.
- `skills.test.ts` comprueba que se puedan leer, que sean cortas y que solo nombren herramientas que existen.
- Un cambio puede tardar horas en verse en los chats de Claude, y hasta un día la primera vez.
- Claude Code las recibe por el conector y, en seis pedidos con Sonnet, abrió la que tocaba en cuatro y ninguna en los dos
  que no la necesitaban. No está medido que trabaje mejor con ellas ni se han visto en claude.ai.

## Confirmar y contestar en el chat

Claude puede mostrar un formulario en medio de una llamada, y lo llena la persona, no el modelo. Con `MCP_FORMULARIOS`
encendida aparecen `confirmarCambioAlcance`, `confirmarPaqueteCertificados` y `abrirPreguntasIdea`. Sin ella no existen, y
se confirma en la app.

- Si la llamada no dice que admite formularios, o lo que se confirma no cabe, responde con el enlace a la app.
- En un cambio de alcance largo, las sedes que entran se resumen por municipio y por componente, con las cuentas del código
  y el enlace a la lista. Lo que sale o cambia va siempre completo.
- claude.ai quita los saltos de línea del mensaje. Se escribe en frases que se entiendan seguidas, con lo que calcula el
  código primero y el motivo entre comillas al final.
- Solo confirma la casilla marcada. Cancelar, rechazar o no contestar no cambia nada.
- El estado va firmado y atado a la persona, el proyecto, la propuesta y su versión, y vence a los cinco minutos.
- `abrirPreguntasIdea` muestra las preguntas de Hugo sobre la idea. La persona elige, escribe otra respuesta o deja que
  decida Hugo, y el modelo no transcribe nada. Si queda a medias no se guarda ninguna. `responderPreguntasIdea` sigue
  sirviendo cuando no hay formulario o la respuesta hay que consultarla: Claude recomienda contar con 90 segundos.
- Está encendida en producción. En claude.ai web se vio la confirmación del alcance. Lo que falta ver, incluido el
  escritorio, está en [el plan](../planes/2027-01-skills-y-formularios-en-claude.md).
- Aprobar la idea, la evaluación o el documento técnico no va en un formulario: hay que leer la pieza completa.

## Lo que el código no atrapa

- Una cifra que sí está en el documento pero significa otra cosa: «15 veredas» para decir «15 meses».
- Una frase verdadera que no prueba lo que se pregunta.

Están en `test/errores-plantados.test.ts`. Por eso aprobar sigue siendo de una persona.

## Las notas

`guardarNota` abre un chat nuevo del proyecto, llamado «Claude:» y su título. En la
lista de chats, el logo de Claude reemplaza ese prefijo. Lo ve todo el equipo, Hugo
lo encuentra con `buscarHilos` y se puede seguir conversando ahí. No cambia la ficha, el presupuesto, el
modelo MGA ni el expediente.

- El chat trae dos mensajes: el de la persona que la guardó y la nota, que va como mensaje de Hugo
  con el aviso de que nadie la comprobó. En un mensaje del equipo, Hugo daría por confirmadas las
  cifras que escribió un modelo. Tampoco respalda lo que Hugo conteste después: si repite una página
  que solo está en la nota, su respuesta lleva el aviso de que no la abrió.
- No entra en la memoria del proyecto por sí sola. Si el equipo sigue el chat, ese turno sí.
- La misma nota guardada dos veces no se repite: el id del chat sale de su contenido.
- Se le quitan las imágenes y admite hasta 20.000 caracteres.

## La ideación

Hay dos formas de hacer la idea desde Claude: que la arme Hugo o que la escriba Claude. Las dos terminan igual, en
revisión, con el dictamen del validador y la aprobación en la app.

### Que la arme Hugo

`idear` lanza la misma corrida que el botón de la carpeta Idea, con el modelo de Hugo, en el chat principal de
Ideación y a nombre de quien conectó Claude. Están en `src/features/mcp/server/herramientas-ideacion.ts`.

- Hugo no ve la conversación de Claude. Lo que se decidió allá va en `indicaciones`.
- Si ya hay una idea en revisión o aprobada, pide `rehacer` y qué debe cambiar. La que estaba en revisión queda con
  ajustes pedidos. La aprobada sigue vigente hasta que aprueben la nueva.
- Con un cambio de alcance por confirmar no lanza nada, salvo que la persona prefiera seguir (`sinEsperarAlcance`).
- Mientras Hugo trabaja o espera respuestas, otra llamada no lanza una segunda corrida.
- Claude no recibe un aviso cuando termina: se consulta con `leerIdea`.
- Si Hugo deja preguntas, `responderPreguntasIdea` las contesta. Exige una respuesta por pregunta, y en la que decide
  Hugo hay que decirlo. En la app una pregunta en blanco la decide Hugo, pero Claude podría saltársela sin querer.
- Aprobar la idea y detener una corrida se hacen en la app.

### Que la escriba Claude

1. `leerGuiaIdea` trae lo mismo que recibe Hugo: reglas, clasificación, tabla ZOMAC y PDET, ficha, criterios de la
   línea, decisiones y alcance. Claude lee el expediente con sus otras herramientas y escribe el perfil con la persona.
2. `entregarIdea` recibe el perfil completo. `recibirIdeaDeClaude`
   (`src/features/ideacion/server/escribir-en-claude.ts`) aplica los controles de código de Hugo y, si algo no
   cuadra, lo devuelve sin guardar.
3. Si pasa, queda en `validando` y `src/inngest/functions/validar-idea-entregada.ts` llama al validador. Va aparte porque
   tarda más de lo que Claude espera una respuesta. Al terminar queda esperando la revisión del equipo.

- Los errores no se aceptan nunca: un campo sin contenido, una clasificación distinta de la que eligió el equipo, una
  página citada que no viene en `investigacion` o una cuenta que no se puede repetir.
- Los avisos (cifras sin respaldo, fuentes sin archivo, alcance, secciones vacías) se aceptan con `aceptarAvisos`. El
  validador los vuelve a poner en su dictamen.
- De las cuentas no se recibe el resultado. El código las repite con el expediente, y así respaldan las cifras del perfil.
- El código no abre las páginas que leyó Claude, y el informe de la investigación lo dice.
- Hugo no corrige la idea. El dictamen se lee en Claude y cada corrección es otra entrega, que paga otra revisión.
- La fila guarda `claude-conector` como modelo, y el chat de Ideación dice «Recibió el perfil escrito en Claude».
- `decisiones` es solo lo que la persona decidió sobre el proyecto, entendible sin la conversación. El permiso para
  entregar no va ahí. Es una instrucción de la herramienta, el código no lo comprueba.
- Las `cuentas` se repiten con el expediente de hoy. Los números que Claude escriba en `calcular` deben estar en un
  documento citado o salir de otra cuenta sobre sus tablas, o la entrega vuelve con un aviso.

## Los certificados

Claude puede pedir el paquete y redactar sus documentos, que quedan en la carpeta Certificados:

1. `prepararCertificados` lanza la misma propuesta que el botón de la carpeta. La hace el modelo de Hugo. No
   reemplaza una propuesta vigente: eso borraría lo que el equipo confirmó.
2. Una persona revisa la lista en la carpeta y pulsa **Redactar en Claude**. Los documentos quedan en espera
   (`ESPERA_A_CLAUDE` en `src/features/certificados/domain/entrega.ts`), sin entrar a la cola de Hugo.
3. `leerGuiaCertificado` trae lo mismo que recibe Hugo para ese documento: reglas, norma, numerales, datos
   confirmados, cruces e indicaciones. `armarTabla` prueba una tabla y no la guarda, porque el conector no
   tiene estado: Claude manda la definición al entregar.
4. `entregarCertificado` recibe el contenido, no un Word. `recibirDeClaude`
   (`src/features/certificados/server/redactar-en-claude.ts`) usa los mismos controles que Hugo
   (`controlDelDocumento`), arma las tablas y el Word, y lo deja en el expediente.

- Si hay errores no se guarda y Claude los recibe para corregir. Los que no se puedan resolver se aceptan con
  `aceptarAvisos` y quedan como pendientes del equipo. Un documento incompleto no se guarda nunca.
- Un documento que ya tiene Word pide `reemplazar`. El anterior queda como versión.
- No recibe nada si la propuesta no está confirmada, si cambiaron las fuentes o si Hugo está trabajando.
- La revisión cruzada, el zip y el Excel del proveedor funcionan igual. La revisión sí usa el modelo de Hugo.
- La fila guarda `claude-conector` como modelo y la carpeta dice «Redactado en Claude». Quién lo entregó queda
  solo en los logs (`mcp: entregarCertificado usuario=`).

## Cómo se ve en la app abierta

Lo que entra desde Claude aparece solo en el proyecto abierto. `RefrescarSiCambia`
(`src/features/proyectos/components/refrescar-si-cambia.tsx`) pide a `/api/proyectos/[id]/cambios` una marca corta
al volver a la pestaña y cada 10 segundos mientras está a la vista. Solo si cambió refresca la página.

- La marca sale de los chats, el estado de la ideación, la propuesta de certificados, sus documentos y los cambios de
  alcance (`obtenerMarcaCambios`). **Al agregar una
  herramienta que escriba en otra tabla**, súmala ahí.
- No usa el canal en vivo de Inngest: se pausa con la pestaña oculta, que es cuando la persona está en Claude, y lo
  que llegue en ese rato se pierde.
- No refresca a ciegas: cada refresco repite todas las consultas de la página
  (ver [el incidente del egress](../incidentes/2026-12-egress-de-supabase.md)).

## Límites

- Claude espera 240 segundos y recibe unos 150.000 caracteres por llamada. El conector corta en
  140.000 y lo avisa. Claude Code corta por su cuenta en 25.000 tokens.
- Los archivos que el equipo adjunta solo a un chat de Hugo (`adjuntos_chat`) no se ven desde Claude.
- De un archivo que generó Hugo, Claude lee el texto y no ve el diseño. Puede corregir un documento, pero no uno en LaTeX libre.
- De un plano, una foto o un escaneo Claude lee el texto extraído, no la imagen.
- Los archivos adjuntos en Claude no llegan al conector. Los documentos entran por Drive o por la app.
- Lo que se redacta en Claude no queda en el proyecto hasta guardarlo con su herramienta.
- Una nota no es un soporte: no entra al expediente ni a la evaluación.
