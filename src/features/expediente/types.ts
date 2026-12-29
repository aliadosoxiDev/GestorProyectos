import type { ArchivoOmitidoDrive, EstadoCarpetaDrive, EstadoTexto, evaluacionVersiones, FichaDocumento, OrigenDocumento } from "@/db/schema";
import type { TrozoExtracto } from "@/lib/extracto";

/** Datos mínimos de un documento para listarlo y abrirlo en el visor modal. */
export type DocumentoVisor = {
  id: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
  esReferencia?: boolean;
  ficha?: FichaDocumento | null;
  estadoTexto?: EstadoTexto;
  /** Identifica la versión vigente sin fijar el visor a una versión histórica. */
  versionActualId?: string;
  cobertura?: (typeof evaluacionVersiones.$inferSelect)["cobertura"];
  /** De dónde viene. Sin él, se trata como subido a mano. */
  origen?: OrigenDocumento;
  /** Viene de Drive y su archivo ya no está en la carpeta: el equipo decide si lo conserva. */
  eliminadoEnDrive?: boolean;
  /** Número de la versión que se muestra. El visor ofrece el historial si es mayor que 1. */
  numero?: number;
  /**
   * Versión fija que se muestra, p. ej. la que leyó una evaluación. Sin ella,
   * el visor abre la actual.
   */
  versionId?: string;
};

/** Una versión del historial de un documento (`/api/proyectos/[id]/documentos/[documentoId]/versiones`). */
export type VersionVisor = {
  id: string;
  numero: number;
  tamanoBytes: number;
  mimeType: string;
  createdAt: string;
  actual: boolean;
};

/** Respuesta del endpoint `/api/proyectos/[id]/documentos/[documentoId]/texto`. */
export type TextoVisorDocumento = {
  estado: EstadoTexto;
  paginas: number;
  texto: string | null;
};

/** La carpeta de Google Drive del expediente, para la tarjeta de Drive. */
export type DriveExpediente = {
  /** Correo con que se comparten las carpetas. Null si Drive no está configurado en el gestor. */
  correo: string | null;
  /** True si el Google Picker está configurado para elegir la carpeta sin pegar el enlace. */
  pickerDisponible: boolean;
  carpeta: {
    nombre: string;
    enlace: string;
    estado: EstadoCarpetaDrive;
    documentos: number;
    ultimaSincronizacion: string | null;
    /** La última sincronización en palabras: «hoy, 9:11 p. m.». Se calcula en el servidor, que sabe qué día es. */
    revisada: string | null;
    ultimoError: string | null;
    /** Cambia cada vez que termina una sincronización, aunque el error sea el mismo de antes. */
    actualizadaEn: string;
    omitidos: ArchivoOmitidoDrive[];
    /** Archivos que no aparecieron en Drive y se están volviendo a buscar. */
    comprobando: number;
    /** Archivos que faltan por copiar en las tandas que siguen de una carpeta grande. */
    porCopiar: number;
    /** Terminó hace poco: los textos de lo copiado pueden estar extrayéndose. */
    recienRevisada: boolean;
    /** Activa y sin error, pero las revisiones programadas dejaron de llegar. */
    atrasada: boolean;
  } | null;
};

/** Un documento encontrado por su texto en el buscador del Expediente. */
export type CoincidenciaTexto = {
  id: string;
  /** No trae todas las palabras buscadas: alguna coincide por un concepto relacionado. */
  relacionado: boolean;
  /** El pedazo del texto donde está la coincidencia. */
  extracto: TrozoExtracto[];
};
