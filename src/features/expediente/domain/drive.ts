import type { ArchivoOmitidoDrive } from "@/db/schema";
import { esDeSistema } from "./archivos-ignorados";
import { MAX_TAMANO_DOCUMENTO, TIPOS_PERMITIDOS, tipoDeArchivo } from "./archivos-admitidos";

/**
 * Reglas de la sincronización del expediente con una carpeta de Google Drive,
 * sin red ni base de datos: leer el enlace, a qué se convierte cada archivo y
 * qué hay que hacer con cada uno al comparar la carpeta con lo ya copiado.
 */

/** Tipo de las carpetas en Drive. */
export const TIPO_CARPETA = "application/vnd.google-apps.folder";
/** Tipo de los accesos directos: apuntan a un archivo o a una carpeta que está en otro lugar. */
export const TIPO_ACCESO_DIRECTO = "application/vnd.google-apps.shortcut";

/**
 * Documentos, Hojas y Presentaciones de Google no tienen archivo: se exportan.
 * Drive limita la exportación a unos 10 MB.
 */
export const EXPORTACIONES: Record<string, { mimeType: string; extension: string }> = {
  "application/vnd.google-apps.document": {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: "docx",
  },
  "application/vnd.google-apps.spreadsheet": {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
  },
  "application/vnd.google-apps.presentation": { mimeType: "application/pdf", extension: "pdf" },
};

const ID_DRIVE = /^[\w-]{10,}$/;

/**
 * Id de la carpeta a partir de lo que pega la persona: el enlace de la
 * carpeta (`/drive/folders/<id>`, con o sin `/u/0`), un enlace `?id=<id>` o
 * el id solo. Null si no se reconoce.
 */
export function idCarpetaDeEnlace(texto: string): string | null {
  const limpio = texto.trim();
  if (ID_DRIVE.test(limpio)) return limpio;
  let url: URL;
  try {
    url = new URL(limpio);
  } catch {
    return null;
  }
  if (!/(^|\.)google\.com$/.test(url.hostname)) return null;
  const enRuta = url.pathname.match(/\/folders\/([\w-]{10,})/)?.[1];
  const enParametro = url.searchParams.get("id");
  const id = enRuta ?? enParametro;
  return id && ID_DRIVE.test(id) ? id : null;
}

/** La carpeta sigue en su primera copia: al expediente todavía le van a llegar archivos. */
export const copiandoPorPrimeraVez = (c: { estado: string; ultimaSincronizacion: Date | null; ultimoError: string | null } | null | undefined) =>
  Boolean(c && c.estado === "activa" && !c.ultimaSincronizacion && !c.ultimoError);

/** Enlace para abrir la carpeta en Drive. */
export const enlaceCarpeta = (carpetaId: string) => `https://drive.google.com/drive/folders/${carpetaId}`;

/** Un archivo de la carpeta (o de sus subcarpetas) como lo lista Drive. */
export type ArchivoEnDrive = {
  id: string;
  /** Ruta dentro de la carpeta vinculada, con las subcarpetas separadas por `/`. */
  ruta: string;
  mimeType: string;
  /** Campo `version` de Drive: crece con cada cambio. */
  version: string;
  md5: string | null;
  /** Bytes del archivo. Null en los de Google, que se exportan. */
  tamano: number | null;
  /** Por qué no se puede copiar, si se supo al listar: un acceso directo cuyo destino no se ve. */
  omitir?: string;
};

/** Cómo entra un archivo de Drive al expediente: nombre del documento, tipo y si se exporta. */
export type ConversionDrive = { nombre: string; mimeType: string; exportarComo: string | null };

/**
 * Nombre, tipo y forma de descarga con que un archivo de Drive entra al
 * expediente, o el motivo para no copiarlo. El nombre es la ruta dentro de la
 * carpeta: los agentes citan los soportes por nombre y en una carpeta grande
 * se repiten (varios `Anexo 1.pdf` en subcarpetas distintas).
 */
export function conversionDrive(archivo: Pick<ArchivoEnDrive, "ruta" | "mimeType" | "tamano" | "omitir">): ConversionDrive | { omitir: string; sinImportancia?: true } {
  if (archivo.omitir) return { omitir: archivo.omitir };
  const nombreArchivo = archivo.ruta.split("/").at(-1) ?? archivo.ruta;
  if (esDeSistema(nombreArchivo)) return { omitir: "Archivo de sistema o instructivo", sinImportancia: true };

  const exportacion = EXPORTACIONES[archivo.mimeType];
  if (exportacion) {
    return { nombre: `${archivo.ruta}.${exportacion.extension}`, mimeType: exportacion.mimeType, exportarComo: exportacion.mimeType };
  }
  if (archivo.mimeType.startsWith("application/vnd.google-apps.")) return { omitir: "Tipo de Google que no se puede exportar" };

  const mimeType = tipoDeArchivo(nombreArchivo, archivo.mimeType);
  if (!(TIPOS_PERMITIDOS as readonly string[]).includes(mimeType)) return { omitir: "Tipo de archivo no admitido" };
  if (archivo.tamano !== null && archivo.tamano > MAX_TAMANO_DOCUMENTO) return { omitir: "Pesa más de 50 MB" };
  return { nombre: archivo.ruta, mimeType, exportarComo: null };
}

/** Lo que el gestor ya copió de la carpeta (`archivos_drive`). */
export type ArchivoCopiado = {
  archivoId: string;
  ruta: string;
  versionDrive: string;
  md5: string | null;
  estado: "activo" | "eliminado_en_origen";
  /** Null si el equipo quitó el documento del expediente: no se vuelve a copiar. */
  documentoId: string | null;
  /** El documento está en el expediente. False si se quitó (y se conserva por una evaluación). */
  vigente: boolean;
};

/** Qué hacer en una sincronización, archivo por archivo. */
export type PlanSincronizacion = {
  /** Archivos nuevos en la carpeta: se descargan y crean un documento. */
  nuevos: (ArchivoEnDrive & ConversionDrive)[];
  /** Archivos con otra `version`: se descargan y, si el contenido cambió, crean una versión. */
  cambiados: (ArchivoEnDrive & ConversionDrive & {
    documentoId: string;
    /** Id en Drive del archivo que ya no está y al que este reemplaza: borraron el archivo y lo volvieron a subir. */
    reemplazaA?: string;
  })[];
  /**
   * El contenido es el mismo pero cambió la ruta o la `version` (permisos,
   * descripción): se actualizan el nombre y la ruta sin crear versión.
   */
  metadatos: { archivoId: string; documentoId: string; ruta: string; nombre: string; versionDrive: string }[];
  /** Ya no están en la carpeta: se marcan para que el equipo decida. */
  desaparecidos: { archivoId: string }[];
  /** Estaban marcados como desaparecidos y volvieron a la carpeta. */
  reaparecidos: { archivoId: string }[];
  omitidos: ArchivoOmitidoDrive[];
};

/**
 * Compara la carpeta con lo copiado. Un archivo que el equipo quitó del
 * expediente se ignora aunque cambie en Drive. Un archivo nuevo con el mismo
 * MD5 que uno del expediente, o que otro nuevo de la carpeta, se omite: el
 * mismo archivo en dos subcarpetas hacía que los agentes leyeran dos veces lo
 * mismo. Sigue en la carpeta, así que se copia si su contenido cambia.
 *
 * Drive da otro id a un archivo que se borra y se vuelve a subir. Si uno nuevo
 * tiene la ruta o el contenido de uno que ya no está, es el mismo documento:
 * entra como versión suya. Como documento aparte, los agentes leerían también
 * el anterior.
 */
export function planSincronizacion(enDrive: readonly ArchivoEnDrive[], copiados: readonly ArchivoCopiado[]): PlanSincronizacion {
  const plan: PlanSincronizacion = { nuevos: [], cambiados: [], metadatos: [], desaparecidos: [], reaparecidos: [], omitidos: [] };
  const porId = new Map(copiados.map((c) => [c.archivoId, c]));
  const presentes = new Set(enDrive.map((a) => a.id));
  /** Ruta de cada contenido que ya está o va a estar en el expediente. */
  const porMd5 = new Map(copiados.flatMap((c) => (c.md5 && c.documentoId && c.vigente ? [[c.md5, c.ruta] as const] : [])));

  /** Los que ya no están en la carpeta y nadie ha reemplazado todavía. */
  const ausentes = copiados.filter((c) => !presentes.has(c.archivoId) && c.documentoId && c.vigente);
  const tomarAusente = (coincide: (c: ArchivoCopiado) => boolean) => {
    const i = ausentes.findIndex(coincide);
    return i === -1 ? undefined : ausentes.splice(i, 1)[0];
  };
  // Primero todas las rutas: un archivo con el mismo contenido en otra ruta no debe quitarle el documento a su reemplazo.
  const reemplazos = new Map<string, ArchivoCopiado>();
  const sinCopiar = enDrive.filter((a) => !porId.has(a.id) && !("omitir" in conversionDrive(a)));
  for (const coincide of [
    (a: ArchivoEnDrive) => (c: ArchivoCopiado) => c.ruta === a.ruta,
    (a: ArchivoEnDrive) => (c: ArchivoCopiado) => a.md5 !== null && c.md5 === a.md5,
  ]) {
    for (const archivo of sinCopiar) {
      if (reemplazos.has(archivo.id)) continue;
      const ausente = tomarAusente(coincide(archivo));
      if (ausente) reemplazos.set(archivo.id, ausente);
    }
  }

  for (const archivo of enDrive) {
    const copiado = porId.get(archivo.id);
    if (copiado && (!copiado.documentoId || !copiado.vigente)) continue;

    const conversion = conversionDrive(archivo);
    if ("omitir" in conversion) {
      plan.omitidos.push({ ruta: archivo.ruta, motivo: conversion.omitir, ...(conversion.sinImportancia ? { sinImportancia: true } : {}) });
      continue;
    }
    const reemplazado = reemplazos.get(archivo.id);
    if (reemplazado) {
      plan.cambiados.push({ ...archivo, ...conversion, documentoId: reemplazado.documentoId!, reemplazaA: reemplazado.archivoId });
      continue;
    }
    if (!copiado) {
      const igual = archivo.md5 ? porMd5.get(archivo.md5) : undefined;
      if (igual) {
        plan.omitidos.push({ ruta: archivo.ruta, motivo: `Idéntico a ${igual}`, sinImportancia: true });
        continue;
      }
      if (archivo.md5) porMd5.set(archivo.md5, archivo.ruta);
      plan.nuevos.push({ ...archivo, ...conversion });
      continue;
    }
    const documentoId = copiado.documentoId!;
    if (copiado.estado === "eliminado_en_origen") plan.reaparecidos.push({ archivoId: archivo.id });
    // El MD5 evita descargar un binario cuya `version` cambió solo por metadatos (permisos, descripción).
    const contenidoIgual = copiado.versionDrive === archivo.version || (archivo.md5 !== null && archivo.md5 === copiado.md5);
    if (!contenidoIgual) plan.cambiados.push({ ...archivo, ...conversion, documentoId });
    else if (copiado.ruta !== archivo.ruta || copiado.versionDrive !== archivo.version) {
      plan.metadatos.push({ archivoId: archivo.id, documentoId, ruta: archivo.ruta, nombre: conversion.nombre, versionDrive: archivo.version });
    }
  }

  for (const { archivoId, estado } of ausentes) {
    if (estado === "activo") plan.desaparecidos.push({ archivoId });
  }
  return plan;
}

const MIN_DESAPARICION_MASIVA = 10;

/**
 * Desapareció de golpe buena parte de la carpeta. Suele ser una subcarpeta que
 * dejó de estar compartida o que alguien está moviendo, no archivos borrados
 * uno a uno: conviene esperar más antes de darlos por eliminados.
 */
export const esDesaparicionMasiva = (desaparecidos: number, activos: number) =>
  desaparecidos >= MIN_DESAPARICION_MASIVA && desaparecidos * 3 >= activos;

/** Lo que espera una revisión automática para repetir una descarga que falló. */
const REINTENTO_MS = 6 * 60 * 60_000;

/** Una descarga que falló, como queda anotada en la carpeta. */
export const descargaFallida = (archivo: Pick<ArchivoEnDrive, "id" | "ruta" | "version">, motivo: string, ahora: Date): ArchivoOmitidoDrive => ({
  ruta: archivo.ruta,
  motivo,
  fallo: { archivoId: archivo.id, version: archivo.version, reintentarDesde: new Date(ahora.getTime() + REINTENTO_MS).toISOString() },
});

/**
 * Los archivos que se descargan en esta corrida. `anteriores` es lo que anotó
 * la última: una descarga que falló hace poco se aparta si el archivo no ha
 * cambiado. Sin apartarla, una tanda que falla entera se repetiría sin fin en
 * las corridas encadenadas, y un archivo que nunca se puede bajar se
 * intentaría en cada revisión.
 */
export function tandaDeCopia(
  plan: Pick<PlanSincronizacion, "nuevos" | "cambiados">,
  anteriores: readonly ArchivoOmitidoDrive[],
  maximo: number,
  ahora: Date,
) {
  const enEspera = new Map(
    anteriores.flatMap((o) => (o.fallo && new Date(o.fallo.reintentarDesde) > ahora ? [[`${o.fallo.archivoId}:${o.fallo.version}`, o] as const] : [])),
  );
  const porCopiar: (PlanSincronizacion["nuevos"][number] & { reemplazaA?: string })[] = [];
  const apartados: ArchivoOmitidoDrive[] = [];
  for (const archivo of [...plan.nuevos, ...plan.cambiados]) {
    const fallo = enEspera.get(`${archivo.id}:${archivo.version}`);
    if (fallo) apartados.push({ ...fallo, ruta: archivo.ruta });
    else porCopiar.push(archivo);
  }
  return { tanda: porCopiar.slice(0, maximo), pendientes: Math.max(0, porCopiar.length - maximo), apartados };
}

/**
 * Cómo va la sincronización que se pidió en `desde`. `lista` si terminó, si no
 * hay nada que esperar (sin carpeta o en pausa) o si falló pero ya hay una
 * copia completa de antes. `fallida` si la carpeta nunca se ha copiado entera.
 */
export function esperaDeCopia(
  c: { estado: string; ultimaSincronizacion: Date | null; ultimoError: string | null; updatedAt: Date } | null | undefined,
  desde: Date,
): "lista" | "copiando" | "fallida" {
  if (!c || c.estado === "pausada") return "lista";
  if (c.ultimaSincronizacion && c.ultimaSincronizacion >= desde) return "lista";
  if (c.ultimoError && c.updatedAt >= desde) return c.ultimaSincronizacion ? "lista" : "fallida";
  return "copiando";
}

/** No se pide otra revisión al abrir el proyecto si la carpeta se revisó hace menos de esto. */
export const VIGENCIA_REVISION_MS = 2 * 60_000;

/** Si conviene revisar la carpeta al abrir el proyecto. La primera copia ya se pidió al vincularla. */
export const convieneRevisar = (
  c: { estado: string; ultimaSincronizacion: Date | null; ultimoError: string | null; updatedAt: Date },
  ahora: Date,
) => c.estado !== "pausada" && !copiandoPorPrimeraVez(c) && ahora.getTime() - c.updatedAt.getTime() >= VIGENCIA_REVISION_MS;
