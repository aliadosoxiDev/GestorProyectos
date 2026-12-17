# Expediente sincronizado desde Google Drive

> Implementado en diciembre de 2026. Lo vigente está en
> [Expediente: versiones de documentos y carpeta de Google Drive](../producto/expediente.md) y la
> configuración en [Google Drive: cuenta de servicio](../operaciones/google-drive.md). Las rutas
> citadas son las de esa fecha.

El equipo de Aliados Oxi y quienes estructuran los proyectos trabajan los documentos en Google
Drive. Hoy, para que Hugo los lea, alguien tiene que descargarlos y subirlos al expediente, y
repetirlo cada vez que cambia un archivo. Este plan propone que un proyecto pueda vincular, si
quiere, una carpeta de Drive cuyo contenido se copia al expediente. Los proyectos sin carpeta
vinculada siguen funcionando igual que hoy.

## Decisión de fondo: copiar, no consultar bajo demanda

Se evaluaron tres caminos: importar una sola vez, que Hugo consulte Drive cada vez que necesita un
archivo, o sincronizar una copia en Supabase Storage. Se elige el tercero, en un solo sentido
(Drive hacia el gestor).

- Hugo lee el expediente completo en cada evaluación, tres veces por la votación
  ([decisión](../decisiones/2026-12-evaluacion-por-votacion.md)), y lo hace desde Inngest, sin un
  usuario conectado. Consultar Drive en cada lectura agrega latencia, cuotas de la API de Google y
  la necesidad de una credencial vigente en segundo plano.
- El texto extraído ya se guarda en `textos_documento` para no volver a extraerlo. Aunque los
  originales vivieran solo en Drive, el gestor tendría una copia de su contenido de todas formas.
- Una evaluación tiene que poder demostrar qué leyó. Eso exige conservar la versión exacta del
  archivo, y Drive no la garantiza: el dueño puede borrar revisiones, la carpeta o el acceso.

Drive queda como espacio de trabajo colaborativo, y el gestor como dueño del expediente que
sustenta las decisiones de Hugo.

## Lo que falta hoy, con o sin Drive

El ejemplo que motiva la trazabilidad (Hugo evalúa un presupuesto de $3.500 millones, alguien lo
cambia a $4.200 millones y después se revisa la evaluación) ya puede ocurrir sin Drive:

- `documentos` (`src/db/schema/documentos.ts`) no tiene versiones. Reemplazar un archivo es borrar
  una fila y crear otra, y `eliminarDocumento` (`src/features/proyectos/data/eliminar-documento.ts`)
  quita también el archivo de Storage.
- Las evaluaciones citan sus soportes por nombre (`documentosSoporte`), no por documento ni por
  versión.
- La `huella` de la evaluación (`src/features/evaluaciones/server/huella.ts`) incluye el SHA-256 de
  cada archivo, así que sirve para saber que algo cambió, pero no para recuperar qué se leyó.

Por eso la primera etapa no toca Drive: versiona los documentos. Sobre eso, la sincronización es
solo otra forma de crear versiones.

## Etapa 1. Versiones de documentos

### Modelo de datos

- **`versiones_documento`**: `id`, `documentoId`, `numero` (1, 2, 3…), `storagePath` (único),
  `mimeType`, `tamanoBytes`, `sha256`, `creadaPor` (usuario o null si viene de Drive),
  `creadaEn`. Cada versión es inmutable: su archivo en Storage no se sobrescribe ni se borra
  mientras una evaluación la cite.
- **`documentos`** conserva `id`, `proyectoId` y `nombre`, y gana `versionActualId`, `origen`
  (`manual` o `drive`) y `eliminadoEn`. Los campos del archivo (`storagePath`, `mimeType`,
  `tamanoBytes`) pasan a la versión.
- **`textos_documento`** pasa a colgar de la versión (`versionId` como clave), porque cada versión
  tiene su propio texto. El `sha256` sale de ahí y queda en `versiones_documento`.
- **`evaluacion_versiones`**: `evaluacionId`, `versionId`, `leida` (false si quedó en
  `documentosOmitidos`). Es el registro de qué leyó exactamente cada evaluación.

La migración crea la versión 1 de cada documento existente con su `storagePath` actual y mueve el
texto a esa versión. Las evaluaciones anteriores quedan sin filas en `evaluacion_versiones`, igual
que hoy quedan con `huella` null.

### Comportamiento

- Subir un archivo con el mismo nombre que uno existente ofrece «Reemplazar» (nueva versión) o
  «Conservar ambos» (documento nuevo). Si el SHA-256 coincide con la versión actual, no se crea
  nada.
- Eliminar un documento lo marca con `eliminadoEn` y lo saca del expediente que leen los agentes.
  El archivo solo se borra de Storage si ninguna evaluación cita alguna de sus versiones.
- El visor muestra el historial de versiones de un documento y, desde una evaluación, abre la
  versión que se evaluó, no la actual.
- Los agentes siguen leyendo `versionActualId`. `entradasExpediente` y las herramientas del chat
  no cambian de interfaz, solo de consulta.

### Evaluación desactualizada

Con `evaluacion_versiones` se compara lo que leyó la última evaluación con las versiones actuales:

- Documentos con versión nueva: los requisitos cuyos `documentosSoporte` los nombran quedan como
  «posiblemente afectados».
- Documentos nuevos: los requisitos que no se cumplían también, porque el documento nuevo puede
  ser el soporte que faltaba.
- Documentos eliminados: los requisitos que los citaban.

La página de la evaluación muestra el aviso con esa lista y el botón «Reevaluar». Reevaluar solo
los requisitos afectados queda para después: hoy el evaluador lee el expediente completo y vota
todo el catálogo, y partirlo cambia la [decisión de votación](../decisiones/2026-12-evaluacion-por-votacion.md).

Los soportes se citan por nombre y dos documentos pueden llamarse igual. Al guardar el resultado,
cada nombre se resuelve contra los documentos que leyó esa evaluación, y si es ambiguo se marcan
como afectados todos los que coincidan.

## Etapa 2. Vincular una carpeta de Drive

### Conexión con una cuenta de servicio

El gestor tiene una cuenta de servicio de Google Cloud con su propio correo. Para vincular una
carpeta, el equipo la comparte con ese correo como lector y pega el enlace en el gestor.

- No hay OAuth por usuario, ni tokens que venzan, ni pantalla de consentimiento. La sincronización
  corre en Inngest sin depender de que alguien siga conectado.
- No exige la verificación de Google. Pedir `drive.readonly` a usuarios con OAuth es un alcance
  restringido y requiere una auditoría de seguridad externa si la app es pública.
- El permiso es explícito y visible en Drive: quien comparte la carpeta sabe con quién la comparte,
  y deja de compartirla cuando quiera. Sirve igual para carpetas de Aliados Oxi y de terceros.
- Alcance `drive.readonly`, sin escritura.

La alternativa, si las carpetas viven siempre en un Google Workspace de Aliados Oxi, es una app
OAuth de tipo «Interna», que tampoco exige verificación. Se descarta como primera opción porque no
sirve para carpetas de alcaldías ni consultores.

Variables nuevas: `GOOGLE_DRIVE_CREDENCIALES` (JSON de la cuenta de servicio, cifrado en Vercel)
en `src/env.ts`. El correo de la cuenta se muestra en la interfaz para que el equipo sepa con quién
compartir.

### Modelo de datos

- **`carpetas_drive`**: `proyectoId` (único), `carpetaId`, `nombre`, `estado` (`activa`,
  `sin_acceso`, `pausada`), `ultimaSincronizacion`, `ultimoError`, `vinculadaPor`.
- **`archivos_drive`**: `documentoId` (único), `archivoId` de Drive (único por proyecto), `ruta`
  dentro de la carpeta, `versionDrive` (campo `version` de Drive, que crece con cada cambio),
  `md5` (solo archivos binarios), `estado` (`activo`, `eliminado_en_origen`).

### Sincronización

Una función de Inngest `sincronizar-carpeta-drive` recorre la carpeta y sus subcarpetas con
`files.list` (solo metadatos, paginado) y compara cada archivo con `archivos_drive`:

| Cambio en Drive | Qué hace el gestor |
|---|---|
| Archivo nuevo | Lo descarga, crea el documento con `origen = drive` y su versión 1, y extrae el texto |
| `version` distinta | Lo descarga. Si el SHA-256 cambió, crea una versión nueva; si no, solo actualiza `versionDrive` |
| Nombre o ruta distintos | Actualiza `nombre` y `ruta` sin crear versión |
| Ya no aparece | Marca `eliminado_en_origen` y lo muestra para revisión. No lo elimina del expediente |
| Carpeta inaccesible (404 o 403) | Marca la carpeta `sin_acceso`, conserva todo lo copiado y avisa en el proyecto |

- Se dispara con el botón «Sincronizar ahora», al vincular la carpeta y con una programación de
  Inngest cada hora para las carpetas activas. Concurrencia 1 por proyecto.
- Se recorre la carpeta en vez de usar `changes.list`. Con cientos de archivos por expediente, listar
  metadatos es barato y evita guardar un `pageToken` global y resolver a qué carpeta pertenece
  cada cambio. Las notificaciones push (`changes.watch`) se descartan: hay que renovarlas y no hacen
  falta para expedientes que cambian unas pocas veces por semana.
- Cada descarga va en su propio paso de Inngest, que devuelve solo metadatos, como
  `extraer-texto` (`src/inngest/functions/extraer-texto.ts`).
- Se aplican los mismos filtros que en la subida manual: tipos admitidos y archivos ignorados
  (`src/features/proyectos/domain/archivos-ignorados.ts`).
- **Documentos, Hojas y Presentaciones de Google** no tienen archivo: se exportan con
  `files.export` a docx, xlsx y pdf respectivamente. Drive limita la exportación a unos 10 MB, y
  los que la superen quedan con error visible. Para ellos se usa `version` en vez de `md5`.

### Interfaz

En la pestaña del expediente, una tarjeta de Drive con el nombre de la carpeta, cuántos documentos
vienen de ella, la última sincronización y los botones «Abrir en Drive» y «Sincronizar ahora». Cada
documento muestra su origen (Drive o Manual), y los marcados como eliminados en origen piden
decidir si se conservan o se eliminan del expediente.

Los documentos de origen Drive no se reemplazan a mano en el gestor: se cambian en Drive. Sí se
pueden eliminar del expediente, y en ese caso la sincronización no los vuelve a traer (queda la
fila en `archivos_drive` con el documento eliminado).

## Conservación y permisos

Una copia en Storage tiene permisos propios, independientes de Drive. La regla propuesta:

- Lo copiado se conserva aunque se revoque el acceso a la carpeta, porque sustenta evaluaciones y
  formulaciones. El acceso dentro del gestor sigue las reglas de `accesos`
  ([operaciones](../operaciones/accesos.md)).
- Desvincular la carpeta ofrece conservar los documentos (pasan a `origen = manual`) o eliminarlos
  del expediente. Las versiones citadas por evaluaciones se conservan siempre.
- Por confirmar con Aliados Oxi: si una carpeta de un tercero necesita un plazo de conservación o
  una autorización escrita antes de vincularla.

## Fuera de alcance

- **Escribir en Drive.** Publicar los documentos que produce Hugo (formatos llenados, documento
  técnico) en una carpeta de Drive pide permiso de escritura y abre la edición en dos sentidos. Se
  reconsidera cuando las etapas 1 y 2 estén en uso; mientras tanto, se descargan desde el gestor.
- **Reevaluar solo los requisitos afectados**, por lo explicado arriba.
- **OAuth por usuario y selector de archivos de Google.** Solo si la cuenta de servicio resulta
  incómoda para el equipo.

## Preguntas abiertas

1. ¿Las carpetas suelen ser de Aliados Oxi o las comparten alcaldías, consultores y
   estructuradores? Define si basta la cuenta de servicio o hace falta OAuth.
2. ¿Una carpeta de Drive corresponde a un proyecto, o una carpeta tiene subcarpetas de varios
   proyectos? El plan asume una por proyecto.
3. ¿Qué plazo de conservación aplica a documentos de terceros cuando se revoca el acceso?
