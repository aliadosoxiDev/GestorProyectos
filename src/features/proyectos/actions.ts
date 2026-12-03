"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { estadoProyecto } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { documentoRegistrado } from "@/inngest/events";
import { crearUrlDeSubida, eliminarArchivos, rutaDocumento } from "@/lib/storage";
import { actualizarProyecto as guardarProyecto } from "./data/actualizar-proyecto";
import { cambiarEstadoProyecto } from "./data/cambiar-estado-proyecto";
import { crearDocumento } from "./data/crear-documento";
import { crearProyecto as insertarProyecto } from "./data/crear-proyecto";
import { eliminarDocumento as borrarDocumento } from "./data/eliminar-documento";
import { proyectoExiste } from "./data/proyecto-existe";
import { puedeMover } from "./estados";
import { archivoSchema, crearProyectoSchema, registrarDocumentoSchema } from "./schemas";

/**
 * Cada acción vuelve a validar la sesión y la entrada: una Server Action es
 * un endpoint público y no se puede confiar en lo que mande el cliente.
 * Las acciones solo orquestan; las consultas viven en `data/`.
 */

export type ResultadoCrearProyecto = { id: string } | { errores: Record<string, string[] | undefined> };

/** Devuelve el id para que el asistente siga con el expediente sin salir de la página. */
export async function crearProyecto(input: z.input<typeof crearProyectoSchema>): Promise<ResultadoCrearProyecto> {
  const usuario = await requireUser();
  const parsed = crearProyectoSchema.safeParse(input);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const proyecto = await insertarProyecto({ ...parsed.data, creadoPor: usuario.id });
  return { id: proyecto.id };
}

/** Corrige los datos de un proyecto ya creado, p. ej. al volver atrás en el asistente. */
export async function actualizarProyecto(
  proyectoId: string,
  input: z.input<typeof crearProyectoSchema>,
): Promise<ResultadoCrearProyecto> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const parsed = crearProyectoSchema.safeParse(input);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const proyecto = await guardarProyecto(id, parsed.data);
  if (!proyecto) throw new Error("Proyecto no encontrado o ya no está en borrador");
  return { id: proyecto.id };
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

  const { id } = await crearDocumento({ ...datos, subidoPor: usuario.id });
  // Si el evento no sale, el texto se extrae la primera vez que la IA lo pida:
  // no vale la pena hacer fallar la subida por eso.
  await inngest
    .send(documentoRegistrado.create({ documentoId: id }))
    .catch((err: unknown) => console.error("registrarDocumento: no se pudo pedir la extracción del texto:", err));
  refresh();
}

export async function eliminarDocumento(documentoId: string) {
  await requireUser();
  const id = z.uuid().parse(documentoId);
  const doc = await borrarDocumento(id);
  if (doc) await eliminarArchivos([doc.storagePath]);
  refresh();
}

const moverProyectoSchema = z.object({
  id: z.uuid(),
  origen: z.enum(estadoProyecto.enumValues),
  destino: z.enum(estadoProyecto.enumValues),
});

/**
 * Cambio manual de estado desde el tablero. Solo admite las transiciones
 * manuales: las etapas de evaluación las mueve el flujo automático.
 */
export async function moverProyecto(input: z.input<typeof moverProyectoSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { id, origen, destino } = moverProyectoSchema.parse(input);
  if (!puedeMover(origen, destino)) return { error: "Ese cambio de estado no se puede hacer a mano." };

  const movido = await cambiarEstadoProyecto(id, origen, destino);
  refresh();
  return movido ? null : { error: "El proyecto cambió de estado mientras tanto. El tablero ya se actualizó." };
}

async function asegurarProyecto(id: string) {
  if (!(await proyectoExiste(id))) throw new Error("Proyecto no encontrado");
}
