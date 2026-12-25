import "server-only";
import type { ProyectoDetalle } from "@/features/proyectos/types";
import { trabajosEnCurso } from "../domain/trabajos";
import { obtenerCertificadosPagina, obtenerFormatosPagina, obtenerFormulacionPagina, obtenerIdeacionPagina, obtenerPresupuestoPagina } from "./consultas-pagina";

/** Lo que Hugo tiene en marcha en el proyecto, de cualquier etapa. */
export async function obtenerTrabajos(proyecto: ProyectoDetalle) {
  const [ideacion, { formatos }, paquete, { fila: presupuesto }, formulacion] = await Promise.all([
    obtenerIdeacionPagina(proyecto.id),
    obtenerFormatosPagina(proyecto),
    obtenerCertificadosPagina(proyecto.id),
    obtenerPresupuestoPagina(proyecto.id),
    obtenerFormulacionPagina(proyecto.id),
  ]);
  return trabajosEnCurso({ proyectoId: proyecto.id, ideacion, formatos, evaluacion: proyecto.evaluaciones[0], presupuesto, paquete, formulacion });
}
