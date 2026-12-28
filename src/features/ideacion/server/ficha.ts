import "server-only";
import type { Proyecto } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { textoOrigen } from "@/features/catalogos/origenes";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { FUENTE_OXI_R, senalOxiR, textoSenalOxiR } from "@/features/catalogos/municipios-oxi-r";
import { focalizacion, FUENTE_TERRITORIOS, textoFocalizacion, textoTablaTerritorios } from "@/features/catalogos/territorios-oxi";
import { territoriosDe } from "@/features/catalogos/territorios";
import { nombreTipologia } from "@/features/catalogos/tipologias";

/**
 * La tabla oficial de municipios ZOMAC y PDET y las reglas territoriales de
 * la modalidad ordinaria. El ideador y el validador la leen para no decidir
 * la clasificación del territorio de memoria. No cambia entre proyectos: va
 * en la parte que comparte el caché.
 */
export const TERRITORIOS_OXI = [
  "=== MUNICIPIOS ZOMAC Y PDET ===",
  `Fuente: Decreto 1650 de 2017 (ZOMAC) y Decreto Ley 893 de 2017 con el listado de la ART (PDET). Cítala en "fuentes" como documento "${FUENTE_TERRITORIOS}".`,
  "Esta tabla es la única base para decir si un municipio es ZOMAC o PDET. Un municipio que no aparece no es ZOMAC ni PDET, aunque sea vecino de uno que sí, sea capital o pertenezca a un área metropolitana con municipios que sí lo son.",
  "Territorio en la modalidad ordinaria según el Manual Operativo: en la opción Fiducia, municipios ZOMAC o PDET. En la opción Convenio, municipios ZOMAC, PDET o de departamentos amazónicos con menos de 85.000 habitantes. Fuera de eso, solo con los criterios del Anexo 3 del Manual Operativo (jurisdicciones no ZOMAC), que el proyecto tiene que sustentar.",
  "Si la ficha no trae los municipios, ubícalos en la necesidad que escribió el equipo y búscalos aquí. Si no puedes ubicarlos, la focalización queda como vacío.",
  "Por departamento:",
  textoTablaTerritorios(),
].join("\n");

/** La focalización de los municipios que eligió el equipo, leída de la tabla. Nada si no eligió municipios. */
function lineasFocalizacion(p: Proyecto): string[] {
  const territorios = territoriosDe(p);
  const municipios = territorios.flatMap((t) => t.municipios.map((m) => ({ departamento: t.departamento, m })));
  if (municipios.length === 0) return [];
  return [
    "Focalización según la tabla ZOMAC y PDET:",
    ...municipios.map(({ departamento, m }) => {
      const f = focalizacion(departamento, m);
      return `- ${m}${territorios.length > 1 ? ` (${departamento})` : ""}: ${f ? textoFocalizacion(f) : "no aparece en la DIVIPOLA de ese departamento"}`;
    }),
  ];
}

/**
 * Lo que dicen las listas del sismo sobre los municipios de la ficha. Orienta
 * si cabe en Reconstrucción y no lo decide. En la ordinaria no aplica.
 */
function lineasSismo(p: Proyecto): string[] {
  if (p.modalidad === "oxi_tradicional") return [];
  const territorios = territoriosDe(p);
  const lineas = territorios.flatMap((t) =>
    t.municipios.flatMap((m) => {
      const senal = senalOxiR(t.departamento, m);
      return senal ? [`- ${m}${territorios.length > 1 ? ` (${t.departamento})` : ""}: ${textoSenalOxiR(senal)}`] : [];
    }),
  );
  if (lineas.length === 0) return [];
  return [
    `Señales del sismo del 10 de agosto de 2026 según ${FUENTE_OXI_R}. Son orientación: que un municipio aparezca no prueba el daño del activo ni vuelve el proyecto de Reconstrucción, y que no aparezca no lo descarta. En Reconstrucción, avisa al equipo si un municipio no está en ninguna lista y pide el reporte de la UNGRD o la certificación de la entidad territorial:`,
    ...lineas,
  ];
}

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
    ...lineasFocalizacion(p),
    ...lineasSismo(p),
    `Necesidad o problema que atiende, según el equipo: ${p.descripcion?.trim() || "no la escribieron"}`,
    decididos.length > 0
      ? `Clasificación que ya eligió el equipo (respétala):\n${decididos.map((d) => `- ${d}`).join("\n")}`
      : "Clasificación normativa: aún sin elegir.",
  ].join("\n");
}
