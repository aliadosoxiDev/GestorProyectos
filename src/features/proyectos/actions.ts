"use server";

import { getClientSubscriptionToken } from "inngest/react";
import { canalEntrevista, turnoSchema, type Turno } from "./entrevista";
import { refresh, revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { z } from "zod";
import { colorProyecto, estadoProyecto } from "@/db/schema";
import { carpetaGenerados } from "@/features/conversaciones/documentos";
import { fotografiarModeloMga } from "@/features/mga/server/armar-modelo-mga";
import { requireUser } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { documentoRegistrado, entrevistaSolicitada, formatosSolicitados, nombreCortoSolicitado } from "@/inngest/events";
import { crearUrlDeSubida, eliminarArchivos, listarArchivos, moverArchivo, prefijoBorrador, rutaBorrador, rutaDocumento } from "@/lib/storage";
import { actualizarDatosRegistro as guardarDatosRegistro } from "./data/actualizar-datos-registro";
import { actualizarProyecto as guardarProyecto } from "./data/actualizar-proyecto";
import { cambiarColorProyecto as guardarColor } from "./data/cambiar-color-proyecto";
import { cambiarEstadoProyecto } from "./data/cambiar-estado-proyecto";
import { cambiarTipologia as guardarTipologia } from "./data/cambiar-tipologia";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { obtenerProyecto } from "./data/obtener-proyecto";
import { copiandoPorPrimeraVez } from "@/features/expediente/domain/drive";
import { documentosExpediente } from "@/features/expediente/server/documentos-expediente";
import { crearProyecto as insertarProyecto } from "./data/crear-proyecto";
import { eliminarProyecto as borrarProyecto } from "./data/eliminar-proyecto";
import { proyectoExiste } from "@/db/proyecto-existe";
import { pasaPorAsistente, puedeMover, radicacionAlMover } from "./domain/estados";
import { archivoBorradorSchema, archivoLeidoSchema, cambiarTipologiaSchema, crearProyectoSchema, datosRegistroSchema } from "./schemas";
import type { DocumentoVisor } from "@/features/expediente/types";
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
  // Todo proyecto entra por Ideación: si ya trae material, Hugo arma la idea con él.
  if (parsed.data.estado !== "ideacion") return { errores: { estado: ["Todo proyecto empieza en Ideación"] } };

  const proyecto = await insertarProyecto({ ...parsed.data, creadoPor: usuario.id });
  await pedirNombreCorto(proyecto.id);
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
  if (!proyecto) throw new Error("Proyecto no encontrado, ya no se puede corregir desde el asistente o le falta la idea aprobada");
  if (parsed.data.estado === "expediente") {
    // Hugo llena los formatos de Estructuración. Si el aviso no sale, se piden desde Formatos.
    await inngest
      .send(formatosSolicitados.create({ proyectoId: id }))
      .catch((err: unknown) => console.error("actualizarProyecto: no se pudo pedir el llenado de formatos:", err));
  }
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
  if (!datos.nombreCorto) await pedirNombreCorto(id);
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
 * Subida de un archivo para que Hugo llene el formulario antes de que exista
 * el proyecto. Queda en la carpeta de borradores del usuario hasta que
 * `adjuntarBorrador` lo pasa al expediente.
 */
export async function prepararSubidaBorrador(input: z.input<typeof archivoBorradorSchema>) {
  const usuario = await requireUser();
  const datos = archivoBorradorSchema.parse(input);
  return crearUrlDeSubida(rutaBorrador(usuario.id, datos.borradorId, datos.nombre), datos.mimeType);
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
  if (!(await proyectoExiste(proyectoId))) throw new Error("Proyecto no encontrado");

  const resultados = await enParalelo(archivos, 5, async (archivo): Promise<(DocumentoVisor & { versionId: string }) | null> => {
    try {
      if (!archivo.storagePath.startsWith(prefijoBorrador(usuario.id))) throw new Error("Ruta de archivo inválida");
      const storagePath = rutaDocumento(proyectoId, archivo.nombre);
      await moverArchivo(archivo.storagePath, storagePath);
      const { nombre, mimeType, tamanoBytes } = archivo;
      const { id, versionId } = await crearDocumento({ proyectoId, nombre, mimeType, tamanoBytes, storagePath, subidoPor: usuario.id });
      return { id, versionId, nombre, mimeType, tamanoBytes };
    } catch (err) {
      console.error(`adjuntarBorrador: no se pudo adjuntar ${archivo.nombre}:`, err);
      return null;
    }
  });
  const adjuntados = resultados.filter((d) => d !== null);
  const fallidos = archivos.filter((_, i) => resultados[i] === null).map((a) => a.nombre);
  if (adjuntados.length > 0) {
    await inngest
      .send(adjuntados.map((d) => documentoRegistrado.create({ versionId: d.versionId })))
      .catch((err: unknown) => console.error("adjuntarBorrador: no se pudo pedir la extracción del texto:", err));
  }
  // El visor abre la versión actual: no se le fija una.
  return { documentos: adjuntados.map((d) => ({ id: d.id, nombre: d.nombre, mimeType: d.mimeType, tamanoBytes: d.tamanoBytes })), fallidos };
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
  const usuario = await requireUser();
  const { id, origen, destino } = moverProyectoSchema.parse(input);
  if (!puedeMover(origen, destino)) return { error: "Ese cambio de estado no se puede hacer a mano." };
  if (pasaPorAsistente(origen, destino)) return { error: "Para pasar a estructuración completa la clasificación normativa desde el proyecto." };

  const movido = await cambiarEstadoProyecto(id, origen, destino, radicacionAlMover(origen, destino));
  if (movido && destino === "radicado") await fotografiarModeloMga(id, "radicar", usuario.id);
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

/**
 * Documentos actuales del proyecto y si su carpeta de Drive sigue copiando
 * por primera vez, para mostrar el avance en vivo dentro del asistente.
 */
export async function estadoExpedienteDrive(
  proyectoId: string,
): Promise<{ documentos: DocumentoVisor[]; sincronizando: boolean } | null> {
  await requireUser();
  const proyecto = await obtenerProyecto(z.uuid().parse(proyectoId));
  if (!proyecto) return null;
  return { documentos: documentosExpediente(proyecto), sincronizando: copiandoPorPrimeraVez(proyecto.carpetaDrive) };
}

/** Si el aviso no sale, la corrida de cada hora lo recoge: no vale la pena hacer fallar el guardado. */
async function pedirNombreCorto(proyectoId: string) {
  await inngest
    .send(nombreCortoSolicitado.create({ proyectoId }))
    .catch((err: unknown) => console.error("pedirNombreCorto: no se pudo avisar a Hugo:", err));
}

export async function tokenEntrevista(id: string) {
  const usuario = await requireUser();
  return getClientSubscriptionToken(inngest, { channel: canalEntrevista(usuario.id, z.uuid().parse(id)), topics: ["resultado"] });
}

export async function solicitarEntrevista(turno: Turno) {
  const usuario = await requireUser();
  const datos = turnoSchema.parse(turno);
  // Solo los borradores propios: la ruta de Storage lleva el id del usuario.
  if (!(datos.archivos ?? []).every((a) => a.storagePath.startsWith(prefijoBorrador(usuario.id)))) throw new Error("Archivo no encontrado");
  await inngest.send(entrevistaSolicitada.create({ ...datos, usuarioId: usuario.id }));
}
