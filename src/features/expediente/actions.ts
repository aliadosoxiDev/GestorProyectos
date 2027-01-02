"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { inngest } from "@/inngest/client";
import { clasificacionDisponible } from "./server/clasificacion-disponible";
import { pendientesClasificacion } from "./data/pendientes-clasificacion";
import { clasificacionSolicitada, carpetaDriveSincronizacion, documentoRegistrado } from "@/inngest/events";
import { crearUrlDeSubida, eliminarArchivos, rutaDocumento } from "@/lib/storage";
import { crearDocumento } from "./data/crear-documento";
import { documentoConHuella } from "./data/documento-con-huella";
import { crearVersionDocumento } from "./data/crear-version-documento";
import { cambiarEstadoCarpetaDrive } from "./data/cambiar-estado-carpeta-drive";
import { decidirEliminadoEnOrigen } from "./data/decidir-eliminado-en-origen";
import { desvincularCarpetaDrive as quitarCarpetaDrive } from "./data/desvincular-carpeta-drive";
import { obtenerCarpetaDrive } from "./data/obtener-carpeta-drive";
import { vincularCarpetaDrive as guardarCarpetaDrive } from "./data/vincular-carpeta-drive";
import { conversionDrive, convieneRevisar, idCarpetaDeEnlace, VIGENCIA_REVISION_MS } from "./domain/drive";
import { buscarEnTextos } from "./server/buscar-en-textos";
import { correoCuentaServicio, ErrorDrive, listarArchivosCarpeta } from "./server/google-drive";
import { asegurarAccesoCarpetaDrive, mensajeSinAcceso, pickerDriveDisponible } from "./server/google-drive-oauth";
import { eliminarDocumento as borrarDocumento } from "./data/eliminar-documento";
import { proyectoExiste } from "@/db/proyecto-existe";
import { type CarpetaDriveBorrador, prepararSubidaSchema, registrarDocumentoSchema } from "./schemas";

/**
 * Acciones del expediente: subir, reemplazar y quitar documentos, la carpeta de
 * Google Drive y la búsqueda. Cada una valida la sesión y la entrada, y solo
 * orquesta: las consultas viven en `data/`.
 */

/** `darAcceso`: el gestor no ve la carpeta y puede ofrecer compartirla con el permiso de la persona. */
type FalloDrive = { error: string; darAcceso?: boolean };

export type ResultadoDrive = FalloDrive | null;

export type ResultadoInspeccionDrive = { carpeta: CarpetaDriveBorrador } | FalloDrive;

/**
 * Los archivos van directo del navegador al almacén con una URL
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
  if (duplicado) return { duplicado: duplicado.nombre };
  return crearUrlDeSubida(rutaDocumento(datos.proyectoId, datos.nombre), datos.mimeType);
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
      return { error: "Esa carpeta no tiene documentos admitidos (PDF, Word, PowerPoint, Excel, imágenes o texto)." };
    }
    return { carpeta: { enlace: limpio.data, carpetaId, nombre, archivos: validos.length } };
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) return { error: mensajeSinAcceso(err, correo), darAcceso: pickerDriveDisponible() };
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
    if (err instanceof ErrorDrive && err.sinAcceso) return { error: mensajeSinAcceso(err, correo), darAcceso: pickerDriveDisponible() };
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
 * Pide revisar la carpeta al abrir el proyecto, si la última revisión no es
 * reciente. Devuelve la fecha de la carpeta al pedirla, para saber cuándo
 * terminó, o null si no hacía falta.
 */
export async function revisarDriveAlAbrir(proyectoId: string): Promise<string | null> {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const carpeta = await obtenerCarpetaDrive(id);
  const ahora = new Date();
  if (!carpeta || !convieneRevisar(carpeta, ahora)) return null;
  // Con el mismo id, Inngest ignora la que pida otra pestaña u otra persona a la vez.
  const turno = Math.floor(ahora.getTime() / VIGENCIA_REVISION_MS);
  await inngest.send(carpetaDriveSincronizacion.create({ proyectoId: id, automatica: true }, { id: `drive-al-abrir-${id}-${turno}` }));
  return carpeta.updatedAt.toISOString();
}

/** Copia ya lo que cambió en la carpeta, sin esperar la revisión programada. */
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

async function asegurarProyecto(id: string) {
  if (!(await proyectoExiste(id))) throw new Error("Proyecto no encontrado");
}
