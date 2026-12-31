import type { EstadoProyecto, FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { diaEnColombia, diasHabilesEntre, sumarDiasHabiles } from "@/lib/dias-habiles";

/**
 * Plazos máximos de revisión de un proyecto radicado, según los manuales
 * operativos de la biblioteca de referencia. Cada etapa empieza cuando la
 * anterior transfiere el proyecto, pero la app solo conoce la fecha de
 * radicación: las fechas son las más tempranas en que cada etapa debería
 * haber respondido si las anteriores agotaron su plazo, contadas en días
 * hábiles colombianos.
 *
 * En reconstrucción (OxI-R) la revisión es más corta que en la ruta ordinaria.
 */

export type Etapa = {
  /** Quién revisa. */
  entidad: "ART" | "ENC" | "DNP";
  /** Qué hace en esa etapa. */
  revision: string;
  /** Días hábiles. Null cuando el manual no fija plazo. */
  dias: number | null;
  /** Documento y página del manual donde está el plazo. */
  fuente: string;
  /** Aclaración cuando el manual no es preciso. */
  nota?: string;
};

const MANUAL_OXI_R = "Manual Operativo OxI-R";
const MANUAL_OXI = "Manual Operativo OxI";

const ART_HABILITANTES = "Verifica los requisitos habilitantes";
const ENC_PERTINENCIA = "Evalúa la pertinencia en prefactibilidad";
const ENC_VIABILIDAD = "Emite el concepto sectorial de viabilidad";
const DNP_DEFINITIVA = "Emite la viabilidad definitiva y registra";

type Ruta = `${Modalidad}:${FaseProyecto}:${OpcionVinculacion}`;

const ETAPAS: Record<Ruta, readonly Etapa[]> = {
  // En OxI-R las dos opciones comparten procedimiento.
  "oxi_reconstruccion:prefactibilidad:fiducia": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 2, fuente: `${MANUAL_OXI_R}, pág. 19` },
    { entidad: "ENC", revision: ENC_PERTINENCIA, dias: 5, fuente: `${MANUAL_OXI_R}, pág. 19` },
  ],
  "oxi_reconstruccion:prefactibilidad:convenio": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 2, fuente: `${MANUAL_OXI_R}, pág. 19` },
    { entidad: "ENC", revision: ENC_PERTINENCIA, dias: 5, fuente: `${MANUAL_OXI_R}, pág. 19` },
  ],
  "oxi_reconstruccion:factibilidad:fiducia": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 2, fuente: `${MANUAL_OXI_R}, pág. 25` },
    { entidad: "ENC", revision: ENC_VIABILIDAD, dias: 8, fuente: `${MANUAL_OXI_R}, pág. 26` },
    { entidad: "DNP", revision: DNP_DEFINITIVA, dias: 5, fuente: `${MANUAL_OXI_R}, pág. 27` },
  ],
  "oxi_reconstruccion:factibilidad:convenio": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 2, fuente: `${MANUAL_OXI_R}, pág. 25` },
    { entidad: "ENC", revision: ENC_VIABILIDAD, dias: 8, fuente: `${MANUAL_OXI_R}, pág. 26` },
    { entidad: "DNP", revision: DNP_DEFINITIVA, dias: 5, fuente: `${MANUAL_OXI_R}, pág. 27` },
  ],
  "oxi_tradicional:prefactibilidad:fiducia": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 3, fuente: `${MANUAL_OXI}, pág. 21` },
    { entidad: "ENC", revision: ENC_PERTINENCIA, dias: 15, fuente: `${MANUAL_OXI}, pág. 21` },
  ],
  "oxi_tradicional:prefactibilidad:convenio": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: null, fuente: `${MANUAL_OXI}, pág. 49`, nota: "El manual no fija plazo para la ART en esta opción." },
    { entidad: "ENC", revision: ENC_PERTINENCIA, dias: 15, fuente: `${MANUAL_OXI}, pág. 49` },
  ],
  "oxi_tradicional:factibilidad:fiducia": [
    { entidad: "ART", revision: ART_HABILITANTES, dias: 3, fuente: `${MANUAL_OXI}, pág. 26` },
    { entidad: "ENC", revision: ENC_VIABILIDAD, dias: 15, fuente: `${MANUAL_OXI}, pág. 27` },
    { entidad: "DNP", revision: DNP_DEFINITIVA, dias: 10, fuente: `${MANUAL_OXI}, pág. 28` },
  ],
  "oxi_tradicional:factibilidad:convenio": [
    {
      entidad: "ART",
      revision: ART_HABILITANTES,
      dias: 3,
      fuente: `${MANUAL_OXI}, pág. 53`,
      nota: "El manual dice tres días sin aclarar si son hábiles. Se cuentan hábiles, como en Fiducia.",
    },
    { entidad: "ENC", revision: ENC_VIABILIDAD, dias: 15, fuente: `${MANUAL_OXI}, pág. 55` },
    { entidad: "DNP", revision: DNP_DEFINITIVA, dias: 10, fuente: `${MANUAL_OXI}, pág. 56` },
  ],
};

type Ubicacion = { modalidad: Modalidad; fase: FaseProyecto; opcion: OpcionVinculacion };

export const etapasRevision = (p: Ubicacion) => ETAPAS[`${p.modalidad}:${p.fase}:${p.opcion}`];

/** Suma de los plazos con número: el máximo que puede tardar la revisión. */
export const diasRevision = (p: Ubicacion) => etapasRevision(p).reduce((total, e) => total + (e.dias ?? 0), 0);

export type EtapaConFecha = Etapa & {
  /** Fecha límite acumulada: null si la etapa no tiene plazo. */
  vence: Date | null;
};

export type SeguimientoRevision = {
  etapas: EtapaConFecha[];
  /** Fecha en que vence la última etapa con plazo. */
  vence: Date;
  /** Días hábiles que faltan hasta `vence`. Negativo si ya pasó. */
  diasRestantes: number;
  /** Total de días hábiles de la revisión. */
  diasTotales: number;
};

/** Fechas límite de cada etapa a partir de la radicación. */
export function seguimientoRevision(p: Ubicacion & { radicadoEn: Date }, ahora = new Date()): SeguimientoRevision {
  const radicado = diaEnColombia(p.radicadoEn);
  let acumulado = radicado;
  const etapas = etapasRevision(p).map((e) => {
    if (e.dias === null) return { ...e, vence: null };
    acumulado = sumarDiasHabiles(acumulado, e.dias);
    return { ...e, vence: acumulado };
  });
  return {
    etapas,
    vence: acumulado,
    diasRestantes: diasHabilesEntre(diaEnColombia(ahora), acumulado),
    diasTotales: diasRevision(p),
  };
}

type Radicable = { [K in keyof Ubicacion]: Ubicacion[K] | null } & { estado: EstadoProyecto; radicadoEn: Date | string | null };

/** El plazo de revisión que corre para un proyecto. Null si no está radicado. */
export function plazoEnCurso(p: Radicable): (Ubicacion & { radicadoEn: Date }) | null {
  const ubicacion = catalogoDe(p);
  return p.estado === "radicado" && p.radicadoEn && ubicacion ? { ...ubicacion, radicadoEn: new Date(p.radicadoEn) } : null;
}

/** Si ya pasó la fecha máxima de respuesta de un proyecto radicado. */
export function plazoVencido(p: Radicable, ahora = new Date()): boolean {
  const plazo = plazoEnCurso(p);
  return plazo !== null && seguimientoRevision(plazo, ahora).diasRestantes < 0;
}
