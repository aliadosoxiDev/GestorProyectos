import type { ArchivoOmitidoDrive, EstadoCarpetaDrive, EstadoTexto, OrigenDocumento } from "@/db/schema";
import type { listarProyectos } from "./data/listar-proyectos";
import type { obtenerProyecto } from "./data/obtener-proyecto";

/** Solo tipos: los imports de arriba se borran al compilar y no arrastran código de servidor. */
export type ProyectoDetalle = NonNullable<Awaited<ReturnType<typeof obtenerProyecto>>>;

/** Una tarjeta del tablero de proyectos. */
export type ProyectoResumen = Awaited<ReturnType<typeof listarProyectos>>[number];

/** Datos mínimos de un documento para listarlo y abrirlo en el visor modal. */
export type DocumentoVisor = {
  id: string;
  nombre: string;
  mimeType: string;
  tamanoBytes: number;
  esReferencia?: boolean;
  ficha?: ProyectoDetalle["documentos"][number]["ficha"];
  estadoTexto?: EstadoTexto;
  /** Identifica la versión vigente sin fijar el visor a una versión histórica. */
  versionActualId?: string;
  cobertura?: ProyectoDetalle["evaluaciones"][number]["versiones"][number]["cobertura"];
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
    ultimoError: string | null;
    omitidos: ArchivoOmitidoDrive[];
  } | null;
};

/** Un pedazo de un extracto. `coincide` si es lo que se buscó. */
export type TrozoExtracto = { texto: string; coincide: boolean };

/** Un documento encontrado por su texto en el buscador del Expediente. */
export type CoincidenciaTexto = {
  id: string;
  /** No trae todas las palabras buscadas: alguna coincide por un concepto relacionado. */
  relacionado: boolean;
  /** El pedazo del texto donde está la coincidencia. */
  extracto: TrozoExtracto[];
};
