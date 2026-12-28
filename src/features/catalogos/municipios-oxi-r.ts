import datos from "../../../contenido/municipios-oxi-r.json";
import { municipiosDe } from "./divipola";

/**
 * Lo que se sabe de cada municipio frente al sismo, para orientar un proyecto
 * de OXI-R desde Ideación. Junta dos listas (sus fuentes y cortes, en
 * `contenido/municipios-oxi-r.json`): los municipios que el Anexo 2 de la ART
 * llama elegibles y los que tienen damnificados en el RUD de la UNGRD.
 *
 * Ninguna decide la elegibilidad. El ámbito del Decreto 1261 de 2026 son los
 * municipios del Reporte Situacional No. 36 y los que demuestren una
 * afectación concreta, así que siempre hace falta el soporte del equipo.
 */
export type SenalOxiR = {
  anexo2: boolean;
  rud: { familias: number; personas: number; destruidas: number; averiadas: number } | null;
};

const DEPARTAMENTOS_OXI_R: Readonly<Record<string, Readonly<Record<string, SenalOxiR>>>> = datos.departamentos;

/** Nombre con que los agentes citan estas listas. */
export const FUENTE_OXI_R = "Anexo 2 de OXI-R (ART) y Registro Único de Damnificados de la UNGRD con corte del 17 de septiembre de 2026";

/** Las listas en que está el municipio. Null si no es de ese departamento en la DIVIPOLA. */
export function senalOxiR(departamento: string, municipio: string): SenalOxiR | null {
  if (!municipiosDe(departamento).includes(municipio)) return null;
  return DEPARTAMENTOS_OXI_R[departamento]?.[municipio] ?? { anexo2: false, rud: null };
}

const numero = (n: number) => n.toLocaleString("es-CO");

/** Cómo se lee la señal en pantalla y en un prompt. */
export function textoSenalOxiR({ anexo2, rud }: SenalOxiR): string {
  if (rud) {
    const viviendas = rud.destruidas + rud.averiadas;
    return `Hay damnificados en el registro de la UNGRD: ${numero(rud.familias)} ${rud.familias === 1 ? "familia" : "familias"} y ${numero(viviendas)} ${viviendas === 1 ? "vivienda dañada" : "viviendas dañadas"}, con corte del 17 de septiembre de 2026.${anexo2 ? "" : " No está entre los municipios elegibles del Anexo 2 de la ART."}`;
  }
  if (anexo2) return "Está entre los municipios elegibles del Anexo 2 de la ART, sin damnificados en el registro de la UNGRD. Falta probar la afectación.";
  return "No está en el Anexo 2 de la ART ni en el registro de damnificados de la UNGRD. Solo cabe si se demuestra una afectación concreta por el sismo.";
}
