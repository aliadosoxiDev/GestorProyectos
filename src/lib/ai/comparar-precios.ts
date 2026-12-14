import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { compararMercado } from "@/lib/mercado";

const mes = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);

export function herramientaCompararPrecios(paginas: Map<string, string | null>) {
  return tool({
    description:
      "Actualiza precios históricos en COP con los índices totales nacionales del DANE y compara precios unitarios del mismo concepto, unidad y tratamiento del IVA. " +
      "Usa ICOCIV para obra civil, ICOCED para edificaciones e IPC para consumo. Sin serie compara valores nominales de un mismo periodo. " +
      "Solo usa referencias documentadas. Los atípicos se marcan desde cuatro datos y se conservan. Cita el anexo y los meses. No modifica el presupuesto.",
    inputSchema: z.object({
      concepto: z.string().trim().min(1).max(200),
      unidad: z.string().trim().min(1).max(60),
      incluyeIva: z.boolean(),
      serie: z.enum(["ICOCIV", "ICOCED", "IPC"]).optional(),
      destino: mes.optional().describe("AAAA-MM. Sin destino usa el último mes cargado de la serie"),
      referencias: z.array(z.object({
        fuente: z.string().trim().min(1).max(1500).describe("URL o documento y ubicación del precio"),
        valor: z.number().positive().max(1e15),
        mes: mes.optional().describe("AAAA-MM del precio, obligatorio con serie"),
      })).min(1).max(40),
    }),
    execute: async (entrada) => {
      try {
        const resultado = compararMercado(entrada);
        if (resultado.base) paginas.set(resultado.base.url, "DANE, " + resultado.base.serie);
        return { concepto: entrada.concepto, unidad: entrada.unidad, incluyeIva: entrada.incluyeIva, ...resultado };
      } catch (error) {
        return { error: error instanceof Error ? error.message : "No fue posible comparar los precios" };
      }
    },
  });
}
