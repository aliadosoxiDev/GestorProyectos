import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { carpetaDriveSincronizacion } from "@/inngest/events";
import { listarArchivosDrive } from "../data/listar-archivos-drive";
import { obtenerCarpetaDrive } from "../data/obtener-carpeta-drive";
import { planSincronizacion } from "../domain/drive";
import { buscarArchivoDrive, listaCorta } from "../domain/estado-drive";
import { correoCuentaServicio, ErrorDrive, listarArchivosCarpeta } from "./google-drive";

/** Cómo usa Hugo `revisarDrive`: va en las instrucciones de cada chat de proyecto. */
export const REGLA_DRIVE =
  "Si el equipo habla de un archivo que subió al Drive, o de uno que no encuentras en el expediente, usa revisarDrive antes de decir que no está o de pedir que lo suban: la carpeta vinculada se copia sola cada 15 minutos en horario de trabajo, y cada hora el resto del tiempo, y el archivo puede estar en camino. " +
  "Si revisarDrive dice que se está copiando, dilo así, explica que en unos minutos lo podrás leer y no pidas subirlo a mano, porque quedaría repetido. Pide subirlo con + y Agregar al expediente solo si no hay carpeta vinculada o si el archivo tampoco está en Drive.";

/** Leer una carpeta con cientos de subcarpetas tarda. Pasado esto, Hugo contesta con lo guardado. */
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

/**
 * La carpeta de Drive del proyecto comparada en el momento con el expediente.
 * Si hay archivos por copiar y la carpeta está activa, pide la misma
 * sincronización del botón de la tarjeta, sin esperar la programada.
 */
export async function revisarCarpetaDrive(proyectoId: string, archivo: string | null) {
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
    console.warn("revisarDrive: no se pudo leer la carpeta:", err);
    return { ...base, error: "No se pudo leer la carpeta en este momento. Lo de arriba es lo último que se guardó: no afirmes que un archivo no está en Drive." };
  }

  const copiados = await listarArchivosDrive(proyectoId);
  const plan = planSincronizacion(enDrive, copiados);
  const porCopiar = plan.nuevos.length + plan.cambiados.length;
  const coincidencias = archivo ? buscarArchivoDrive(archivo, enDrive, copiados, plan) : null;

  let copia = "El expediente está al día con la carpeta.";
  if (porCopiar > 0 && carpeta.estado === "pausada") {
    copia = "La sincronización está pausada: nada se copia hasta que el equipo la reanude en la tarjeta de Drive del expediente.";
  } else if (porCopiar > 0) {
    try {
      await inngest.send(carpetaDriveSincronizacion.create({ proyectoId }));
      copia = "Se están copiando ahora. Cada archivo se puede leer unos minutos después, cuando se extrae su texto. En este turno todavía no los puedes leer.";
    } catch (err) {
      console.warn("revisarDrive: no se pudo pedir la sincronización:", err);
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

/** La herramienta con que Hugo revisa la carpeta de Drive del proyecto. */
export function herramientaDrive(proyectoId: string) {
  return {
    revisarDrive: tool({
      description:
        "Revisa en este momento la carpeta de Google Drive vinculada al proyecto: cuándo se copió al expediente por última vez, qué archivos faltan por copiar y si un archivo está allí. " +
        "Si falta algo por copiar, adelanta la copia.",
      inputSchema: z.object({
        archivo: z.string().nullable().describe("Nombre del archivo que se busca, como lo escribió el equipo. Null para el estado general."),
      }),
      execute: ({ archivo }) => revisarCarpetaDrive(proyectoId, archivo?.trim() || null),
    }),
  };
}
