import "server-only";
import type { Proyecto } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { lineasIdentidad } from "@/features/proyectos/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { textoOrigen } from "@/features/proyectos/origenes";
import { TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";
import { nombreTipologia } from "@/features/proyectos/tipologias";

/**
 * La ficha de un proyecto en ideación como la leen el ideador y el validador.
 * Lo que la persona ya eligió de la clasificación va marcado como decidido.
 */
export function textoFicha(p: Proyecto): string {
  const origen = textoOrigen(p.origen, p.formuladoPor);
  const decididos = [
    p.modalidad && `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}`,
    p.opcion && `Opción de vinculación: ${OPCIONES_VINCULACION[p.opcion].nombre}`,
    p.fase && `Fase de presentación: ${FASES_PROYECTO[p.fase].nombre}`,
    p.lineaInversion && `Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}`,
    p.tipoIntervencion && `Tipo de intervención: ${TIPOS_INTERVENCION[p.tipoIntervencion].nombre}`,
    nombreTipologia(p.tipologia) && `Tipología del Anexo 1: ${nombreTipologia(p.tipologia)}`,
  ].filter(Boolean);

  return [
    "=== FICHA DEL PROYECTO ===",
    ...lineasIdentidad(p),
    ...(origen ? [`Origen: ${origen}`] : []),
    `Necesidad o problema que atiende, según el equipo: ${p.descripcion?.trim() || "no la escribieron"}`,
    decididos.length > 0
      ? `Clasificación que ya eligió el equipo (respétala):\n${decididos.map((d) => `- ${d}`).join("\n")}`
      : "Clasificación normativa: aún sin elegir.",
  ].join("\n");
}
