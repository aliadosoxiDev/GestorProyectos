import { normalizarNombre } from "./organizar-expediente";
import type { ArchivoCopiado, ArchivoEnDrive, PlanSincronizacion } from "./drive";

/** Archivos que se nombran en cada lista: una carpeta recién vinculada puede traer cientos. */
const MAX_LISTADOS = 10;
const MAX_COINCIDENCIAS = 5;
/** Parte de las palabras pedidas que tiene que traer la ruta para contar como el mismo archivo. */
const MIN_COINCIDENCIA = 0.6;

/** Qué pasa con un archivo de la carpeta frente al expediente. */
export type SituacionArchivo = { ruta: string; situacion: string };

const palabras = (nombre: string) => normalizarNombre(nombre).split(" ").filter((p) => p.length > 1);

/**
 * Los archivos de la carpeta que se parecen al nombre que dio el equipo, que lo
 * escribe de memoria: sin tildes, sin extensión o con otra puntuación. Primero
 * los que más palabras comparten.
 */
export function buscarArchivoDrive(
  nombre: string,
  enDrive: readonly ArchivoEnDrive[],
  copiados: readonly ArchivoCopiado[],
  plan: PlanSincronizacion,
): SituacionArchivo[] {
  const pedidas = [...new Set(palabras(nombre))];
  if (pedidas.length === 0) return [];
  const porId = new Map(copiados.map((c) => [c.archivoId, c]));
  const nuevos = new Set(plan.nuevos.map((a) => a.id));
  const cambiados = new Set(plan.cambiados.map((a) => a.id));
  const omitidos = new Map(plan.omitidos.map((o) => [o.ruta, o.motivo]));

  const situacion = (a: ArchivoEnDrive): string => {
    const copiado = porId.get(a.id);
    if (copiado && !copiado.vigente) return "El equipo lo quitó del expediente: no se vuelve a copiar solo";
    if (nuevos.has(a.id)) return "Está en Drive y falta copiarlo al expediente";
    if (cambiados.has(a.id)) return "Está en el expediente, pero en Drive hay una versión más reciente por copiar";
    const motivo = omitidos.get(a.ruta);
    return motivo ? `No se copia: ${motivo}` : "Ya está en el expediente";
  };

  return enDrive
    .map((a) => {
      const enRuta = new Set(palabras(a.ruta));
      return { a, parte: pedidas.filter((p) => enRuta.has(p)).length / pedidas.length };
    })
    .filter(({ parte }) => parte >= MIN_COINCIDENCIA)
    .sort((x, y) => y.parte - x.parte)
    .slice(0, MAX_COINCIDENCIAS)
    .map(({ a }) => ({ ruta: a.ruta, situacion: situacion(a) }));
}

/** Los primeros nombres de una lista y cuántos son en total. */
export function listaCorta(rutas: readonly string[]) {
  return { cuantos: rutas.length, ...(rutas.length > 0 ? { archivos: rutas.slice(0, MAX_LISTADOS) } : {}) };
}
