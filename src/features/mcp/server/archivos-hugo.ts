import "server-only";
import { z } from "zod";
import { archivoHugo, carpetaGenerados, nombreVisible, rutaArchivo, rutaFuente, type ArchivoHugo } from "@/features/conversaciones/documentos";
import { extraerTexto } from "@/lib/documentos/extraer-texto";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { extensionArchivo, MIME_POR_EXTENSION_HOJA } from "@/lib/hojas-calculo";
import { CARPETA_ARCHIVO_HUGO, NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";
import { descargarDocumento, listarCarpeta } from "@/lib/storage";
import { deProyecto, porTramos, type HerramientaMcp } from "./herramienta-mcp";

const MIMES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: MIME_POR_EXTENSION_HOJA.xlsx,
  xlsm: MIME_POR_EXTENSION_HOJA.xlsm,
  png: "image/png",
};

/** De estos el texto no lo cuenta todo: las fórmulas del Excel y el script de la gráfica están en la fuente. */
const CON_FUENTE_CRUDA = new Set(["xlsx", "png"]);
/** En Word y PDF la fuente `.json` trae las secciones numeradas que pide `editarDocumento`. */
const CON_SECCIONES = new Set(["pdf", "docx"]);

const DIRECCION = new RegExp(`(?:^|/)(${CARPETA_ARCHIVO_HUGO})/(${NOMBRE_ARCHIVO_HUGO})(?![\\w.-])`);

/** El archivo que nombra un enlace de descarga del chat o `<carpeta>/<archivo>`. */
export function archivoDelEnlace(enlace: string): ArchivoHugo | null {
  const partes = enlace.trim().match(DIRECCION);
  return archivoHugo.safeParse({ carpeta: partes?.[1], archivo: partes?.[2] }).data ?? null;
}

async function leerFuenteCruda(archivo: ArchivoHugo, usuarioId: string): Promise<string | null> {
  const ext = extensionArchivo(archivo.archivo);
  if (!CON_FUENTE_CRUDA.has(ext) && !CON_SECCIONES.has(ext)) return null;
  // Los archivos de antes no guardaban su fuente: se leen igual, sin ella.
  const bytes = await descargarDocumento(rutaFuente(archivo, usuarioId)).catch(() => null);
  return bytes && new TextDecoder().decode(bytes);
}

function seccionesNumeradas(fuenteJson: string): string | null {
  try {
    const datos = JSON.parse(fuenteJson) as { documento?: { secciones?: { encabezado?: string; texto?: string; tabla?: unknown; vinetas?: string[] }[] } };
    const secciones = datos.documento?.secciones;
    if (!Array.isArray(secciones) || secciones.length === 0) return null;
    const lineas = secciones.map((s, i) => {
      const titulo = s.encabezado?.trim() || "(sin título)";
      const resumen = (s.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
      const extras = [s.tabla ? "tabla" : "", s.vinetas?.length ? `${s.vinetas.length} viñetas` : ""].filter(Boolean).join(", ");
      return `${i + 1}. ${titulo}${resumen ? `: ${resumen}` : ""}${extras ? ` [${extras}]` : ""}`;
    });
    return `=== SECCIONES PARA editarDocumento ===\n${lineas.join("\n")}`;
  } catch {
    return null;
  }
}

/** Un archivo de la carpeta personal se busca siempre en la de quien conectó Claude: nadie abre los de otro. */
async function leerArchivo(enlace: string, usuarioId: string) {
  const archivo = archivoDelEnlace(enlace);
  if (!archivo) return { error: "No reconozco ese archivo. Usa el enlace de descarga completo que sale en el chat o el `archivo` de verArchivosDeHugo." };
  const nombre = nombreVisible(archivo.archivo);
  const contenido = await descargarDocumento(rutaArchivo(archivo, usuarioId)).catch((err: unknown) => {
    console.error(`mcp: no se abrió ${archivo.archivo}:`, err);
    return null;
  });
  if (!contenido) return { error: "No se pudo abrir ese archivo. Comprueba con verArchivosDeHugo que siga en el proyecto." };
  const ext = extensionArchivo(nombre);
  const fuente = await leerFuenteCruda(archivo, usuarioId);
  const secciones = fuente && CON_SECCIONES.has(ext) ? seccionesNumeradas(fuente) : null;
  const fuenteMostrar = fuente && CON_FUENTE_CRUDA.has(ext) ? fuente : null;
  // Con el script de la gráfica no hace falta gastar en OCR.
  const texto = fuenteMostrar && nombre.endsWith(".png") ? null : (await extraerTexto({ nombre, mimeType: MIMES[ext], contenido })).texto;
  return [
    `=== ${nombre} ===\n[Lo generó Hugo en un chat. No es la fuente de una cifra ni un soporte del expediente. Aquí va el texto, no el diseño.]`,
    texto ?? (fuenteMostrar ? null : "No se le pudo sacar texto."),
    secciones,
    fuenteMostrar && `=== CÓMO LO ARMÓ HUGO (contenido, fórmulas o script) ===\n${fuenteMostrar}`,
  ].filter(Boolean).join("\n\n");
}

/** Los PDF, Word, Excel y gráficas que Hugo entrega en los chats. No están en el expediente, sino en su propia carpeta del almacén. */
export function herramientasArchivosHugo(): HerramientaMcp[] {
  const herramientas: HerramientaMcp[] = [
    deProyecto(
      {
        nombre: "verArchivosDeHugo",
        titulo: "Ver los archivos que generó Hugo",
        descripcion:
          "Los PDF, Word, Excel y gráficas que Hugo generó en los chats de un proyecto, del más reciente al más antiguo. No salen en verExpediente. " +
          "Si un nombre se repite, el primero es la última versión. Para leer uno, pasa su `archivo` a leerArchivoDeHugo.",
      },
      async (proyectoId) => {
        const { archivos } = await listarCarpeta(carpetaGenerados(proyectoId));
        const generados = archivos
          .toSorted((a, b) => b.creadoEn - a.creadoEn)
          .flatMap((a) => {
            const { data } = archivoHugo.safeParse({ carpeta: proyectoId, archivo: a.ruta.split("/").at(-1) });
            return data ? [{ nombre: nombreVisible(data.archivo), generado: `${formatoFechaHoraCorta(new Date(a.creadoEn))} (hora de Colombia)`, archivo: `${data.carpeta}/${data.archivo}` }] : [];
          });
        return generados.length > 0 ? generados : "Hugo todavía no ha generado archivos en los chats de este proyecto.";
      },
    ),
    {
      nombre: "leerArchivoDeHugo",
      titulo: "Leer un archivo que generó Hugo",
      descripcion:
        "Abre un PDF, Word, Excel o gráfica que Hugo entregó en un chat y devuelve su texto completo, y en un Excel también sus fórmulas. " +
        "Sirve con los enlaces /api/documentos-hugo/ que salen en leerChats y leerMisChatsDeInicio. Úsala antes de decir qué contiene uno de esos archivos: lo que Hugo cuenta de él en el chat puede no coincidir.",
      esquema: z.object({ archivo: z.string().trim().min(1).max(1000).describe("El enlace de descarga como sale en el chat, o el `archivo` de verArchivosDeHugo.") }),
      ejecutar: ({ archivo }, usuarioId) => leerArchivo(archivo as string, usuarioId),
    },
  ];
  return herramientas.map(porTramos);
}
