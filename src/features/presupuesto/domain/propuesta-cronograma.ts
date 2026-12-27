import { z } from "zod";
import type { ActividadCronograma, Cronograma, EquipoCosteado, Presupuesto } from "@/db/schema";
import { ETAPAS_CRONOGRAMA } from "./catalogo";
import { finDe, resumenCronograma, SEMANAS_POR_MES } from "./cronograma";
import { citaDelExpediente } from "./cita-expediente";
import { asignadorDeIds, fuenteCifra } from "./propuesta";

/**
 * Lo que propone el agente para el cronograma y cómo se vuelve cronograma.
 * El modelo da mes, semana y duración de cada actividad. El código calcula la
 * semana de inicio, revisa que el componente exista y completa los meses que
 * se pagan de gerencia, interventoría y fiducia con lo que duran.
 */

export const propuestaCronogramaSchema = z.object({
  actividades: z.array(
    z.object({
      id: z
        .string()
        .nullable()
        .describe("El id de la misma actividad en el cronograma anterior, si te lo dieron y es la misma. null si es nueva."),
      etapa: z.enum(ETAPAS_CRONOGRAMA).describe("La sección de la plantilla a la que pertenece."),
      nombre: z.string().describe("La actividad en una línea, como en la plantilla."),
      responsable: z.string().describe("Quién la hace, como en la plantilla: Contribuyente, Fiducia, Gerencia, Interventoría, ENC, Proveedor..."),
      mesInicio: z.number().describe("Mes de la plantilla en que empieza, desde 0."),
      semanaInicio: z.number().describe("Semana del mes en que empieza, de 1 a 4."),
      semanas: z.number().describe("Cuántas semanas dura. Al menos 1."),
      componenteId: z
        .string()
        .nullable()
        .describe("En las actividades propias del proyecto, el id del componente del presupuesto que ejecuta. null en las demás."),
      referencia: z
        .string()
        .nullable()
        .describe("Si las fechas salen de un cronograma del expediente, el nombre exacto del documento con la fila o la página. null si las propones tú."),
    }),
  ),
  observaciones: z.array(z.string()).describe("Supuestos de duración y lo que el equipo debe confirmar."),
});

export type PropuestaCronograma = z.infer<typeof propuestaCronogramaSchema>;

const entero = (n: number, minimo: number) => (Number.isFinite(n) ? Math.max(Math.round(n), minimo) : minimo);

/** El cronograma que sale de la propuesta del modelo. */
export function cronogramaDePropuesta(
  propuesta: PropuestaCronograma,
  {
    anterior,
    presupuesto,
    documentos,
    fecha,
    nuevoId,
  }: { anterior: Cronograma | null; presupuesto: Presupuesto; documentos: readonly string[]; fecha: string; nuevoId: () => string },
): Cronograma {
  const idDe = asignadorDeIds(anterior?.actividades.map((a) => a.id) ?? [], nuevoId);
  const componentes = new Set(presupuesto.componentes.map((c) => c.id));
  const delExpediente = citaDelExpediente(documentos);

  return extenderContratos({
    actividades: propuesta.actividades.map((a): ActividadCronograma => {
      const semana = Math.min(entero(a.semanaInicio, 1), SEMANAS_POR_MES);
      return {
        id: idDe(a.id),
        etapa: a.etapa,
        nombre: a.nombre.trim() || "Sin nombre",
        responsable: a.responsable.trim(),
        inicio: entero(a.mesInicio, 0) * SEMANAS_POR_MES + semana - 1,
        semanas: entero(a.semanas, 1),
        // Solo las de ejecución se enlazan, y con un componente que exista.
        componenteId: a.etapa === "ejecucion" && a.componenteId && componentes.has(a.componenteId) ? a.componenteId : null,
        fuente: fuenteCifra(delExpediente(a.referencia) ? "expediente" : "calculado", a.referencia, fecha),
      };
    }),
  });
}

/**
 * En la plantilla y en el ejemplo, el contrato de gerencia y el acompañamiento
 * de la interventoría (la actividad más larga de cada sección) van hasta el
 * cierre del proyecto: lo que se paga de cada una sale de ahí. Si Hugo los
 * corta antes, el código los alarga hasta la última semana. Lo que viene de un
 * cronograma del expediente no se toca.
 */
export function extenderContratos(cronograma: Cronograma): Cronograma {
  const fin = Math.max(0, ...cronograma.actividades.map(finDe));
  const contratos = new Set<string>();
  for (const etapa of ["gerencia", "interventoria"] as const) {
    const propias = cronograma.actividades.filter((a) => a.etapa === etapa);
    const contrato = propias.reduce<ActividadCronograma | null>((mayor, a) => (!mayor || finDe(a) > finDe(mayor) ? a : mayor), null);
    if (contrato && contrato.fuente?.origen === "calculado") contratos.add(contrato.id);
  }
  return {
    actividades: cronograma.actividades.map((a) => (contratos.has(a.id) && finDe(a) < fin ? { ...a, semanas: fin - a.inicio } : a)),
  };
}

/**
 * Los meses que nadie fijó se toman del cronograma: cada persona de gerencia
 * o de interventoría, lo que dura su sección, y el encargo fiduciario, lo que
 * dura el proyecto. Los meses que ya tienen valor no se tocan: si no cuadran,
 * es una alerta (`equipo_excede_cronograma`).
 */
export function completarMeses(presupuesto: Presupuesto, cronograma: Cronograma): Presupuesto {
  const resumen = resumenCronograma(cronograma);
  const conMeses = (equipo: EquipoCosteado | null, meses: number | undefined) =>
    equipo && meses
      ? { ...equipo, integrantes: equipo.integrantes.map((i) => (i.meses === null ? { ...i, meses } : i)) }
      : equipo;
  const fiducia = presupuesto.encargoFiduciario;
  return {
    ...presupuesto,
    gerencia: conMeses(presupuesto.gerencia, resumen.gerencia?.meses),
    interventoria: conMeses(presupuesto.interventoria, resumen.interventoria?.meses),
    encargoFiduciario:
      fiducia && fiducia.meses === null && resumen.proyecto ? { ...fiducia, meses: resumen.proyecto.meses } : fiducia,
  };
}
