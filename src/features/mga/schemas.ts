import { z } from "zod";
import type { ModeloMga } from "@/db/schema/modelos-mga";

const citaSchema = z.object({
  documentoId: z.string(),
  versionId: z.string(),
  documento: z.string(),
  pagina: z.number().int().nullable(),
  fragmento: z.string(),
});

const respaldoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("con_fuente"), cita: citaSchema }),
  z.object({ tipo: z.literal("confirmado"), por: z.string(), cita: citaSchema.nullable() }),
  z.object({ tipo: z.literal("sin_respaldo"), nota: z.string().nullable() }),
]);

const dato = <T extends z.ZodType>(valor: T) =>
  z.object({ valor: valor.nullable(), respaldo: respaldoSchema, actualizadoPor: z.string().nullable(), actualizadoEn: z.string() });

const nodoSchema = z.object({ id: z.string(), texto: z.string(), padreId: z.string().nullable() });

/**
 * El modelo MGA tal como se guarda. Se valida antes de cada guardado, junto con
 * `revisarReferencias`: lo que no cumple no llega a la base.
 */
export const modeloMgaSchema = z.object({
  identificacion: z.object({
    alineacion: z.array(
      z.object({
        id: z.string(),
        instrumento: z.enum(["pnd", "departamental", "municipal", "sectorial", "reconstruccion"]),
        programa: z.string(),
        meta: z.string().nullable(),
      }),
    ),
    problema: z.object({
      enunciado: z.string(),
      magnitud: dato(z.object({ cantidad: z.number(), unidad: z.string(), anio: z.number().int() })),
    }),
    causas: z.array(nodoSchema),
    efectos: z.array(nodoSchema),
    participantes: z.array(
      z.object({
        id: z.string(),
        actor: z.string(),
        entidad: z.string(),
        posicion: z.enum(["cooperante", "beneficiario", "oponente", "perjudicado"]),
        interes: z.string(),
        contribucion: z.string(),
      }),
    ),
    poblacion: z.object({
      descripcion: z.string(),
      afectada: dato(z.number().nonnegative()),
      objetivo: dato(z.number().nonnegative()),
      caracteristicas: z.array(z.object({ id: z.string(), categoria: z.string(), valor: dato(z.number().nonnegative()) })),
    }),
    objetivoGeneral: z.string(),
    objetivosEspecificos: z.array(z.object({ id: z.string(), texto: z.string(), causaIds: z.array(z.string()) })),
  }),
  sitios: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      codigoOficial: z.string().nullable(),
      municipio: z.string(),
      coordenadas: z.tuple([z.number(), z.number()]).nullable(),
      beneficiarios: dato(z.number().nonnegative()),
    }),
  ),
  preparacion: z.object({
    productos: z.array(
      z.object({
        id: z.string(),
        objetivoId: z.string().nullable(),
        codigoDnp: z.string().nullable(),
        nombre: z.string(),
        unidad: z.string().nullable(),
        sitioIds: z.array(z.string()),
        componenteId: z.string().nullable(),
        indicadores: z.array(
          z.object({ id: z.string(), codigoDnp: z.string().nullable(), nombre: z.string(), unidad: z.string().nullable(), meta: dato(z.number()) }),
        ),
        actividades: z.array(
          z.object({
            id: z.string(),
            nombre: z.string(),
            etapa: z.enum(["preinversion", "inversion", "operacion"]),
            cronogramaId: z.string().nullable(),
          }),
        ),
      }),
    ),
  }),
}) satisfies z.ZodType<ModeloMga>;
