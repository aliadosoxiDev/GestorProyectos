# Hugo llena el formulario de nuevo proyecto desde un route handler

**Fecha:** diciembre de 2026.

## Decisión

Al crear un proyecto se puede subir el expediente antes de llenar el formulario. Hugo lo lee y
llena los campos que encuentra. La lectura corre en `POST /api/proyectos/leer-expediente`, un
route handler que responde en NDJSON, y no en una función de Inngest. Es la segunda excepción a la
regla "trabajo con IA o largo → Inngest", junto con [el chat](2026-12-chat-en-route-handler.md).

## Por qué

- La persona está frente al formulario esperando: los campos aparecen a medida que Hugo los
  termina, en lugar de una pantalla quieta de 30 a 90 segundos.
- No hay nada que guardar mientras tanto. El resultado vive en el formulario, así que no hace
  falta una tabla para consultarlo ni una migración.
- Es una sola llamada al modelo sin pasos que reintentar. Si falla, la persona vuelve a intentar
  desde la tarjeta o llena el formulario a mano.

## Cómo funciona

- **Archivos antes del proyecto**: se suben con URL firmada a `borradores/<usuarioId>/<borradorId>/`.
  La ruta solo lee archivos bajo el prefijo del usuario. Al crear el proyecto,
  `adjuntarBorrador` los mueve a la carpeta del proyecto y los registra en el expediente, con la
  misma extracción en Inngest que una subida normal.
- **Lectura**: se extrae el texto con el mismo extractor del expediente (los PDF llevan marcas
  `[Página N]` para citar la fuente) y se reparten 120.000 caracteres entre los documentos. Los
  escaneos se avisan y se saltan. El modelo es el `lector`.
- **Expedientes grandes**: Hugo lee como máximo 30 archivos, elegidos por `archivosParaLectura`
  (`src/features/proyectos/lectura-expediente.ts`) según pistas del nombre (MGA, documento
  técnico, cartas, presupuesto) y el tipo, sin imágenes. De un documento con muchas versiones van
  primero las tres más recientes según la fecha o el número del nombre, y las demás solo si sobra
  cupo. A una fecha sin año se le supone el último año que aparece en los nombres. Los descarga y extrae de a cuatro.
  Todos los archivos pasan igual al expediente. La subida va de a seis archivos y
  `adjuntarBorrador` recibe tandas de 25.
- **Campo a campo**: el esquema de salida sigue el orden de `CAMPOS_LECTURA`. Un campo se da por
  terminado cuando el modelo empieza el siguiente y se entrega ya normalizado (catálogos,
  DIVIPOLA, BPIN solo con dígitos).
- **Qué se sobrescribe**: Hugo llena solo campos vacíos o que él mismo llenó y nadie ha tocado. Si
  encuentra otro valor para uno que llenó la persona, lo muestra como propuesta. Cada campo de
  Hugo muestra su fuente hasta que se edita.
- **Duración**: `maxDuration = 300` en la ruta. Si la persona sale de la página, se corta la
  lectura.

## Pendiente

Los archivos de un borrador que nunca se convierte en proyecto quedan en Storage. Si se acumulan,
una tarea programada puede borrar los de más de unos días.

## Código

- Ruta: `src/app/api/proyectos/leer-expediente/route.ts`
- Lectura y prompt: `src/features/proyectos/server/leer-expediente.ts`
- Campos, eventos y normalización: `src/features/proyectos/lectura-expediente.ts`
- Tarjeta: `src/features/proyectos/components/asistente/lector-expediente.tsx`, en `src/features/proyectos/components/asistente-proyecto.tsx`
