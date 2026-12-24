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
import { clasificacionDisponible } from "@/features/expediente/server/clasificacion-disponible";
import { pendientesClasificacion } from "@/features/expediente/data/pendientes-clasificacion";
import { clasificacionSolicitada, carpetaDriveSincronizacion, documentoRegistrado, entrevistaSolicitada, nombreCortoSolicitado } from "@/inngest/events";
import { crearUrlDeSubida, eliminarArchivos, listarArchivos, moverArchivo, prefijoBorrador, rutaBorrador, rutaDocumento } from "@/lib/storage";
import { actualizarDatosRegistro as guardarDatosRegistro } from "./data/actualizar-datos-registro";
import { actualizarProyecto as guardarProyecto } from "./data/actualizar-proyecto";
import { cambiarColorProyecto as guardarColor } from "./data/cambiar-color-proyecto";
import { cambiarEstadoProyecto } from "./data/cambiar-estado-proyecto";
import { cambiarTipologia as guardarTipologia } from "./data/cambiar-tipologia";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { documentoConHuella } from "@/features/expediente/data/documento-con-huella";
import { crearVersionDocumento } from "@/features/expediente/data/crear-version-documento";
import { cambiarEstadoCarpetaDrive } from "@/features/expediente/data/cambiar-estado-carpeta-drive";
import { decidirEliminadoEnOrigen } from "@/features/expediente/data/decidir-eliminado-en-origen";
import { desvincularCarpetaDrive as quitarCarpetaDrive } from "@/features/expediente/data/desvincular-carpeta-drive";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { obtenerProyecto } from "./data/obtener-proyecto";
import { vincularCarpetaDrive as guardarCarpetaDrive } from "@/features/expediente/data/vincular-carpeta-drive";
import { copiandoPorPrimeraVez, conversionDrive, idCarpetaDeEnlace } from "@/features/expediente/domain/drive";
import { buscarEnTextos } from "@/features/expediente/server/buscar-en-textos";
import { documentosExpediente } from "@/features/expediente/server/documentos-expediente";
import { correoCuentaServicio, ErrorDrive, listarArchivosCarpeta } from "@/features/expediente/server/google-drive";
import { asegurarAccesoCarpetaDrive } from "@/features/expediente/server/google-drive-oauth";
import { crearProyecto as insertarProyecto } from "./data/crear-proyecto";
import { eliminarDocumento as borrarDocumento } from "@/features/expediente/data/eliminar-documento";
import { eliminarProyecto as borrarProyecto } from "./data/eliminar-proyecto";
import { proyectoExiste } from "@/db/proyecto-existe";
import { pasaPorAsistente, puedeMover, radicacionAlMover } from "./domain/estados";
import { archivoBorradorSchema, archivoLeidoSchema, cambiarTipologiaSchema, crearProyectoSchema, datosRegistroSchema } from "./schemas";
import { type CarpetaDriveBorrador, prepararSubidaSchema, registrarDocumentoSchema } from "@/features/expediente/schemas";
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
 * Los archivos van directo del navegador a Supabase Storage con una URL
 * firmada: no pasan por el servidor (las Server Actions limitan el cuerpo).
 * Con la huella, si el expediente ya tiene un documento idéntico no da URL y
 * devuelve su nombre en `duplicado`: los agentes leerían dos veces lo mismo.
 */
export async function prepararSubida(
  input: z.input<typeof prepararSubidaSchema>,
): Promise<{ duplicado: string } | Awaited<ReturnType<typeof crearUrlDeSubida>>> {
  await requireUser();
  const { sha256, ...datos } = prepararSubidaSchema.parse(input);
  await asegurarProyecto(datos.proyectoId);
  const duplicado = sha256 ? await documentoConHuella(datos.proyectoId, sha256) : null;
  if (duplicado) return { duplicado };
  return crearUrlDeSubida(rutaDocumento(datos.proyectoId, datos.nombre));
}

/**
 * Registra el archivo recién subido como documento nuevo o, con `reemplazaA`,
 * como versión nueva de uno del expediente. Si el archivo es idéntico a la
 * versión actual no crea nada, quita la copia subida y devuelve `sinCambios`.
 */
export async function registrarDocumento(
  input: z.input<typeof registrarDocumentoSchema>,
): Promise<{ id: string; sinCambios?: boolean }> {
  const usuario = await requireUser();
  const { reemplazaA, ...datos } = registrarDocumentoSchema.parse(input);
  if (!datos.storagePath.startsWith(`${datos.proyectoId}/`)) throw new Error("Ruta de archivo inválida");
  await asegurarProyecto(datos.proyectoId);

  let id: string;
  let versionId: string;
  if (reemplazaA) {
    const { proyectoId, storagePath, mimeType, tamanoBytes, sha256 } = datos;
    const version = await crearVersionDocumento({
      proyectoId,
      documentoId: reemplazaA,
      origen: "manual",
      storagePath,
      mimeType,
      tamanoBytes,
      sha256,
      creadaPor: usuario.id,
    });
    if (!version || version.igual) {
      await eliminarArchivos([storagePath]).catch((err: unknown) =>
        console.error("registrarDocumento: no se pudo quitar la copia que no se usó:", err),
      );
      if (!version) throw new Error("Ese documento ya no está en el expediente o se cambia desde Google Drive");
      return { id: reemplazaA, sinCambios: true };
    }
    id = reemplazaA;
    versionId = version.versionId;
  } else {
    ({ id, versionId } = await crearDocumento({ ...datos, subidoPor: usuario.id }));
  }
  // Si el evento no sale, el texto se extrae la primera vez que la IA lo pida:
  // no vale la pena hacer fallar la subida por eso.
  await inngest
    .send(documentoRegistrado.create({ versionId }))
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
 * Quita el documento del expediente. Sus archivos se borran de Storage solo si
 * ninguna evaluación leyó alguna de sus versiones.
 */
export async function eliminarDocumento(proyectoId: string, documentoId: string) {
  await requireUser();
  const doc = await borrarDocumento(z.uuid().parse(proyectoId), z.uuid().parse(documentoId));
  if (doc && doc.archivos.length > 0) {
    await eliminarArchivos(doc.archivos).catch((err: unknown) =>
      console.error("eliminarDocumento: no se pudieron borrar los archivos de Storage:", err),
    );
  }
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

export type ResultadoDrive = { error: string } | null;

export type ResultadoInspeccionDrive = { carpeta: CarpetaDriveBorrador } | { error: string };

const enlaceDriveSchema = z.string().trim().min(1).max(500);

/**
 * Revisa una carpeta de Google Drive antes de crear el proyecto para verificar
 * acceso, obtener su nombre y contar cuántos archivos admitidos tiene.
 */
export async function inspeccionarCarpetaDrive(enlace: string): Promise<ResultadoInspeccionDrive> {
  const usuario = await requireUser();
  const limpio = enlaceDriveSchema.safeParse(enlace);
  if (!limpio.success) return { error: "Pega el enlace de una carpeta de Google Drive." };
  const correo = correoCuentaServicio();
  if (!correo) return { error: "Google Drive no está configurado en el gestor." };
  const carpetaId = idCarpetaDeEnlace(limpio.data);
  if (!carpetaId) return { error: "Pega el enlace de una carpeta de Google Drive." };

  try {
    const { nombre } = await asegurarAccesoCarpetaDrive(carpetaId, usuario.id);
    const enDrive = await listarArchivosCarpeta(carpetaId);
    const validos = enDrive.filter((a) => !("omitir" in conversionDrive(a)));
    if (validos.length === 0) {
      return { error: "Esa carpeta no tiene documentos admitidos (PDF, Word, Excel, imágenes o texto)." };
    }
    return { carpeta: { enlace: limpio.data, carpetaId, nombre, archivos: validos.length } };
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) return { error: `El gestor no ve esa carpeta. Compártela con ${correo} como lector.` };
    if (err instanceof ErrorDrive && err.status === 400) return { error: err.message };
    console.error("inspeccionarCarpetaDrive: no se pudo leer la carpeta:", err);
    return { error: "No se pudo leer la carpeta en Drive. Intenta de nuevo." };
  }
}

const vincularDriveSchema = z.object({ proyectoId: z.uuid(), enlace: enlaceDriveSchema });

/**
 * Vincula una carpeta de Google Drive al proyecto y lanza la primera
 * sincronización. La carpeta tiene que estar compartida con la cuenta de
 * servicio del gestor.
 */
export async function vincularCarpetaDrive(input: z.input<typeof vincularDriveSchema>): Promise<ResultadoDrive> {
  const usuario = await requireUser();
  const { proyectoId, enlace } = vincularDriveSchema.parse(input);
  await asegurarProyecto(proyectoId);
  const correo = correoCuentaServicio();
  if (!correo) return { error: "Google Drive no está configurado en el gestor." };
  const carpetaId = idCarpetaDeEnlace(enlace);
  if (!carpetaId) return { error: "Pega el enlace de una carpeta de Google Drive." };

  let nombre: string;
  try {
    ({ nombre } = await asegurarAccesoCarpetaDrive(carpetaId, usuario.id));
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) return { error: `El gestor no ve esa carpeta. Compártela con ${correo} como lector.` };
    if (err instanceof ErrorDrive && err.status === 400) return { error: err.message };
    console.error("vincularCarpetaDrive: no se pudo leer la carpeta:", err);
    return { error: "No se pudo leer la carpeta en Drive. Intenta de nuevo." };
  }

  if (!(await guardarCarpetaDrive({ proyectoId, carpetaId, nombre, vinculadaPor: usuario.id }))) {
    return { error: "El proyecto ya tiene una carpeta vinculada." };
  }
  await pedirSincronizacion(proyectoId);
  refresh();
  return null;
}

async function pedirSincronizacion(proyectoId: string) {
  await inngest.send(carpetaDriveSincronizacion.create({ proyectoId }));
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

/** Copia ya lo que cambió en la carpeta, sin esperar la revisión de cada hora. */
export async function sincronizarCarpetaDrive(proyectoId: string): Promise<ResultadoDrive> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  if (!(await obtenerCarpetaDrive(id))) return { error: "El proyecto no tiene una carpeta vinculada." };
  await pedirSincronizacion(id);
  refresh();
  return null;
}

/** Detiene o reanuda la sincronización. Lo copiado se conserva. */
export async function pausarCarpetaDrive(proyectoId: string, pausar: boolean): Promise<ResultadoDrive> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  if (!(await cambiarEstadoCarpetaDrive(id, pausar ? "pausada" : "activa"))) return { error: "El proyecto no tiene una carpeta vinculada." };
  if (!pausar) await pedirSincronizacion(id);
  refresh();
  return null;
}

/**
 * Desvincula la carpeta. Con `conservar`, lo que trajo queda en el expediente
 * como subido a mano. Si no, se quita del expediente.
 */
export async function desvincularCarpetaDrive(proyectoId: string, conservar: boolean): Promise<ResultadoDrive> {
  await requireUser();
  const archivos = await quitarCarpetaDrive(z.uuid().parse(proyectoId), { conservar: z.boolean().parse(conservar) });
  if (!archivos) return { error: "El proyecto no tiene una carpeta vinculada." };
  if (archivos.length > 0) {
    await eliminarArchivos(archivos).catch((err: unknown) =>
      console.error("desvincularCarpetaDrive: no se pudieron borrar los archivos de Storage:", err),
    );
  }
  refresh();
  return null;
}

/** Conserva o quita del expediente un documento cuyo archivo ya no está en la carpeta de Drive. */
export async function decidirDocumentoEliminadoEnDrive(proyectoId: string, documentoId: string, conservar: boolean): Promise<ResultadoDrive> {
  await requireUser();
  const archivos = await decidirEliminadoEnOrigen(z.uuid().parse(proyectoId), z.uuid().parse(documentoId), {
    conservar: z.boolean().parse(conservar),
  });
  if (!archivos) return { error: "Ese documento ya no está pendiente de decisión." };
  if (archivos.length > 0) {
    await eliminarArchivos(archivos).catch((err: unknown) =>
      console.error("decidirDocumentoEliminadoEnDrive: no se pudieron borrar los archivos de Storage:", err),
    );
  }
  refresh();
  return null;
}

/** Si el aviso no sale, la corrida de cada hora lo recoge: no vale la pena hacer fallar el guardado. */
async function pedirNombreCorto(proyectoId: string) {
  await inngest
    .send(nombreCortoSolicitado.create({ proyectoId }))
    .catch((err: unknown) => console.error("pedirNombreCorto: no se pudo avisar a Hugo:", err));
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
  const datos = turnoSchema.parse(turno);
  // Solo los borradores propios: la ruta de Storage lleva el id del usuario.
  if (!(datos.archivos ?? []).every((a) => a.storagePath.startsWith(prefijoBorrador(usuario.id)))) throw new Error("Archivo no encontrado");
  await inngest.send(entrevistaSolicitada.create({ ...datos, usuarioId: usuario.id }));
}

export async function buscarTextoExpediente(proyectoId: string, consulta: string) {
  await requireUser();
  return buscarEnTextos(z.uuid().parse(proyectoId), z.string().trim().min(2).max(120).parse(consulta));
}

export async function clasificarPendientes(proyectoId: string) {
  await requireUser();
  if (!clasificacionDisponible()) throw new Error("Clasificación no disponible");
  const pendientes = await pendientesClasificacion(z.uuid().parse(proyectoId));
  const versiones = pendientes.filter((d) => !d.referencia);
  for (let i = 0; i < versiones.length; i += 100) {
    await inngest.send(versiones.slice(i, i + 100).map(({ versionId }) => clasificacionSolicitada.create({ versionId })));
  }
  return versiones.map(({ versionId }) => versionId);
}
