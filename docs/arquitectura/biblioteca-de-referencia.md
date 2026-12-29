# Biblioteca de referencia

La biblioteca es lo que los agentes saben de Obras por Impuestos fuera del expediente: los
manuales operativos, los anexos de la ART (requisitos por línea, listas de verificación, cartas,
matrices y modelos de costos) y los modelos y ejemplos de Aliados Oxi. Los documentos se almacenan en Supabase.
La tabla `documentos_biblioteca` guarda los metadatos y el texto, y el original está en el bucket
de documentos. El repositorio no guarda copias de los anexos ni de sus textos.

## Fuentes de Hugo

`/biblioteca` separa dos tareas en pestañas. **Documentos** abre con el buscador, las carpetas y
los últimos archivos agregados o actualizados: la lista completa y los filtros aparecen al buscar,
al entrar a una carpeta o en "Ver todos los archivos". **Consultas** reúne las fuentes de datos,
agrupadas por lo que se busca. El buscador de Documentos también encuentra las fuentes por nombre,
cobertura y origen, y la carpeta Precios de referencia muestra las de precios y honorarios. La
pestaña, la carpeta y la consulta abierta van en la URL y en el historial del navegador, así que el
botón Atrás vuelve al lugar anterior. El estado de la sincronización con la ART y el DNP es una
línea junto a las pestañas (`estado-fuentes.tsx`) que se abre para ver el detalle.

La portada (`raiz-biblioteca.tsx`) pone lado a lado la normativa externa y el conocimiento de Aliados
Oxi, con las columnas según cuántas carpetas tienen archivos. Las vacías van en pequeño al final de
su origen y se abren para subir. Los resúmenes de las tarjetas son solo de la portada: las
descripciones de `domain/categorias.ts` las usa Hugo para clasificar. "Ver todos los archivos" está
junto al buscador.

Los archivos se abren en lista, con toda la modalidad, la vinculación y la fase a la vista: la fase
es lo que distingue anexos casi iguales. La cuadrícula es opcional y, si se elige, va en la URL
(`vista.ts`). Los que la fuente retiró llevan el aviso en la lista, la cuadrícula, los resultados y
los recientes, porque desde ahí se pueden descargar sin pasar por el detalle.

El buscador compara la ficha por palabras, desde el inicio de cada una
(`src/features/biblioteca/domain/coincide-ficha.ts`), y aparte busca en el texto de los documentos.

Las fichas de `src/features/biblioteca/server/fuentes-hugo.ts` reúnen los
catálogos de consulta y enlazan las publicaciones originales. Al incorporar una fuente
estructurada a Hugo, incluye su ficha y comprueba que la consulta use los mismos datos.

La ruta autenticada `/api/biblioteca/fuentes` permite revisar las estimaciones de honorarios
de SECOP II, los análisis de precios unitarios, la dotación escolar, los índices del DANE,
las clases UNSPSC y la focalización territorial. Los datos locales cambian al actualizar el
catálogo y desplegar la aplicación. Los honorarios se consultan bajo demanda con la misma
caché de seis horas para los totales que usa Hugo. Los conjuntos de inversión pública se
abren directamente en Datos Abiertos. Las fichas no generan copias en el índice documental.
El expediente y las páginas web consultadas para un proyecto conservan su contexto de acceso.

## Buscar dentro de los documentos

Desde tres letras, el buscador de Documentos también mira el texto extraído, dentro de la carpeta y
los filtros elegidos. Separa los que coinciden por el nombre o la descripción, los que lo mencionan
en su contenido y los que tratan un tema relacionado (por los grupos de conceptos de Hugo). Cada
resultado muestra el fragmento con lo buscado en negrita y abre el visor en esa página si es un PDF.
Las hojas de cálculo van al final de cada grupo de contenido.

`buscarEnTextosBiblioteca` (`src/features/biblioteca/server/buscar-en-textos.ts`) guarda el índice
en la memoria del servidor, no en una tabla como el expediente: son decenas de archivos que cambian
poco. La primera búsqueda de cada instancia lee e indexa todos los textos, y las siguientes solo los
que cambiaron. Usa el fragmentado y el puntaje de Hugo (`src/lib/ai/recuperacion.ts`), y como en el
índice del expediente, de una pestaña de Excel de más de 300.000 caracteres solo entra el comienzo.
Los productos del DNP, por ejemplo, no se encuentran fila por fila.

## Vista previa de los originales

El visor de la biblioteca y el del expediente comparten `vistaArchivoStorage`
(`src/features/referencia/server/vista-original.ts`). Los PDF y las imágenes se abren con una URL
firmada. Los Word y las hojas de cálculo se convierten a HTML sin scripts, porque la CSP del
`iframe` los bloquea.

Las hojas de cálculo (`src/lib/documentos/vista-xlsx.ts`) se dibujan como en Excel: letras y números
fijos, pestañas, paneles inmovilizados, anchos, colores, bordes, celdas combinadas, texto con
formato, notas e imágenes. Junto a las pestañas hay un zoom de 100, 75 y 50 %, y otro que ajusta
la hoja al ancho del visor. Los números salen con el formato de Colombia. No se dibujan gráficos,
formato condicional ni estilos de tabla, y los `.xls`, `.xlsb`, `.ods` y CSV salen con la cuadrícula pero sin colores.
Se muestran hasta 2.000 filas por hoja, o menos si la página se acerca al límite de respuesta de
Vercel, y la hoja avisa que está recortada. La miniatura de la tarjeta usa el mismo dibujo con la
primera hoja visible, reducida para que quepan sus columnas. Si cambia el dibujo, sube
`VERSION_VISTA_DOCUMENTOS` en `src/lib/version-vista.ts`: la vista queda en la caché del navegador y
la miniatura en Storage.

## De dónde llega cada documento

- **La ART.** La función de Inngest `sincronizar-biblioteca-art`
  (`src/inngest/functions/sincronizar-biblioteca-art.ts`), que se lanza desde `/biblioteca`, lee la
  página oficial de OXI-R o la de OXI tradicional, compara cada anexo por ETag, Last-Modified y SHA-256, descarga los
  nuevos o cambiados, extrae su texto, los sube a `referencia/app/art/<slug>-<sha16>.<ext>` y
  guarda binario, texto y secciones en una sola transacción. Mientras tanto los agentes leen la
  versión anterior. Si la versión nueva de un documento con texto no se puede leer, o el Anexo 1
  no se puede partir por línea, la sincronización de ese anexo falla y la anterior sigue en uso. Los
  que la página deja de publicar quedan marcados `retirado_de_fuente`: siguen en uso, la
  pantalla los marca, el índice que ve Hugo avisa que pueden no estar vigentes y los agentes
  los reciben con el mismo aviso. El retiro cambia la huella de la evaluación. Las reglas que reconocen cada anexo
  (slug, categoría, modalidades, opciones, fases y usos) están en
  `src/features/biblioteca/domain/anexos-art.ts`.
- **El DNP.** La misma función revisa los dos Excel de la [MGA](../producto/modelo-mga.md)
  a las 6 a. m. de Colombia y cuando un administrador pulsa «Sincronizar ahora». Descarga los
  dos enlaces oficiales sin abrir el visor de SharePoint y compara el SHA-256 de cada archivo.
  Si falta un enlace, se conserva la última carga. Cada Excel modificado se valida por separado
  y sus datos se publican en la misma transacción que la ficha de la biblioteca. Un error de
  formato deja disponible la versión anterior de ese archivo y se muestra en el estado de las fuentes oficiales.
- **El equipo.** Lo que se sube en `/biblioteca` entra con la categoría elegida y sin `usos`, así
  que solo lo consulta Hugo en el chat hasta que alguien marque, al editarlo, qué agentes lo leen.
- **La carga inicial.** La migración `drizzle/0067_biblioteca_sin_estaticos.sql` pasó a la base
  los 38 documentos que antes vivían en el repositorio (los modelos de la firma, el Decreto 1389,
  la guía de la plataforma y las copias de los anexos de la ART), con sus usos y las secciones del
  Anexo 1. Los que publica la ART entraron como sincronizados: la siguiente sincronización los
  compara con la página y los reemplaza si cambiaron.

Si el slug que asigna la sincronización ya lo usa un archivo que no vino de la ART, no lo pisa: la
sincronización de ese anexo falla con un mensaje que pide renombrar uno de los dos.

## Quién lee qué

La columna `usos` dice qué agentes reciben el documento (`evaluador`, `formulador`, `chat`,
`ideador`). Sin valor, solo el chat. Se cambia en el formulario de edición de `/biblioteca`
("Quién lo lee además de Hugo"): Hugo lo lee siempre y se marcan los agentes. La clasificación
automática de Hugo no los toca, y una actualización de la ART tampoco cambia los usos de un
documento que ya existe.

| Documentos | Usos |
|---|---|
| Manuales operativos y Anexo 1 de cada modalidad | todos |
| Listas de verificación, matrices de riesgo y modelos de costos | evaluador, formulador y chat |
| Cartas de presentación | formulador y chat |
| Demás anexos de la ART (instructivos, guías) | chat |

`src/features/referencia/server/referencia.ts` filtra además por modalidad, opción, fase y línea
de inversión (`seleccionarReferencia` para el evaluador y los demás agentes,
`fuentesDeCatalogo` para la pantalla de requisitos). Un documento de referencia que se sube al
expediente se reconoce por su SHA-256 (`referenciaDeHuella` en `src/db/expediente.ts`) y no se
evalúa como soporte del proyecto.

## El Anexo 1 por secciones

El Anexo 1 ocupa unos 240.000 tokens, y un proyecto necesita solo la sección de su línea de
inversión. Al extraer su texto se parte por línea (`partirPorLineasDeInversion` en
`src/features/referencia/domain/anexo-1.ts`) y cada sección se guarda en `secciones_biblioteca`.
La sincronización completa las que falten en el paso `completar-secciones`.

La sección de una línea se busca por su tema en el título (`seccionDeLinea`), no por número: el
anexo de OXI-R trae 10 líneas con otra numeración que el ordinario, que trae 14. Un proyecto recibe
la sección solo del Anexo 1 de su modalidad. Si ese anexo no trae su línea (OXI-R no tiene cultura,
seguridad alimentaria, negocios verdes, justicia ni turismo), el prompt dice que no hay requisitos
sectoriales en la biblioteca y no manda los de la otra modalidad.

## La huella de una evaluación

`huellaEvaluacion` (`src/features/evaluaciones/server/huella.ts`) incluye el id, la versión, el
SHA-256 y los tokens de cada pieza de referencia que recibe el evaluador. Cuando la ART publica una
versión nueva de un anexo que lee el evaluador, las evaluaciones anteriores dejan de estar al día.

## Formatos

El llenado de formatos (`src/features/formatos/server/llenar-formato.ts`) y el presupuesto en Excel
(`src/features/presupuesto/server/generar-archivo.ts`) descargan el original de la base, o de la
página de la ART si pasa de los 50 MB del bucket. Si la ART cambió el nombre de una hoja que
la guía del formato espera, el llenado falla con el nombre de la hoja en vez de saltársela.

## Pruebas

Las pruebas de selección, búsqueda y requisitos usan el corpus de `test/fixtures/biblioteca/`: el
índice y los textos como estaban en el repositorio en diciembre de 2026, cargados por
`test/fixtures/indice-referencia.ts`. La app no los lee. La evaluación de recuperación
(`pnpm eval:recuperacion`) usa el mismo corpus.
