import type { EstadoTexto } from "@/db/schema";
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
};

/** Respuesta del endpoint `/api/proyectos/[id]/documentos/[documentoId]/texto`. */
export type TextoVisorDocumento = {
  estado: EstadoTexto;
  paginas: number;
  texto: string | null;
};
