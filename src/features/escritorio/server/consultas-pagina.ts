import "server-only";
import { cache } from "react";
import { obtenerAtrasados } from "@/features/alcance/data/obtener-atrasados";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerVistaFormatos } from "@/features/formatos/server/obtener-vista-formatos";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { obtenerVistaPresupuesto } from "@/features/presupuesto/data/obtener-vista-presupuesto";

/**
 * Consultas que en una misma carga hacen el marco del proyecto (para Hugo), la
 * carpeta abierta y la lista de lo que Hugo tiene en marcha. Solo para páginas, como `obtenerProyectoPagina`, que
 * devuelve el mismo objeto en toda la carga: por eso sirve de clave.
 */
export const obtenerFormatosPagina = cache(obtenerVistaFormatos);
export const obtenerFormulacionPagina = cache(obtenerUltimaFormulacion);
export const obtenerIdeacionPagina = cache(obtenerUltimaIdeacion);
export const obtenerCertificadosPagina = cache(listarCertificados);
export const obtenerPresupuestoPagina = cache(obtenerVistaPresupuesto);
export const obtenerAtrasadosPagina = cache(obtenerAtrasados);
