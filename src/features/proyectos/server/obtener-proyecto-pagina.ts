import "server-only";
import { cache } from "react";
import { obtenerProyecto } from "../data/obtener-proyecto";

/**
 * `obtenerProyecto` compartido por el layout de las etapas y su página en una
 * misma petición: sin esto el expediente se pedía dos veces en cada carga y
 * en cada refresco automático. Solo para páginas: las Server Actions e Inngest
 * usan `obtenerProyecto`, que siempre consulta.
 */
export const obtenerProyectoPagina = cache(obtenerProyecto);
