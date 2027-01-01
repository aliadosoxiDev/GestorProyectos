import { z } from "zod";
import type { Cronograma, MatrizContingente, Presupuesto, TratamientoRiesgo } from "@/db/schema";
import { FAMILIAS_CONTINGENTE, IDS_EVENTO, TRATAMIENTOS } from "./domain/riesgos";
import { ETAPAS_CRONOGRAMA, ORIGENES_CIFRA } from "./domain/catalogo";

/**
 * Forma válida del presupuesto y el cronograma, para lo que proponga Hugo y
 * lo que edite el equipo. Las reglas de la estructura de costos (tope del
 * contingente, gerencia en Fiducia) no van aquí: son alertas (`alertas.ts`),
 * porque el equipo puede guardar un borrador que todavía no las cumple.
 */

const id = z.string().trim().min(1);
const texto = z.string().trim().min(1);
const valor = z.number().finite().nonnegative();
const fraccion = z.number().finite().min(0).max(1);

export const fuenteCifraSchema = z.object({
  claudePor: z.string().optional(),
  origen: z.enum(ORIGENES_CIFRA),
  referencia: z.string().trim().min(1).nullable(),
  fecha: z.string().nullable(),
  en: z.string().optional(),
});

export const distribucionSchema = z.array(z.object({ sitioId: id, cantidad: valor.positive() }))
  .refine(filas => new Set(filas.map(f => f.sitioId)).size === filas.length, "Hay sitios repetidos.");

export const partidaSchema = z.object({
  id,
  concepto: texto,
  unidad: texto,
  valorUnitario: valor.nullable(),
  aplicaIva: z.boolean(),
  llevaAiu: z.boolean().optional(),
  flete: valor,
  cantidad: valor.nullable(),
  cantidadEstimada: z.boolean(),
  distribucion: distribucionSchema.optional(),
  porMunicipio: z.array(z.object({ municipio: texto, cantidad: valor.positive() })).optional(),
  codigoAcuerdo: z.string().regex(/^\d{3}$/).optional(),
  fuentePrecio: fuenteCifraSchema.nullable(),
  fuenteFlete: fuenteCifraSchema.optional(),
  fuenteCantidad: fuenteCifraSchema.nullable(),
  componenteAlcance: texto.optional(),
  cantidadDesplazada: z.object({ cantidad: valor.nullable(), distribucion: distribucionSchema.optional(), fuente: fuenteCifraSchema }).optional(),
  proveedor: texto.optional(),
  cotizaciones: z
    .array(z.object({ id, proveedor: texto, valorUnitario: valor.positive(), aplicaIva: z.boolean(), cumple: z.boolean(), motivo: texto.nullable(), referencia: texto }))
    .optional(),
  topeAcuerdo: z.object({ valorUnitario: valor.positive(), aplicaIva: z.boolean(), referencia: texto }).optional(),
});

export const componenteSchema = z.object({ id, nombre: texto, partidas: z.array(partidaSchema) });

export const integranteSchema = z.object({
  id,
  rol: texto,
  perfil: z.string().trim(),
  dedicacion: fraccion.positive(),
  valorMensual: valor.nullable(),
  meses: valor.nullable(),
  fuente: fuenteCifraSchema.nullable(),
});

export const equipoSchema = z.object({
  integrantes: z.array(integranteSchema),
  factorMultiplicador: valor.nullable(),
  logisticos: z.object({ concepto: z.string().trim(), valorUnitario: valor.nullable(), cantidad: valor.nullable() }),
  porcentajeAdministracion: fraccion.nullable(),
  porcentajeUtilidad: fraccion.nullable(),
  fuente: fuenteCifraSchema.nullable(),
});

const nivelContingente = z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable();

export const matrizContingenteSchema = z.object({
  eventos: z.array(
    z.object({
      id: z.enum(IDS_EVENTO),
      tratamiento: z.enum(Object.keys(TRATAMIENTOS) as [TratamientoRiesgo, ...TratamientoRiesgo[]]),
      probabilidad: nivelContingente,
      impacto: nivelContingente,
      razon: z.string(),
    }),
  ),
  costos: z.array(
    z.object({
      familia: z.enum(Object.keys(FAMILIAS_CONTINGENTE) as [string, ...string[]]),
      sumandos: z.array(z.object({ base: texto, cantidad: valor.positive(), supuesto: z.string() })),
    }),
  ),
}) satisfies z.ZodType<MatrizContingente>;

export const presupuestoSchema = z
  .object({
    componentes: z.array(componenteSchema),
    aiu: z
      .object({ administracion: fraccion.nullable(), imprevistos: fraccion.nullable(), utilidad: fraccion.nullable(), fuente: fuenteCifraSchema.nullable() })
      .nullable()
      .optional(),
    gerencia: equipoSchema.nullable(),
    interventoria: equipoSchema.nullable(),
    polizas: z.object({ valor: valor.nullable(), fuente: fuenteCifraSchema.nullable() }).nullable(),
    encargoFiduciario: z.object({ valorMensual: valor.nullable(), meses: valor.nullable(), fuente: fuenteCifraSchema.nullable() }).nullable(),
    porcentajeContingente: fraccion,
    fuenteContingente: fuenteCifraSchema.nullable(),
    riesgos: matrizContingenteSchema.optional(),
    quitadas: z.array(z.object({ id, concepto: z.string(), componenteId: id.optional() })).optional(),
  })
  .superRefine((p, ctx) => {
    const repetidos = repetidosDe([...p.componentes.map((c) => c.id), ...p.componentes.flatMap((c) => c.partidas.map((i) => i.id))]);
    for (const r of repetidos) ctx.addIssue({ code: "custom", message: `El id ${r} está repetido.` });
  }) satisfies z.ZodType<Presupuesto>;

export const actividadSchema = z.object({
  id,
  etapa: z.enum(ETAPAS_CRONOGRAMA),
  nombre: texto,
  responsable: z.string().trim(),
  inicio: z.number().int().nonnegative(),
  semanas: z.number().int().positive(),
  componenteId: z.string().nullable(),
  fuente: fuenteCifraSchema.nullable(),
});

export const cronogramaSchema = z
  .object({ actividades: z.array(actividadSchema) })
  .superRefine((c, ctx) => {
    for (const r of repetidosDe(c.actividades.map((a) => a.id))) ctx.addIssue({ code: "custom", message: `El id ${r} está repetido.` });
  }) satisfies z.ZodType<Cronograma>;

function repetidosDe(ids: string[]) {
  return [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
}
