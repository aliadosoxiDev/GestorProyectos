# Expediente: versiones de documentos y carpeta de Google Drive

El expediente de un proyecto son los documentos que leen Hugo y los agentes de cada fase. Cada
documento guarda todas sus versiones, y un proyecto puede vincular una carpeta de Google Drive cuyo
contenido se copia al expediente. Lo que leyó cada evaluación queda registrado por versión.

## Documentos y versiones

- `documentos` (`src/db/schema/documentos.ts`) tiene el nombre, el origen (`manual` o `drive`) y
  `versionActualId`. El archivo está en `versiones_documento`: ruta en Storage, tipo, tamaño y
  SHA-256. Una versión no se sobrescribe.
- `textos_documento` guarda el texto extraído por versión. La función de Inngest `extraer-texto`
  recibe el id de la versión (evento `documento/registrado`) y confirma su SHA-256.
- Los agentes leen el expediente vigente con `expedienteConTexto` (`src/db/expediente.ts`): cada
  documento con su versión actual, sin los eliminados. `expedienteVigente` es lo mismo sin el texto.
  Los hilos del proyecto y el ideador cargan `expedienteConMetadatos`, sin el texto y con su
  estado, ficha, huella, largo e índice, y leen el texto con las herramientas (ver
  [el turno sin texto](../arquitectura/expediente-en-el-contexto.md#turno-sin-texto)).

### Subir, reemplazar y quitar

- Lo que se adjunta a un chat de Hugo no es parte del expediente hasta que alguien pulsa **Pasar al expediente**. Ver
  [Archivos de un chat](documentos-de-hugo.md#archivos-de-un-chat).
- Subir un archivo con el nombre de un documento del expediente ofrece «Reemplazar» (versión
  nueva) o «Conservar ambos» (documento nuevo). El navegador calcula el SHA-256: si coincide con el
  de la versión actual no se crea nada y se quita la copia subida.
- Un archivo nuevo idéntico (mismo SHA-256) a un documento vigente del expediente no se sube, y
  de una tanda con el mismo archivo en dos subcarpetas se sube uno solo. La subida lo avisa con el
  nombre del documento igual. En el expediente de Risaralda, dos hojas de 11 millones de caracteres
  subidas dos veces eran el 38 % del texto que leían los agentes.
- Volver a llenar un formato de la ART agrega una versión al documento que dejó la corrida anterior.
- Quitar un documento lo borra con sus archivos si ninguna evaluación leyó alguna de sus versiones.
  Si alguna lo leyó, solo se marca con `eliminadoEn`: sale del expediente y la evaluación puede
  seguir mostrando lo que leyó.
- El visor muestra la versión de cada documento y, si tiene más de una, el historial para abrir
  las anteriores. Las rutas de descarga, vista y texto aceptan `?version=`.

El botón «Agregar» reúne subir archivos, subir una carpeta, copiar archivos sueltos de Google Drive
(una sola vez, sin sincronizar) y vincular una carpeta de Drive. También se
pueden soltar archivos en cualquier parte de la sección del expediente.

## Buscar y filtrar

Los documentos se agrupan por categoría en grupos plegables. Al abrir la página se ve
abierto el primero, o todos si hay 12 archivos o menos. Lo que Hugo no ha leído y cuyo nombre
no da pistas queda en «Sin clasificar», aparte de «Otros». Un documento que ya no está en la
carpeta de Drive se cuenta como «por decidir» en su grupo, que empieza abierto.

La búsqueda por nombre ignora tildes y separadores. Con tres caracteres o más busca también
en el texto extraído de la versión vigente, al dejar de escribir. Los resultados salen en tres
grupos:

- **Coinciden por el nombre.**
- **Lo mencionan en su contenido:** traen la frase literal, aunque la última palabra esté a medio
  escribir, o todas las palabras en un mismo fragmento, en cualquier orden y en singular o plural.
- **Tratan un tema relacionado:** alguna palabra coincide por un concepto cercano, como «agua» al
  buscar «acueducto».

Empieza abierto el primer grupo que tenga resultados. Los dos de contenido van por relevancia, con las
hojas de cálculo al final porque suelen coincidir por una celda suelta, y muestran el pedazo del
texto con la coincidencia en negrita. No es una búsqueda semántica: los conceptos
cercanos son una lista fija. Los archivos sin extracción solo se encuentran por nombre.
Los filtros de formato, municipio y cobertura se combinan.
La cobertura de la última evaluación solo aparece en las versiones que participaron.

## Clasificación por contenido

Con DeepInfra se encola una clasificación de cada versión nueva al terminar la extracción.
En local la clasificación es manual y usa el primer modelo cargado en el worker.
Hugo guarda en `textos_documento.ficha` la categoría, un resumen,
hasta 30 municipios, el modelo y si recibió una muestra (primeros 14.000 y últimos
4.000 caracteres en textos de más de 18.000). Son pistas para localizar soportes.
Los municipios del filtro provienen de las fichas. A falta de ficha, la categoría
se estima por el nombre.

El botón «Clasificar con Hugo» está disponible con DeepInfra y en local.
Encola versiones vigentes pendientes con texto,
incluidas las que ya estaban en el proyecto. El procesamiento consume llamadas al modelo.
La lista actualiza el avance del lote solicitado cada diez segundos mientras está abierta. Inngest procesa hasta tres versiones en paralelo
y una a la vez por versión. Se excluyen copias de la biblioteca y archivos sin texto.
Si cambia el texto extraído se invalida la ficha anterior.

## Lo que leyó una evaluación

Si el proyecto tiene una carpeta de Drive sin pausar, la evaluación empieza por sincronizarla y espera
a que termine y a que se extraiga el texto de lo recién copiado, hasta unos 25 minutos. Si la carpeta
nunca se ha podido copiar completa, o la copia no termina en ese tiempo, la evaluación falla y lo
explica. Si solo falló esta revisión, evalúa con la última copia completa.

Una evaluación no se repite si nada cambió desde la anterior. Antes de responder eso, el gestor mira la
carpeta de Drive (`hayCambiosSinCopiar`): si hay archivos nuevos, modificados o con otro nombre, o si
Drive no responde, la evaluación arranca y empieza por traerlos.

En Estructuración con DeepInfra, cuando no cabe todo el texto, Hugo hace una lectura
previa por lotes de los documentos extensos. En «Revisados por lotes» se pueden consultar
los archivos cuyo texto extraído se envió por partes y de los que el dictamen recibió una
selección. El procesamiento añade tiempo y consumo de DeepSeek. Las comprobaciones y la
carta se deciden después de reunir la evidencia de todos los lotes. El texto extraído
puede ser parcial, por ejemplo en un PDF escaneado o una tabla resumida.

`evaluacion_versiones` guarda la versión de cada documento que entró a la evaluación, con su nombre
de entonces y la cobertura del contenido enviado en la primera corrida. Una versión
recortada cuenta como enviada. Las omitidas, sin texto y de referencia quedan con
`leida = false`. Las evaluaciones antiguas conservan su aviso de omisiones. En la tabla de
requisitos, cada soporte abre la versión que se evaluó.

Al comparar esas versiones con el expediente de hoy (`cambiosDesdeEvaluacion` en
`features/evaluaciones/domain/cambios-expediente.ts`), la carpeta Requisitos y revisión avisa qué cambió y qué
requisitos pueden verse afectados, con el botón «Reevaluar»:

- Un documento con versión nueva o quitado afecta a los requisitos que lo citan como soporte.
- Un documento nuevo afecta a los requisitos que no se cumplían del todo.
- Los soportes se citan por nombre. Si dos documentos se llamaban igual, el cambio de cualquiera
  marca a los requisitos que citan ese nombre.

Reevaluar vuelve a leer el expediente completo (ver
[evaluación por votación](../decisiones/2026-12-evaluacion-por-votacion.md)). Las evaluaciones
anteriores a las versiones no tienen filas y se comparan por fechas, como antes. El agente de
Estructuración recibe el mismo detalle en su contexto.

## Carpeta de Google Drive

Un proyecto puede vincular una carpeta de Drive desde el botón «Agregar» del expediente. El equipo comparte
la carpeta con el correo de la cuenta de servicio del gestor como lector y pega su enlace. La
configuración está en [Google Drive: cuenta de servicio](../operaciones/google-drive.md).

La copia es en un solo sentido, de Drive al gestor. Drive queda como espacio de trabajo y el
gestor conserva la versión exacta que sustenta cada evaluación, aunque en Drive se borren
revisiones, la carpeta o el acceso.

### Sincronización

La función de Inngest `sincronizar-carpeta-drive` (`src/inngest/functions/sincronizar-carpeta-drive.ts`)
corre al vincular la carpeta, con «Sincronizar ahora», al abrir el proyecto si la última revisión
tiene más de 2 minutos, y de forma programada para las carpetas que no están pausadas
(`programar-sincronizacion-drive`): cada 15 minutos de lunes a sábado de 7 a. m. a 7 p. m. y cada hora
el resto del tiempo. Una revisión sin cambios gasta un solo paso de Inngest. Recorre la carpeta y sus subcarpetas con `files.list`, solo
metadatos, y compara con `archivos_drive` (`planSincronizacion` en `features/expediente/domain/drive.ts`):

| Cambio en Drive | Qué hace el gestor |
|---|---|
| Archivo nuevo | Lo descarga y crea el documento con `origen = drive` y su versión 1 |
| Archivo nuevo con el MD5 de uno ya copiado o de otro nuevo | No lo descarga y lo anota en los omitidos como idéntico al otro. Si cambia, se copia |
| Archivo nuevo idéntico (mismo SHA-256) a un documento subido a mano | Enlaza ese documento con su archivo de Drive en vez de crear otro: toma el nombre de la ruta y desde ahí lo actualiza la carpeta. Pasa al vincular la carpeta en un proyecto con documentos, o al volver a vincularla después de conservarlos. Lo que escribió Hugo no se enlaza |
| Archivo nuevo con la ruta o el MD5 de uno que ya no está (lo borraron y lo volvieron a subir) | Sigue siendo el mismo documento: si el contenido cambió, entra como versión nueva |
| `version` distinta y otro MD5 (o un archivo de Google) | Lo descarga. Si el SHA-256 cambió crea una versión, si no solo guarda la versión de Drive |
| Solo cambió la ruta o la `version` con el mismo MD5 | Actualiza nombre y ruta sin descargar ni crear versión |
| Ya no aparece | Lo comprueba con una segunda lectura, lo marca como eliminado en Drive y el expediente pide conservarlo o quitarlo |
| La cuenta ya no ve la carpeta, o está en la papelera | Lo comprueba después de listar, porque Drive responde una lista vacía y no un error. Marca la carpeta `sin_acceso`, conserva lo copiado y lo avisa en la tarjeta. La sigue revisando y la reactiva cuando la vuelven a compartir |

- El nombre del documento es la ruta dentro de la carpeta (`Estudios/Suelos.pdf`): en carpetas
  grandes se repiten nombres y los agentes citan los soportes por nombre.
- Los duplicados anteriores al enlace por SHA-256 (diciembre de 2026) no se limpian solos: hay que quitarlos
  del expediente. Un archivo que escribió Hugo y que alguien pone igual en la carpeta entra repetido.
- Un acceso directo a un archivo copia el original, con sus cambios, si la cuenta de servicio lo puede
  ver. Los que apuntan a una carpeta o a un archivo sin acceso salen entre los que requieren atención.
- Cada descarga es un paso de Inngest, de a cuatro a la vez y hasta 200 por corrida. Si quedan
  más, la función se vuelve a lanzar, la tarjeta dice cuántos faltan y la carpeta no cuenta como
  sincronizada hasta la última tanda. Un archivo que falla queda anotado y las revisiones
  automáticas no lo repiten hasta 6 horas después, salvo que cambie en Drive. «Sincronizar ahora» lo
  intenta de inmediato.
- La segunda lectura de lo que ya no aparece espera 2 minutos, o 15 si falta de golpe buena parte
  de la carpeta (`esDesaparicionMasiva`): suele ser una subcarpeta que alguien está moviendo o que
  dejó de estar compartida. Si los archivos vuelven, se reactivan solos.
- Lo que termina de descargarse después de desvincular la carpeta o cambiarla por otra se descarta.
- Se aplican los filtros de la subida manual: tipos admitidos, 50 MB y archivos de sistema. Los
  Documentos, Hojas y Presentaciones de Google se exportan a docx, xlsx y pdf. Drive limita la
  exportación a unos 10 MB.
- De una presentación (.pptx) Hugo lee los textos, tablas, valores de los gráficos y notas de cada
  diapositiva, que se cita como página. Sus imágenes se transcriben con el OCR, hasta 40 por archivo
  (`src/lib/documentos/pptx.ts`). El formato anterior (.ppt) y los planos .dwg no se admiten.
- Mientras se comprueba lo que ya no aparece (2 minutos, o 15 si falta buena parte de la carpeta), la
  tarjeta lo dice y se actualiza sola hasta que haya algo que decidir.
- La tarjeta dice en una frase cómo está la carpeta y cuántos archivos tiene listos Hugo
  (`veredictoDrive` en `features/expediente/domain/veredicto-drive.ts`). Si se dan varios estados a la
  vez gana el primero de esa función. «Al día» solo sale si no queda nada por copiar, leer, comprobar
  ni atender, y la última revisión tiene menos de 3 horas. Los errores técnicos se guardan completos
  y se ven en el detalle.
- Lo que requiere atención va en su propia línea, sin importar el estado de la carpeta.
- El detalle cuenta los archivos listos para Hugo (con el texto extraído), los
  que faltan por leer y los que requieren atención con su motivo: los que no se copiaron, los que no
  tienen texto legible y los que ya no están en Drive (`avanceDrive` en
  `features/expediente/domain/avance-drive.ts`). Los repetidos y los de sistema van aparte.

### Lo que decide el equipo

- Los documentos de Drive no se reemplazan desde el gestor: se cambian en Drive. Sí se pueden
  quitar del expediente, y la sincronización no los vuelve a traer.
- Un documento eliminado en Drive se conserva (pasa a `origen = manual`) o se quita.
- La sincronización se puede pausar. Desvincular la carpeta ofrece conservar los documentos que
  trajo, como subidos a mano, o quitarlos. Las versiones que leyó una evaluación se conservan
  siempre.

Por confirmar con Aliados Oxi: si una carpeta de un tercero necesita un plazo de conservación o una
autorización escrita antes de vincularla.
