import { z } from "zod";
import { NOMBRE_ARCHIVO_HUGO } from "@/lib/nombre-archivo-hugo";

/** `personal` para el chat de cada persona o el id del proyecto para los hilos del equipo. */
export const archivoHugo = z.object({
  carpeta: z.union([z.literal("personal"), z.uuid()]),
  archivo: z.string().regex(new RegExp(`^${NOMBRE_ARCHIVO_HUGO}$`)),
});

export type ArchivoHugo = z.infer<typeof archivoHugo>;

/** Carpeta de Storage con los documentos que Hugo generó en los hilos de un proyecto. */
export const carpetaGenerados = (proyectoId: string) => `${proyectoId}/generados`;

export function rutaArchivo({ carpeta, archivo }: ArchivoHugo, usuarioId?: string) {
  if (carpeta !== "personal") return `${carpetaGenerados(carpeta)}/${archivo}`;
  if (!usuarioId) throw new Error("Falta el propietario del archivo");
  return `generados/${usuarioId}/${archivo}`;
}

/**
 * Dónde se guarda lo que Hugo escribió para un documento, junto al archivo:
 * con eso puede cambiarlo después sin reescribirlo entero. Los formatos de una
 * misma llamada comparten el nombre y por eso la misma fuente.
 */
export function rutaFuente(archivo: ArchivoHugo, usuarioId?: string) {
  return rutaArchivo(archivo, usuarioId).replace(/\.(pdf|docx|xlsx|png)$/, ".json");
}

/** El archivo de Hugo que nombra un texto: su nombre suelto o su enlace de descarga. */
export function archivoMencionado(texto: string): string | null {
  return texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9-]{1,80}\.(pdf|docx|xlsx)/)?.[0] ?? null;
}

/** La gráfica PNG de Hugo que nombra un texto, con su identificador. Va aparte: una imagen no tiene contenido que editar. */
export function graficaMencionada(texto: string): string | null {
  return texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9-]{1,80}\.png/)?.[0] ?? null;
}

/** Con este nombre edita Hugo lo último que escribió en LaTeX en el turno. */
export const BORRADOR = "borrador";

/** El nombre sin el UUID que lo hace único. */
export const nombreVisible = (archivo: string) => archivo.slice(37);

const resultadoHerramienta = z.union([archivoHugo, z.object({ archivos: z.array(archivoHugo) })]);

/** Archivos de un resultado de generarDocumento, editarDocumento o generarExcel (acepta el formato viejo de un archivo suelto). */
export function archivosDeSalida(salida: unknown): ArchivoHugo[] {
  const resultado = resultadoHerramienta.safeParse(salida);
  if (!resultado.success) return [];
  return "archivos" in resultado.data ? resultado.data.archivos : [resultado.data];
}

/**
 * Las descargas de un resultado de generarDocumento, aunque Hugo omita el
 * enlace. Acepta un archivo suelto (los mensajes guardados antes de que la
 * herramienta recibiera varios formatos) o la lista de archivos.
 */
export function enlaceDocumento(salida: unknown) {
  return archivosDeSalida(salida)
    .map(({ carpeta, archivo }) => `[Descargar ${nombreVisible(archivo)}](/api/documentos-hugo/${carpeta}/${archivo})`)
    .join("\n\n");
}

/** Lo que lee el equipo bajo la respuesta: el código lo muestra siempre, para que no dependa de que Hugo lo cuente. */
export function notaPropuesto(propuestas: readonly string[]): string {
  return `**Esto lo propuse yo, no sale del expediente ni me lo pidieron:**\n${propuestas.map((p) => `- ${p}`).join("\n")}\n\nSi algo no va, dime y lo quito.`;
}

/** Lo que el código encontró al comparar un Excel con su original. También se muestra siempre, aunque Hugo diga que todo quedó igual. */
export function notaRevision(lineas: readonly string[]): string {
  return `**Revisa esto en el Excel antes de usarlo:**\n${lineas.map((l) => `- ${l}`).join("\n")}`;
}

/** La dirección de una descarga de Hugo: la de la app o, como a veces la escribe, solo el nombre del archivo. */
const DESTINO_HUGO = /(?:[^)\s]*\/api\/documentos-hugo\/[^)\s]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-[a-z0-9-]+\.(?:pdf|docx|xlsx|png))/;
const ENLACE_HUGO = new RegExp(`\\[([^\\]]*)\\]\\(${DESTINO_HUGO.source}\\)`);
const LINEA_ENLACE_HUGO = new RegExp(/^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?/.source + ENLACE_HUGO.source + /(?:\*\*)?[.,;]?[ \t]*$/.source, "gm");
const ENLACE_HUGO_EN_LINEA = new RegExp(ENLACE_HUGO.source, "g");

/**
 * Quita enlaces de descarga a `/api/documentos-hugo/...` que Hugo haya escrito
 * por su cuenta en el texto (a veces imita mensajes anteriores aunque se le
 * pida no escribirlos) para no duplicarlos ni dejar versiones viejas. Una línea
 * que solo tiene el enlace desaparece. Dentro de una frase queda su texto.
 */
export function sinEnlacesDocumento(texto: string): string {
  return texto
    .replace(LINEA_ENLACE_HUGO, "")
    .replace(ENLACE_HUGO_EN_LINEA, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const archivoEnlazado = (enlace: string | undefined) => (enlace ? (archivoMencionado(enlace) ?? graficaMencionada(enlace)) : null);

/**
 * Las descargas de un turno, una por nombre de archivo: si Hugo rehace el
 * documento en el mismo turno, queda la última versión.
 */
export function descargasDelTurno() {
  const enlaces = new Map<string, string>();
  return {
    agregar(archivos: readonly ArchivoHugo[]) {
      for (const a of archivos) {
        const nombre = nombreVisible(a.archivo);
        enlaces.delete(nombre);
        enlaces.set(nombre, enlaceDocumento(a));
      }
    },
    /** Saca una descarga que ya va dentro de otra: la gráfica que quedó en el informe. */
    quitar(archivo: string) {
      const nombre = nombreVisible(archivo);
      if (enlaces.get(nombre)?.includes(archivo)) enlaces.delete(nombre);
    },
    hay: () => enlaces.size > 0,
    nombres: () => [...enlaces.keys()],
    /** El nombre completo de una descarga del turno que Hugo nombra sin su identificador. */
    completo: (nombre: string) => archivoEnlazado(enlaces.get(nombre.split("/").at(-1)!.trim())),
    /** Los textos en párrafos, con las descargas al final. Si hay descargas, quita los enlaces que Hugo escribió. */
    junto: (textos: readonly string[]) => {
      if (enlaces.size === 0) return textos.join("\n\n");
      return [...textos.map(sinEnlacesDocumento), ...enlaces.values()].filter(Boolean).join("\n\n");
    },
  };
}
