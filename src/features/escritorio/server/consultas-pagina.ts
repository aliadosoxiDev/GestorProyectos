import "server-only";
import { cache } from "react";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";

/**
 * Consultas que en una misma carga hacen el marco del proyecto (para Hugo) y
 * la carpeta abierta. Solo para páginas, como `obtenerProyectoPagina`.
 */
export const listarFormatosPagina = cache(listarFormatos);
export const obtenerFormulacionPagina = cache(obtenerUltimaFormulacion);
