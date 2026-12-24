# Documentos de Hugo: fichas, cartas e informes descargables

En el chat, en el hilo de la idea y en los hilos de Estructuración y Formulación, Hugo entrega
documentos en PDF (LaTeX) o Word (OOXML directo) cuando el equipo los pide. El código vive en
`features/conversaciones/server/generar-documento.ts` (herramientas y fuente LaTeX) y
`features/conversaciones/server/docx-hugo.ts` (Word y estilo compartido).

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `generarDocumento` | Arma el documento en uno o los dos formatos con el mismo contenido |
| `editarDocumento` | Cambia un documento ya generado: Hugo solo escribe lo que cambia y sale un archivo nuevo |
| `leerDocumentoGenerado` | Devuelve el contenido guardado, con las secciones numeradas, para cambiarlo con precisión |
| `entregarArchivo` | Vuelve a ofrecer la descarga de un archivo de cualquier chat del proyecto, si todavía existe. Solo en los chats de un proyecto |

Cada llamada guarda junto a los archivos un `.json` con el documento como lo escribió Hugo
(`rutaFuente` en `features/conversaciones/documentos.ts`). Los formatos de una misma llamada
comparten nombre, así que el PDF o el Word sirven para editar. Los documentos anteriores a este
guardado no se pueden editar: Hugo los vuelve a generar.

## Membrete, logos y diseño

- El membrete lleva siempre los logos de Aliados Oxi y la Sociedad de Mejoras de Pereira
  (ProRisaralda), que vienen con la app (`src/lib/documentos/aliados.png` y
  `src/lib/documentos/smp.png`), y en los hilos de un proyecto, los demás logos del expediente cuyo
  nombre empieza por «Logo» (los mismos que usan las solicitudes de cotización, con
  `logosDelExpediente` en `src/lib/documentos/imagenes.ts`). Hugo puede elegir otros por nombre
  (`membrete.logos`, hasta tres además de los institucionales) o quitar los institucionales si se le
  pide.
- El nombre y el lema de la derecha se cambian con `membrete.entidad` y `membrete.lema`, por
  ejemplo para firmar como la unión temporal.
- `orientacion` (horizontal para tablas anchas), `color` (color principal en hexadecimal para
  títulos, membrete y viñetas), `colorTabla` (color de fondo de las cabeceras de tabla en
  hexadecimal, gris claro `#E5E7EB` por defecto, con texto blanco automático si es oscuro) y
  `piePagina` ajustan el resto.
- Una sección puede llevar una imagen PNG o JPEG del expediente (`imagen`, con ancho y pie).
- Los nombres se buscan sin tildes, mayúsculas ni extensión, o por un trozo que solo tenga una
  imagen (`buscarImagen`). Si una no está, no se genera nada y Hugo recibe la lista de imágenes
  disponibles para decírselo al equipo. En el chat personal no hay expediente, así que solo va el
  logo de Aliados.

## Adjuntar desde el compositor

El + del compositor de Hugo (Ideación, Estructuración y Formulación) ofrece **Adjuntar al
expediente**: los archivos se suben al expediente igual que desde su carpeta (versiones, huella
y extracción de texto) y el mensaje los nombra («Adjunté al expediente: …») para que Hugo los use.
El código está en `features/expediente/components/adjuntar-al-expediente.tsx`.
