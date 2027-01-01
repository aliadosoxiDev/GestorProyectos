import "server-only";
import { createHash } from "node:crypto";
import { listarArchivosDrive } from "@/features/expediente/data/listar-archivos-drive";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { planSincronizacion } from "@/features/expediente/domain/drive";
import { buscarArchivoDrive, listaCorta } from "@/features/expediente/domain/estado-drive";
import { correoCuentaServicio, ErrorDrive, listarArchivosCarpeta } from "@/features/expediente/server/google-drive";
import { inngest } from "@/inngest/client";
import { carpetaDriveSincronizacion } from "@/inngest/events";

/** Leer una carpeta con cientos de subcarpetas tarda. Pasado esto, responde con lo guardado. */
const ESPERA_LISTADO_MS = 40_000;

const fecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

async function conLimite<T>(promesa: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error("Drive tardó demasiado en responder")), ESPERA_LISTADO_MS);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(reloj);
  }
}

/** Ventana corta de deduplicación por si una corrida se detiene sin cambiar `carpeta.updatedAt`. */
const VENTANA_DEDUP_MS = 5 * 60_000;

/** Identificador estable de Inngest por carpeta, su `updatedAt`, ventana de 5 minutos y novedades pendientes. */
export function idEventoSincronizacionDrive(
  proyectoId: string,
  carpetaId: string,
  carpetaActualizadaEn: Date,
  pendientes: readonly { id: string; version: string | null; md5: string | null; ruta: string }[],
  ahora = Date.now(),
): string {
  const canonico = pendientes
    .map((a) => [a.id, a.version ?? "", a.md5 ?? "", a.ruta])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]) || a[3].localeCompare(b[3]));
  const ventana = Math.floor(ahora / VENTANA_DEDUP_MS);
  const huella = createHash("sha256")
    .update(JSON.stringify([carpetaId, carpetaActualizadaEn.toISOString(), ventana, canonico]))
    .digest("hex")
    .slice(0, 24);
  return `drive-sync-${proyectoId}-${huella}`;
}

/**
 * Versión MCP de `revisarDrive`: compara en vivo la carpeta de Drive con el
 * expediente y pide la sincronización usando un `id` estable por carpeta y
 * huella de novedades pendientes, sin ventanas de tiempo ni cambios a Hugo.
 */
export async function revisarDriveMcp(proyectoId: string, archivo: string | null) {
  const carpeta = await obtenerCarpetaDrive(proyectoId);
  if (!carpeta) return { vinculada: false as const, nota: "El proyecto no tiene una carpeta de Drive vinculada. Se vincula desde la tarjeta de Drive del expediente." };

  const base = {
    vinculada: true as const,
    carpeta: carpeta.nombre,
    ultimaCopia: carpeta.ultimaSincronizacion ? fecha.format(carpeta.ultimaSincronizacion) : "Todavía no termina la primera",
    documentosCopiados: carpeta.documentos,
    ...(carpeta.ultimoError ? { ultimoError: carpeta.ultimoError } : {}),
  };

  let enDrive;
  try {
    enDrive = await conLimite(listarArchivosCarpeta(carpeta.carpetaId));
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) {
      const correo = correoCuentaServicio();
      return { ...base, error: `El gestor ya no ve la carpeta. Hay que compartirla otra vez como lector${correo ? ` con ${correo}` : ""}.` };
    }
    console.warn("revisarDrive(mcp): no se pudo leer la carpeta:", err);
    return { ...base, error: "No se pudo leer la carpeta en este momento. Lo de arriba es lo último que se guardó: no afirmes que un archivo no está en Drive.", reintentable: true };
  }

  const copiados = await listarArchivosDrive(proyectoId);
  const plan = planSincronizacion(enDrive, copiados);
  const pendientes = [...plan.nuevos, ...plan.cambiados];
  const coincidencias = archivo ? buscarArchivoDrive(archivo, enDrive, copiados, plan) : null;

  let copia = "El expediente está al día con la carpeta.";
  if (pendientes.length > 0 && carpeta.estado === "pausada") {
    copia = "La sincronización está pausada: nada se copia hasta que el equipo la reanude en la tarjeta de Drive del expediente.";
  } else if (pendientes.length > 0) {
    const id = idEventoSincronizacionDrive(proyectoId, carpeta.carpetaId, carpeta.updatedAt, pendientes);
    try {
      await inngest.send({ ...carpetaDriveSincronizacion.create({ proyectoId }), id });
      copia = "Se pidió la sincronización para estas novedades. Cada archivo se podrá leer unos minutos después, cuando termine la copia y se extraiga su texto.";
    } catch (err) {
      console.warn("revisarDrive(mcp): no se pudo pedir la sincronización:", err);
      copia = "No se pudo adelantar la copia: entran en la próxima revisión programada.";
    }
  }

  return {
    ...base,
    ...(coincidencias
      ? { archivoBuscado: coincidencias.length > 0 ? coincidencias : "Ningún archivo de la carpeta se parece a ese nombre. Pide el nombre exacto o que confirmen que está en esa carpeta." }
      : {}),
    nuevos: listaCorta(plan.nuevos.map((a) => a.ruta)),
    conCambios: listaCorta(plan.cambiados.map((a) => a.ruta)),
    copia,
  };
}
