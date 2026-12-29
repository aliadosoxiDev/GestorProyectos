import "server-only";
import type { DocumentoExpediente } from "@/db/expediente";
import type { obtenerCarpetaDrive } from "../data/obtener-carpeta-drive";
import { clasificacionDisponible as puedeClasificar } from "./clasificacion-disponible";
import { enlaceCarpeta } from "../domain/drive";
import { cuandoSeReviso } from "../domain/veredicto-drive";
import type { DocumentoVisor, DriveExpediente } from "../types";
import { correoCuentaServicio } from "./google-drive";
import { pickerDriveDisponible } from "./google-drive-oauth";

export const clasificacionDisponible = puedeClasificar();

/** Lo que se necesita del proyecto para listar su expediente. Lo cumple el detalle del proyecto. */
type ConExpediente = {
  documentos: readonly DocumentoExpediente[];
  /** Documentos de Drive cuyo archivo ya no está en la carpeta. */
  eliminadosEnDrive: readonly string[];
  /** La última evaluación primero, con las versiones que leyó. */
  evaluaciones: readonly { versiones: readonly { versionId: string; cobertura: DocumentoVisor["cobertura"] }[] }[];
};

/** Documentos del expediente listos para el visor. Marca los que vienen de la biblioteca de referencia. */
export function documentosExpediente(proyecto: ConExpediente): DocumentoVisor[] {
  const cobertura = new Map(proyecto.evaluaciones[0]?.versiones.map((v) => [v.versionId, v.cobertura]));
  const eliminados = new Set(proyecto.eliminadosEnDrive);
  return proyecto.documentos.map((documento) => ({
    id: documento.id,
    nombre: documento.nombre,
    ficha: documento.ficha,
    estadoTexto: documento.estadoTexto,
    versionActualId: documento.versionId,
    cobertura: cobertura.get(documento.versionId),
    mimeType: documento.mimeType,
    tamanoBytes: documento.tamanoBytes,
    origen: documento.origen,
    numero: documento.numero,
    eliminadoEnDrive: eliminados.has(documento.id),
    esReferencia: documento.referencia !== null,
  }));
}

/** Cuánto se espera que tarde en leerse lo último que se copió. Después, la página deja de refrescarse sola. */
const PLAZO_LECTURA_MS = 10 * 60_000;

/** La revisión programada corre al menos cada hora: tres sin una es que algo falló. */
const PLAZO_REVISION_MS = 3 * 60 * 60_000;

/** La carpeta de Drive del proyecto y el correo con que se comparte, para la tarjeta del expediente. */
export function driveExpediente(
  proyecto: { carpetaDrive: Awaited<ReturnType<typeof obtenerCarpetaDrive>> },
  ahora = new Date(),
): DriveExpediente {
  const c = proyecto.carpetaDrive;
  return {
    correo: correoCuentaServicio(),
    pickerDisponible: pickerDriveDisponible(),
    carpeta: c
      ? {
          nombre: c.nombre,
          enlace: enlaceCarpeta(c.carpetaId),
          estado: c.estado,
          documentos: c.documentos,
          ultimaSincronizacion: c.ultimaSincronizacion?.toISOString() ?? null,
          revisada: c.ultimaSincronizacion ? cuandoSeReviso(c.ultimaSincronizacion, ahora) : null,
          ultimoError: c.ultimoError,
          actualizadaEn: c.updatedAt.toISOString(),
          omitidos: c.omitidos.filter((o) => !o.comprobando && !o.porCopiar),
          comprobando: c.omitidos.reduce((n, o) => n + (o.comprobando && new Date(o.comprobando.hasta) > ahora ? o.comprobando.archivos : 0), 0),
          // Con error o en pausa no hay otra tanda en camino.
          porCopiar: c.estado === "activa" && !c.ultimoError ? c.omitidos.reduce((n, o) => n + (o.porCopiar ?? 0), 0) : 0,
          recienRevisada: c.ultimaSincronizacion !== null && ahora.getTime() - c.ultimaSincronizacion.getTime() < PLAZO_LECTURA_MS,
          atrasada:
            c.estado === "activa" && !c.ultimoError && c.ultimaSincronizacion !== null && ahora.getTime() - c.ultimaSincronizacion.getTime() > PLAZO_REVISION_MS,
        }
      : null,
  };
}
