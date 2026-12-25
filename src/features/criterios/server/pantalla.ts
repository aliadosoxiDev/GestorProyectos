import "server-only";
import type { EstadoPropuestaCriterios, LineaInversion, PropuestaCriterios } from "@/db/schema";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { obtenerIndiceCompleto } from "@/features/referencia/server/indice";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { listarCriterios } from "../data/listar-criterios";
import { listarPropuestasLinea } from "../data/listar-propuestas-linea";
import { obtenerCriteriosLinea } from "../data/obtener-criterios-linea";
import { leyendo } from "../domain/lectura";

export type ResumenLinea = {
  linea: LineaInversion;
  nombre: string;
  /** 0 si no tiene criterios aprobados. */
  revision: number;
  proyectos: number;
  actualizado: Date | null;
  leyendo: boolean;
  porRevisar: boolean;
};

/** Las 14 líneas con el estado de sus criterios, en el orden del Anexo 1. */
export async function prepararListaCriterios(): Promise<ResumenLinea[]> {
  const { criterios, abiertas } = await listarCriterios();
  return LINEAS_INVERSION.map((linea) => {
    const vigente = criterios.find((c) => c.linea === linea);
    return {
      linea,
      nombre: NOMBRES_LINEA_INVERSION[linea],
      revision: vigente?.revision ?? 0,
      proyectos: vigente?.fuentes.length ?? 0,
      actualizado: vigente?.updatedAt ?? null,
      leyendo: abiertas.some((a) => a.linea === linea && leyendo(a)),
      porRevisar: abiertas.some((a) => a.linea === linea && a.estado === "pendiente"),
    };
  });
}

export const NOMBRES_ESTADO_PROPUESTA: Record<EstadoPropuestaCriterios, string> = {
  en_curso: "Hugo lo está leyendo",
  pendiente: "Por revisar",
  aprobada: "Aprobada",
  descartada: "Descartada",
  reemplazada: "Incluida en una propuesta posterior",
  fallida: "Falló",
};

/** Cómo se cuenta en el historial una propuesta. Una lectura que se perdió se ve como fallida aunque la fila siga en curso. */
function enHistorial(p: PropuestaCriterios) {
  if (p.estado === "fallida" && p.error === DETENIDO_POR_EL_EQUIPO) {
    return { estado: "Detenida", nota: "El equipo detuvo la lectura. Puedes volver a pedirla desde la Biblioteca." };
  }
  if (p.estado === "fallida" || p.estado === "en_curso") {
    return { estado: NOMBRES_ESTADO_PROPUESTA.fallida, nota: "Hugo no pudo terminar de leerlo. Vuelve a pedirlo desde la Biblioteca." };
  }
  return { estado: NOMBRES_ESTADO_PROPUESTA[p.estado], nota: p.estado === "descartada" && !p.revisadoPor ? p.resumen : null };
}

/** Los criterios de una línea, la propuesta que espera revisión y el historial. */
export async function prepararCriteriosLinea(linea: LineaInversion) {
  const [vigente, propuestas, indice] = await Promise.all([
    obtenerCriteriosLinea(linea),
    listarPropuestasLinea(linea),
    obtenerIndiceCompleto(),
  ]);
  const titulos = new Map(indice.documentos.map((d) => [d.id, d.titulo]));
  const revision = vigente?.revision ?? 0;
  const pendiente = propuestas.find((p) => p.estado === "pendiente" && p.contenido);
  const enCurso = propuestas.find((p) => leyendo(p));
  return {
    nombre: NOMBRES_LINEA_INVERSION[linea],
    vigente: vigente ? { contenido: vigente.contenido, revision, actualizado: vigente.updatedAt } : null,
    fuentes: (vigente?.fuentes ?? []).map((id) => ({ id, titulo: titulos.get(id) ?? id, enBiblioteca: titulos.has(id) })),
    pendiente: pendiente
      ? {
          id: pendiente.id,
          documento: pendiente.documento,
          tituloDocumento: pendiente.tituloDocumento,
          resumen: pendiente.resumen,
          contenido: pendiente.contenido!,
          desactualizada: pendiente.revisionBase !== revision,
        }
      : null,
    enCurso: enCurso ? { id: enCurso.id, tituloDocumento: enCurso.tituloDocumento } : null,
    historial: propuestas
      .filter((p) => p.id !== pendiente?.id && p.id !== enCurso?.id)
      .map((p) => ({
        id: p.id,
        tituloDocumento: p.tituloDocumento,
        ...enHistorial(p),
        fecha: p.updatedAt,
      })),
  };
}
