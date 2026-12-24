import "server-only";
import { cache } from "react";
import { obtenerVistaFormatos } from "@/features/formatos/server/obtener-vista-formatos";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";

/**
 * Consultas que en una misma carga hacen el marco del proyecto (para Hugo) y
 * la carpeta abierta. Solo para páginas, como `obtenerProyectoPagina`, que
 * devuelve el mismo objeto en toda la carga: por eso sirve de clave.
 */
export const obtenerFormatosPagina = cache(obtenerVistaFormatos);
export const obtenerFormulacionPagina = cache(obtenerUltimaFormulacion);
