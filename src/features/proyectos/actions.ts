"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { canalEntrevista, turnoSchema, type Turno } from "./entrevista";
import { refresh, revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { z } from "zod";
import { colorProyecto, estadoProyecto } from "@/db/schema";
import { carpetaGenerados } from "@/features/conversaciones/documentos";
import { requireUser } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { documentoRegistrado, entrevistaSolicitada } from "@/inngest/events";
import { crearUrlDeSubida, eliminarArchivos, listarArchivos, moverArchivo, prefijoBorrador, rutaBorrador, rutaDocumento } from "@/lib/storage";
import { actualizarDatosRegistro as guardarDatosRegistro } from "./data/actualizar-datos-registro";
import { actualizarProyecto as guardarProyecto } from "./data/actualizar-proyecto";
import { cambiarColorProyecto as guardarColor } from "./data/cambiar-color-proyecto";
import { cambiarEstadoProyecto } from "./data/cambiar-estado-proyecto";
import { cambiarTipologia as guardarTipologia } from "./data/cambiar-tipologia";
import { crearDocumento } from "./data/crear-documento";
import { crearProyecto as insertarProyecto } from "./data/crear-proyecto";
import { eliminarDocumento as borrarDocumento } from "./data/eliminar-documento";
import { eliminarProyecto as borrarProyecto } from "./data/eliminar-proyecto";
import { proyectoExiste } from "./data/proyecto-existe";
import { pasaPorAsistente, puedeMover, radicacionAlMover } from "./estados";
import {
  archivoBorradorSchema,
  archivoLeidoSchema,
  archivoSchema,
  cambiarTipologiaSchema,
  crearProyectoSchema,
  datosRegistroSchema,
  registrarDocumentoSchema,
} from "./schemas";
import type { DocumentoVisor } from "./types";
import { enParalelo } from "@/lib/en-paralelo";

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
  if (!proyecto) throw new Error("Proyecto no encontrado o ya no se puede corregir desde el asistente");
  return { id: proyecto.id };
}

/**
 * Nombre definitivo, BPIN, contribuyente y fecha de radicación, en cualquier
 * estado del proyecto. La fecha llega como día (AAAA-MM-DD) y se guarda al
 * mediodía de Colombia para que no cambie de día con la zona horaria.
 */
export async function actualizarDatosRegistro(
  proyectoId: string,
  input: z.input<typeof datosRegistroSchema>,
): Promise<{ errores: Record<string, string[] | undefined> } | null> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const parsed = datosRegistroSchema.safeParse(input);
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const { radicadoEn, ...datos } = parsed.data;
  const proyecto = await guardarDatosRegistro(id, { ...datos, radicadoEn: radicadoEn ? new Date(`${radicadoEn}T17:00:00Z`) : null });
  if (!proyecto) throw new Error("Proyecto no encontrado");
  refresh();
  return null;
}

/** Tipología del Anexo 1 de un proyecto ya creado, en cualquier estado. Cuenta desde la próxima evaluación. */
export async function cambiarTipologia(input: z.input<typeof cambiarTipologiaSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { proyectoId, tipologia } = cambiarTipologiaSchema.parse(input);
  if (!(await guardarTipologia(proyectoId, tipologia))) return { error: "Esa tipología no es de la línea del proyecto." };
  refresh();
  return null;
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
  return { id };
}

/**
 * Subida de un archivo para que Hugo llene el formulario antes de que exista
 * el proyecto. Queda en la carpeta de borradores del usuario hasta que
 * `adjuntarBorrador` lo pasa al expediente.
 */
export async function prepararSubidaBorrador(input: z.input<typeof archivoBorradorSchema>) {
  const usuario = await requireUser();
  const datos = archivoBorradorSchema.parse(input);
  return crearUrlDeSubida(rutaBorrador(usuario.id, datos.borradorId, datos.nombre));
}

/** Quita un archivo del borrador antes de crear el proyecto. */
export async function quitarArchivoBorrador(storagePath: string) {
  const usuario = await requireUser();
  const ruta = z.string().min(1).parse(storagePath);
  if (!ruta.startsWith(prefijoBorrador(usuario.id))) throw new Error("Ruta de archivo inválida");
  await eliminarArchivos([ruta]);
}

/** Tope por llamada: el asistente manda los expedientes grandes en tandas. */
const adjuntarBorradorSchema = z.object({ proyectoId: z.uuid(), archivos: z.array(archivoLeidoSchema).max(60) });

/**
 * Pasa al expediente del proyecto recién creado los archivos que Hugo leyó:
 * los mueve a su carpeta y los registra como si se hubieran subido ahí. Un
 * archivo que falle no detiene a los demás: se devuelve su nombre.
 */
export async function adjuntarBorrador(
  input: z.input<typeof adjuntarBorradorSchema>,
): Promise<{ documentos: DocumentoVisor[]; fallidos: string[] }> {
  const usuario = await requireUser();
  const { proyectoId, archivos } = adjuntarBorradorSchema.parse(input);
  await asegurarProyecto(proyectoId);

  const resultados = await enParalelo(archivos, 5, async (archivo): Promise<DocumentoVisor | null> => {
    try {
      if (!archivo.storagePath.startsWith(prefijoBorrador(usuario.id))) throw new Error("Ruta de archivo inválida");
      const storagePath = rutaDocumento(proyectoId, archivo.nombre);
      await moverArchivo(archivo.storagePath, storagePath);
      const { nombre, mimeType, tamanoBytes } = archivo;
      const { id } = await crearDocumento({ proyectoId, nombre, mimeType, tamanoBytes, storagePath, subidoPor: usuario.id });
      return { id, nombre, mimeType, tamanoBytes };
    } catch (err) {
      console.error(`adjuntarBorrador: no se pudo adjuntar ${archivo.nombre}:`, err);
      return null;
    }
  });
  const documentos = resultados.filter((d) => d !== null);
  const fallidos = archivos.filter((_, i) => resultados[i] === null).map((a) => a.nombre);
  if (documentos.length > 0) {
    await inngest
      .send(documentos.map((d) => documentoRegistrado.create({ documentoId: d.id })))
      .catch((err: unknown) => console.error("adjuntarBorrador: no se pudo pedir la extracción del texto:", err));
  }
  return { documentos, fallidos };
}

export async function eliminarDocumento(documentoId: string) {
  await requireUser();
  const id = z.uuid().parse(documentoId);
  const doc = await borrarDocumento(id);
  if (doc) await eliminarArchivos([doc.storagePath]);
  refresh();
}

/**
 * Borra el proyecto con todo su expediente, evaluaciones y conversaciones, y
 * vuelve al tablero. Si Storage falla los archivos quedan huérfanos, pero el
 * proyecto ya no existe: no vale la pena revertir el borrado por eso.
 */
export async function eliminarProyecto(proyectoId: string): Promise<{ error: string }> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const archivos = await borrarProyecto(id);
  if (!archivos) return { error: "No se puede eliminar mientras la IA evalúa el proyecto. Espera a que termine." };

  // Los documentos que Hugo generó en los hilos no tienen fila en la BD: se buscan en su carpeta.
  const generados = await listarArchivos(carpetaGenerados(id)).catch((err: unknown) => {
    console.error("eliminarProyecto: no se pudieron listar los documentos generados:", err);
    return [];
  });
  const todos = [...archivos, ...generados];
  if (todos.length > 0) {
    await eliminarArchivos(todos).catch((err: unknown) =>
      console.error("eliminarProyecto: no se pudieron borrar los archivos de Storage:", err),
    );
  }
  // El redirect por sí solo reutiliza el layout de la caché del cliente y el
  // proyecto seguiría en "Recientes" del sidebar: hay que invalidarlo antes.
  revalidatePath("/", "layout");
  // Sin `replace`, volver atrás llevaría a la página de un proyecto que ya no existe.
  redirect("/", RedirectType.replace);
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
  if (pasaPorAsistente(origen, destino)) return { error: "Para pasar a estructuración completa la clasificación normativa desde el proyecto." };

  const movido = await cambiarEstadoProyecto(id, origen, destino, radicacionAlMover(origen, destino));
  refresh();
  return movido ? null : { error: "El proyecto cambió de estado mientras tanto. El tablero ya se actualizó." };
}

const cambiarColorSchema = z.object({ id: z.uuid(), color: z.enum(colorProyecto.enumValues) });

/** Color con que se ve el proyecto en el tablero y en la vista de carpetas. */
export async function cambiarColorProyecto(input: z.input<typeof cambiarColorSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { id, color } = cambiarColorSchema.parse(input);
  const guardado = await guardarColor(id, color);
  refresh();
  return guardado ? null : { error: "El proyecto ya no existe." };
}

async function asegurarProyecto(id: string) {
  if (!(await proyectoExiste(id))) throw new Error("Proyecto no encontrado");
}

export async function tokenEntrevista(id: string) {
  const usuario = await requireUser();
  return getClientSubscriptionToken(inngest, { channel: canalEntrevista(usuario.id, z.uuid().parse(id)), topics: ["resultado"] });
}

export async function solicitarEntrevista(turno: Turno) {
  const usuario = await requireUser();
  await inngest.send(entrevistaSolicitada.create({ ...turnoSchema.parse(turno), usuarioId: usuario.id }));
}
