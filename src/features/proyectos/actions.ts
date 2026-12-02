"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { crearUrlDeSubida, eliminarArchivos, rutaDocumento } from "@/lib/storage";
import { crearDocumento } from "./data/crear-documento";
import { crearProyecto as insertarProyecto } from "./data/crear-proyecto";
import { eliminarDocumento as borrarDocumento } from "./data/eliminar-documento";
import { proyectoExiste } from "./data/proyecto-existe";
import { archivoSchema, crearProyectoSchema, registrarDocumentoSchema } from "./schemas";

/**
 * Cada acción vuelve a validar la sesión y la entrada: una Server Action es
 * un endpoint público y no se puede confiar en lo que mande el cliente.
 * Las acciones solo orquestan; las consultas viven en `data/`.
 */

export type EstadoFormulario = { errores?: Record<string, string[]>; mensaje?: string } | null;

export async function crearProyecto(_prev: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const usuario = await requireUser();
  const parsed = crearProyectoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const proyecto = await insertarProyecto({ ...parsed.data, creadoPor: usuario.id });
  redirect(`/proyectos/${proyecto.id}`);
}

/**
 * Los archivos van directo del navegador a Supabase Storage con una URL
 * firmada: no pasan por el servidor (las Server Actions limitan el cuerpo).
 */
export async function prepararSubida(input: z.input<typeof archivoSchema>) {
  await requireUser();
  const datos = archivoSchema.parse(input);
  await asegurarProyecto(datos.proyectoId);
  return crearUrlDeSubida(rutaDocumento(datos.proyectoId, datos.nombre));
}

export async function registrarDocumento(input: z.input<typeof registrarDocumentoSchema>) {
  const usuario = await requireUser();
  const datos = registrarDocumentoSchema.parse(input);
  if (!datos.storagePath.startsWith(`${datos.proyectoId}/`)) throw new Error("Ruta de archivo inválida");
  await asegurarProyecto(datos.proyectoId);

  await crearDocumento({ ...datos, subidoPor: usuario.id });
  refresh();
}

export async function eliminarDocumento(documentoId: string) {
  await requireUser();
  const id = z.uuid().parse(documentoId);
  const doc = await borrarDocumento(id);
  if (doc) await eliminarArchivos([doc.storagePath]);
  refresh();
}

async function asegurarProyecto(id: string) {
  if (!(await proyectoExiste(id))) throw new Error("Proyecto no encontrado");
}
