import "server-only";
import { z } from "zod";
import { propuestaPresupuestoSchema } from "@/features/presupuesto/domain/propuesta";

// Las referencias por campo son opcionales. Hugo conserva su contrato de salida.
const referencia = z.string().trim().min(1);
const porCampo = (...campos: string[]) =>
  z
    .strictObject(Object.fromEntries(campos.map((k) => [k, referencia.optional()])))
    .optional()
    .describe("Archivo|frase literal por cifra, con prioridad sobre la referencia común.");
const base = propuestaPresupuestoSchema.shape;
const componente = base.componentes.element;
const partida = componente.shape.partidas.element.extend({
  referenciaFlete: referencia.nullish().describe("Archivo|frase con el flete total si viene de otro soporte."),
});
const equipo = base.gerencia.unwrap();
const conReferencias = equipo
  .extend({
    referencias: porCampo("factorMultiplicador", "porcentajeAdministracion", "porcentajeUtilidad"),
    integrantes: z.array(equipo.shape.integrantes.element.extend({ referencias: porCampo("dedicacion", "meses", "valorMensual") })),
    logisticos: equipo.shape.logisticos.extend({ referencias: porCampo("cantidad", "valorUnitario") }),
  })
  .nullable();

export const propuestaClaude = propuestaPresupuestoSchema.strict().extend({
  componentes: z.array(componente.extend({ partidas: z.array(partida) })),
  gerencia: conReferencias,
  interventoria: conReferencias,
  aiu: base.aiu
    .unwrap()
    .extend({
      referencias: porCampo(
        "porcentajeAdministracion",
        "valorAdministracion",
        "porcentajeImprevistos",
        "valorImprevistos",
        "porcentajeUtilidad",
        "valorUtilidad",
      ),
    })
    .nullable(),
  encargoFiduciario: base.encargoFiduciario
    .unwrap()
    .extend({ referencias: porCampo("valorMensual", "meses") })
    .nullable(),
});
