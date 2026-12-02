"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { documentos, evaluaciones, proyectos } from "@/db/schema";
import { env } from "@/env";
import { inngest } from "@/inngest/client";
import { evaluacionRevisada, evaluacionSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { archivoSchema, crearProyectoSchema, registrarDocumentoSchema, revisionSchema } from "./schemas";

/**
 * Cada acción vuelve a validar la sesión y la entrada: una Server Action es
 * un endpoint público y no se puede confiar en lo que mande el cliente.
 */

export type EstadoFormulario = { errores?: Record<string, string[]>; mensaje?: string } | null;

export async function crearProyecto(_prev: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const usuario = await requireUser();
  const parsed = crearProyectoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const [proyecto] = await db
    .insert(proyectos)
    .values({ ...parsed.data, creadoPor: usuario.id })
    .returning({ id: proyectos.id });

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

  const limpio = datos.nombre.normalize("NFD").replace(/[^\w.\-]+/g, "_");
  const storagePath = `${datos.proyectoId}/${crypto.randomUUID()}-${limpio}`;

  const { data, error } = await createAdminClient()
    .storage.from(env.SUPABASE_STORAGE_BUCKET)
    .createSignedUploadUrl(storagePath);
  if (error) throw new Error(`No se pudo preparar la subida: ${error.message}`);

  return { bucket: env.SUPABASE_STORAGE_BUCKET, storagePath: data.path, token: data.token };
}

export async function registrarDocumento(input: z.input<typeof registrarDocumentoSchema>) {
  const usuario = await requireUser();
  const datos = registrarDocumentoSchema.parse(input);
  if (!datos.storagePath.startsWith(`${datos.proyectoId}/`)) throw new Error("Ruta de archivo inválida");
  await asegurarProyecto(datos.proyectoId);

  await db.insert(documentos).values({ ...datos, subidoPor: usuario.id });
  refresh();
}

export async function eliminarDocumento(documentoId: string) {
  await requireUser();
  const id = z.uuid().parse(documentoId);
  const [doc] = await db.delete(documentos).where(eq(documentos.id, id)).returning();
  if (doc) {
    await createAdminClient().storage.from(env.SUPABASE_STORAGE_BUCKET).remove([doc.storagePath]);
  }
  refresh();
}

export async function solicitarEvaluacion(proyectoId: string) {
  const usuario = await requireUser();
  const id = z.uuid().parse(proyectoId);
  await asegurarProyecto(id);

  const [evaluacion] = await db
    .insert(evaluaciones)
    .values({ proyectoId: id, iniciadaPor: usuario.id })
    .returning({ id: evaluaciones.id });

  await inngest.send(evaluacionSolicitada.create({ evaluacionId: evaluacion.id, proyectoId: id }));
  refresh();
}

export async function revisarEvaluacion(input: z.input<typeof revisionSchema>) {
  const usuario = await requireUser();
  const datos = revisionSchema.parse(input);

  const evaluacion = await db.query.evaluaciones.findFirst({
    where: and(eq(evaluaciones.id, datos.evaluacionId), eq(evaluaciones.estado, "esperando_revision")),
    columns: { id: true },
  });
  if (!evaluacion) throw new Error("La evaluación no está esperando revisión");

  // El flujo de Inngest está pausado esperando este evento y registra la decisión.
  await inngest.send(evaluacionRevisada.create({ ...datos, revisorId: usuario.id }));
  refresh();
}

async function asegurarProyecto(id: string) {
  const existe = await db.query.proyectos.findFirst({ where: eq(proyectos.id, id), columns: { id: true } });
  if (!existe) throw new Error("Proyecto no encontrado");
}
