"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { documentoBibliotecaRegistrado } from "@/inngest/events";
import { INDICE } from "@/features/referencia/server/referencia";
import { requireUser, type Usuario } from "@/lib/auth";
import { crearUrlDeSubida, eliminarArchivos, PREFIJO_BIBLIOTECA, rutaBiblioteca } from "@/lib/storage";
import { actualizarDocumentoBiblioteca as guardarMetadatos } from "./data/actualizar-documento-biblioteca";
import { crearDocumentoBiblioteca } from "./data/crear-documento-biblioteca";
import { eliminarDocumentoBiblioteca as borrarDocumento } from "./data/eliminar-documento-biblioteca";
import { marcarExtraccionFallida } from "./data/marcar-extraccion-fallida";
import { slugsOcupados } from "./data/slugs-ocupados";
import {
  archivoBibliotecaSchema,
  metadatosBibliotecaSchema,
  registrarBibliotecaSchema,
  type ErroresBiblioteca,
} from "./schemas";
import { slugDe, slugLibre } from "./slug";

/**
 * Lo que se sube a la biblioteca lo lee Hugo en todas las conversaciones:
 * solo lo administran las personas de `ADMIN_EMAILS`, como el catálogo de
 * requisitos. Cada acción valida sesión, permiso y entrada.
 */

function exigirAdmin(usuario: Usuario) {
  if (!usuario.admin) throw new Error("Solo un administrador puede cambiar la biblioteca");
}

const slugSchema = z.string().trim().min(1).max(80);

export type ResultadoBiblioteca = { slug: string } | { errores: ErroresBiblioteca };

/** URL firmada para que el navegador suba el original directo a Storage (las Server Actions limitan el cuerpo). */
export async function prepararSubidaBiblioteca(input: z.input<typeof archivoBibliotecaSchema>) {
  exigirAdmin(await requireUser());
  const datos = archivoBibliotecaSchema.parse(input);
  return crearUrlDeSubida(rutaBiblioteca(datos.nombre));
}

/** Registra el archivo ya subido y pide extraer su texto. */
export async function registrarDocumentoBiblioteca(
  archivo: z.input<typeof registrarBibliotecaSchema>,
  metadatos: z.input<typeof metadatosBibliotecaSchema>,
): Promise<ResultadoBiblioteca> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const datosArchivo = registrarBibliotecaSchema.parse(archivo);
  if (!datosArchivo.storagePath.startsWith(PREFIJO_BIBLIOTECA)) throw new Error("Ruta de archivo inválida");
  const parsed = metadatosBibliotecaSchema.safeParse(metadatos);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  // Los ids del repositorio también cuentan: Hugo no puede ver dos documentos con el mismo id.
  const base = slugDe(parsed.data.titulo);
  // Si dos archivos con el mismo título se registran a la vez, el segundo encuentra el slug tomado y elige otro.
  let creado: { id: string; slug: string } | null = null;
  for (let intento = 0; !creado && intento < 3; intento++) {
    creado = await crearDocumentoBiblioteca({
      ...parsed.data,
      slug: slugLibre(base, [...INDICE.documentos.map((d) => d.id), ...(await slugsOcupados(base))]),
      archivo: datosArchivo.nombre,
      storagePath: datosArchivo.storagePath,
      mimeType: datosArchivo.mimeType,
      tamanoBytes: datosArchivo.tamanoBytes,
      subidoPor: usuario.id,
    });
  }
  if (!creado) throw new Error("No se pudo elegir un id libre para el documento");
  const { id, slug } = creado;
  // Si el evento no sale, el archivo queda marcado como no leído y la pantalla pide subirlo otra vez.
  await inngest.send(documentoBibliotecaRegistrado.create({ documentoId: id })).catch(async (err: unknown) => {
    console.error("registrarDocumentoBiblioteca: no se pudo pedir la extracción del texto:", err);
    await marcarExtraccionFallida(id);
  });
  refresh();
  return { slug };
}

export async function actualizarDocumentoBiblioteca(
  slugDocumento: string,
  metadatos: z.input<typeof metadatosBibliotecaSchema>,
): Promise<ResultadoBiblioteca> {
  exigirAdmin(await requireUser());
  const slug = slugSchema.parse(slugDocumento);
  const parsed = metadatosBibliotecaSchema.safeParse(metadatos);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  if (!(await guardarMetadatos(slug, parsed.data))) throw new Error("Documento no encontrado");
  refresh();
  return { slug };
}

/**
 * Retira un archivo subido desde la app: Hugo deja de verlo en la siguiente
 * pregunta. Los del repositorio no se retiran desde aquí. Si Storage falla,
 * el original queda huérfano, pero ya nadie lo lee.
 */
export async function eliminarDocumentoBiblioteca(slugDocumento: string) {
  exigirAdmin(await requireUser());
  const slug = slugSchema.parse(slugDocumento);
  const storagePath = await borrarDocumento(slug);
  if (!storagePath) throw new Error("Documento no encontrado");
  await eliminarArchivos([storagePath]).catch((err: unknown) =>
    console.error("eliminarDocumentoBiblioteca: no se pudo borrar el original de Storage:", err),
  );
}
