# Gestión de los datos de referencia desde la app

Hoy los datos que guían a la IA solo los cambia un desarrollador:

| Qué | Dónde vive | Cómo se cambia |
|---|---|---|
| Catálogo de requisitos (listas de la ART) | Tabla `requisitos`, cargada desde `contenido/requisitos/*.json` | `pnpm db:seed` |
| Biblioteca de referencia (manuales, anexos, plantillas) | Tabla `documentos_biblioteca` (ver [Biblioteca de referencia](../arquitectura/biblioteca-de-referencia.md)) | Sincronización con la página de la ART o subida en `/biblioteca` |

Quien sabe cuándo la ART publica un anexo nuevo o cuándo cambia un requisito es el equipo de
Aliados Oxi. Este plan los deja administrar esos datos desde la app, por fases.

## Permisos

Todas las personas autorizadas ven los datos. Solo las administradoras (rol `admin` en la tabla
`accesos` o en `ADMIN_EMAILS`, ver [accesos](../operaciones/accesos.md)) los editan, porque un
cambio afecta las evaluaciones de toda la cartera. Sin la variable, fuera de producción todas son
administradoras, igual que `ALLOWED_EMAILS` (`src/lib/correos.ts`). `requireUser()` devuelve
`admin` y cada Server Action que edita lo comprueba.

## Fase 1. Catálogo de requisitos

La pantalla `/requisitos` muestra una lista por modalidad, opción y fase, con los requisitos
inactivos al final. Quien administra crea, edita, reordena, desactiva y reactiva requisitos.

- **La base manda.** `pnpm db:seed` solo inserta los códigos que no existen: es la carga inicial
  de una base nueva y ya no pisa lo editado en la app ni desactiva lo que falte en el JSON. Los
  archivos de `contenido/requisitos/` quedan como semilla y pueden quedar desfasados.
- **Nada se borra.** Un requisito se desactiva: deja de evaluarse y de mostrarse en el
  expediente, y las evaluaciones anteriores conservan su resultado.
- **Las evaluaciones guardan el requisito como era.** `resultados_requisito` copia el código, el
  nombre y si era obligatorio al momento de evaluar. Antes, cambiar el nombre de un requisito
  cambiaba lo que mostraba una evaluación ya hecha.
- **Una lista por opción.** Las listas OXI-R son iguales para Fiducia y Convenio, pero se guardan
  una vez por opción. Un cambio en la app se hace en cada una.

## Fase 2. Biblioteca de referencia

**Hecha en parte (dic. 2026).** La biblioteca vive en `documentos_biblioteca` y
`secciones_biblioteca`, los anexos se sincronizan desde la página de la ART y el Anexo 1 se parte
al extraerlo. Falta el borrador por versión (hoy una versión nueva de la ART entra en uso al
sincronizarse) y editar los usos desde la app. El plan original:

1. Tablas `documentos_referencia` (los campos del manifiesto del repositorio, huella, tokens,
   versión y estado) y `secciones_referencia` (texto por sección). Los originales van al bucket
   privado.
2. Subir un original dispara una función de Inngest que extrae el texto con el extractor del
   expediente, parte el Anexo 1 por línea de inversión y calcula tokens y huella.
3. Cada documento tiene versiones. La nueva queda en borrador hasta que alguien la publica, y la
   anterior sigue en uso. Si el Anexo 1 nuevo no se puede partir por línea, se muestra el error.
4. `INDICE` (`src/features/referencia/server/referencia.ts`) pasa a leerse de la base con caché, y
   la relación entre línea de inversión y sección del Anexo 1 (`SECCION_ANEXO_1`) pasa a ser un
   dato.
5. Cada evaluación guarda qué versión de cada documento recibió.

Lo que hoy da el diff de Git (ver qué cambió entre versiones) lo darían las versiones guardadas.

### Fase 2a. Subir archivos nuevos desde la app (dic. 2026)

Primer paso de la fase 2, pedido por Paula para que Hugo lea un concepto del tributarista: el
equipo suma archivos a la biblioteca sin tocar los 38 del repositorio.

- **Tabla `documentos_biblioteca`** (`src/db/schema/biblioteca.ts`): título, descripción,
  categoría, versión, modalidades, opciones y fases (null es "todas"), el original en Storage
  (`referencia/app/<uuid>-<nombre>`) y el texto extraído con su huella y sus tokens.
- **Subir.** Quien administra lo sube desde `/biblioteca` (botón "Subir documento"): solo elige o
  arrastra el archivo y, si quiere, deja una nota breve para darle contexto a Hugo. Antes de subirlo
  a Storage, el navegador calcula su SHA-256 y `prepararSubidaBiblioteca` comprueba si ese mismo
  archivo ya existe en el repositorio o en `documentos_biblioteca`, para evitar duplicados y
  enlazar al existente. Si es nuevo, el navegador sube el original directo a Storage y
  `registrarDocumentoBiblioteca` lo registra con un slug sacado del nombre del archivo, que no
  choca con los ids del repositorio. La función de Inngest `extraer-texto-biblioteca` extrae el
  texto con el extractor del expediente y, con el rol `lector`, Hugo lee el archivo para asignarle
  título, descripción, categoría, versión y alcance (modalidades, opciones y fases) y dejarlo
  publicado. Mientras tanto la tarjeta dice "Hugo lo está ubicando" y la página se refresca sola.
  Un PDF escaneado queda sin texto y la pantalla lo avisa.
- **Categoría nueva "Conceptos y notas"** (conocimiento propio), con tipo `concepto` en el índice.
- **Índice unido.** `obtenerIndice()` (`src/features/referencia/server/indice.ts`) suma al
  `INDICE` del repositorio los subidos con texto. Lo usan el índice del prompt del chat y sus
  herramientas, que lo leen en cada llamada: un archivo subido a mitad de la conversación ya se
  puede consultar. `leerTexto` lee del disco o de la base según la ruta (`app/<id>`).
- **Solo Hugo.** Los subidos llevan `usos: ["chat"]`. El evaluador, su huella y los catálogos de
  requisitos siguen con el índice del repositorio: un archivo grande entraría completo en cada
  evaluación y movería su huella.
- **Editar y retirar.** Desde el detalle del documento. Retirar borra la fila y el original. Los
  del repositorio no se editan desde la app.

Para probarlo en local hace falta aplicar la migración (`pnpm db:migrate`) y tener corriendo
Inngest (`pnpm inngest:dev`).

## Estado

Fase 1 implementada (dic. 2026). De la fase 2 está la 2a: subir archivos nuevos desde la app.

## Pendientes

- Aplicar un cambio a la vez en las listas OXI-R de Fiducia y Convenio.
- Fase 2 completa: pasar los 38 archivos del repositorio a la base, versiones con borrador y
  publicación, y que cada evaluación guarde qué versión recibió.
- Reemplazar el original de un archivo subido (hoy se retira y se vuelve a subir).
- Decidir si un archivo subido puede ir también al evaluador, con un tope de tokens.
- ¿Las líneas de inversión admitidas por opción (`lineasAdmitidas` en
  `src/features/catalogos/lineas-inversion.ts`) también se editan en la app?
