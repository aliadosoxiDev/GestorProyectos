import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import { textoAlcanceConfirmado, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { perfilSinCitas } from "@/features/ideacion/domain/citas";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { modelo, muestreoDeterminista, nombreModelo, opcionesAnthropic, razonamientoFicha } from "@/lib/ai/models";
import { restituirTildes } from "@/lib/ai/restituir-tildes";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import type { Formato } from "../domain/catalogo";
import { GUIAS } from "./guias";

const INSTRUCCIONES = `Eres Hugo, de Aliados Oxi (firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA). Estás armando el expediente de un proyecto: llenas un formato oficial de la ART con la idea que el equipo ya aprobó.

Reglas:
- Usa solo lo que dicen la idea aprobada, la ficha del proyecto, la investigación, y el alcance y el presupuesto si vienen. No inventes cifras, nombres de funcionarios, códigos, fechas ni documentos. Un dato que no está ahí se deja sin llenar y va en "pendientes".
- Si viene el alcance vigente, los municipios, las sedes, los componentes y las cantidades son los de ahí. La idea y la investigación pueden traer un alcance anterior: no copies sus totales ni los municipios que salieron. Si una cifra de población cuenta sedes que ya no están, déjala en "pendientes".
- Escribe como se escribe en un documento oficial colombiano: español formal, frases completas, sin rayas ni punto y coma.
- "pendientes" es la lista de lo que el equipo debe completar o conseguir para cerrar el formato, cada uno en una frase corta que diga qué falta y dónde va (p. ej. "Nombre del alcalde que firma"). Si llenaste todo, déjala vacía.
- No repitas en "pendientes" lo que sí llenaste.`;

const pendientes = z.array(z.string()).describe("Lo que falta para cerrar el formato. Vacío si quedó completo.");

const salidaXlsx = z.object({
  celdas: z
    .array(
      z.object({
        hoja: z.string().describe("Nombre exacto de la hoja."),
        celda: z.string().describe("Celda en notación A1, p. ej. B3. En una combinada, la primera."),
        valor: z.string().describe("Lo que se escribe. Cadena vacía para borrar un dato de ejemplo."),
      }),
    )
    .describe("Las celdas que llenas."),
  pendientes,
});

const salidaDocx = z.object({
  parrafos: z
    .array(
      z.object({
        parrafo: z.number().int().describe("Número del párrafo, el que va entre corchetes."),
        texto: z.string().describe("El texto completo del párrafo ya llenado."),
      }),
    )
    .describe("Solo los párrafos que cambian. El resto se queda como está."),
  pendientes,
});

/**
 * Tope de salida por tipo de archivo. Un Excel como la plantilla MGA lleva
 * cientos de celdas en once hojas y no cabe en 16 000 tokens: con ese tope la
 * respuesta se cortaba en la hoja Riesgos. Con DeepSeek el razonamiento cuenta
 * dentro del tope. El ideador ya corre con 64 000 en producción.
 */
const MAX_SALIDA = { xlsx: 32_000, docx: 16_000 } as const;

export type ResultadoLlenador =
  | { archivo: "xlsx"; salida: z.infer<typeof salidaXlsx> }
  | { archivo: "docx"; salida: z.infer<typeof salidaDocx> };

function textoIdea(perfil: PerfilIdea) {
  return `=== IDEA APROBADA ===\n${JSON.stringify(perfilSinCitas(perfil), null, 2)}`;
}

/**
 * Llena un formato con la idea aprobada. Recibe el formato ya pasado a texto
 * (las celdas de las hojas o los párrafos numerados) y devuelve qué escribir
 * y qué quedó pendiente. Quien llama aplica las escrituras al original.
 */
export async function llenarConIdea({
  proyecto,
  perfil,
  investigacion,
  presupuesto = null,
  alcance = null,
  formato,
  contenido,
  abortSignal,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  investigacion: string | null;
  /** El presupuesto y el cronograma como texto, para los formatos que llevan el valor y el plazo. */
  presupuesto?: string | null;
  /** Qué cubre el proyecto según el equipo. */
  alcance?: AlcanceConfirmado | null;
  formato: Formato;
  contenido: string;
  abortSignal?: AbortSignal;
}) {
  const presentacion =
    formato.archivo === "xlsx"
      ? `=== FORMATO: ${formato.nombre} (Excel) ===\nCada hoja con sus celdas no vacías. Las celdas con [fórmula] se calculan solas: no las escribas. Escribe en las celdas vacías, en las que tienen un marcador (<...>, ……, XXX) o en las de ejemplo que indique la guía.\n\n${contenido}`
      : `=== FORMATO: ${formato.nombre} (Word) ===\nCada párrafo con su número entre corchetes. "(celda)" es un párrafo dentro de una tabla. Devuelve el texto completo de cada párrafo que cambies. Conserva el texto fijo del modelo y reemplaza los marcadores (……, xx, XXXXXX, <Ciudad>) por los datos. Donde no tengas el dato deja el marcador como está.\n\n${contenido}`;

  return propagateAttributes(
    { traceName: "llenar-formato", sessionId: proyecto.id, tags: ["llenador", "formatos", formato.id] },
    async () => {
      const comun = {
        model: await modelo("formulador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user" as const,
            content: [
              ...(investigacion ? [{ type: "text" as const, text: `=== INVESTIGACIÓN DEL TERRITORIO ===\n${investigacion}` }] : []),
              { type: "text" as const, text: `${textoFicha(proyecto)}\n\n${textoIdea(perfil)}` },
              ...(alcance ? [{ type: "text" as const, text: textoAlcanceConfirmado(alcance) }] : []),
              ...(presupuesto ? [{ type: "text" as const, text: `=== PRESUPUESTO Y CRONOGRAMA ===\n${presupuesto}` }] : []),
              { type: "text" as const, text: `=== CÓMO SE LLENA ===\n${GUIAS[formato.id as keyof typeof GUIAS]}\n\n${presentacion}\n\nLlena el formato.` },
            ],
          },
        ],
        maxOutputTokens: MAX_SALIDA[formato.archivo],
        abortSignal,
        ...muestreoDeterminista(),
        // En DeepSeek el razonamiento cuenta dentro de `maxOutputTokens`: con "medium" la
        // versión 1214 gastó más de 20.000 y cortó la plantilla MGA. En Claude manda el
        // `effort` de providerOptions, que tiene el mismo valor.
        reasoning: razonamientoFicha("medium"),
        providerOptions: opcionesAnthropic({ effort: "medium" }),
        telemetry: { functionId: "agente-llenador-formato" },
      };

      const cortado = new Error(
        `La respuesta de Hugo superó el máximo de ${MAX_SALIDA[formato.archivo].toLocaleString("es-CO")} tokens y quedó incompleta.`,
      );
      const resultado = await (formato.archivo === "xlsx"
        ? generateText({ ...comun, output: Output.object({ schema: salidaXlsx }) })
        : generateText({ ...comun, output: Output.object({ schema: salidaDocx }) })
      ).catch((err: unknown) => {
        throw esRespuestaCortada(err) ? cortado : err;
      });

      if (resultado.finishReason === "length") throw cortado;
      if (resultado.finishReason !== "stop") {
        throw new Error(`El llenador terminó con finishReason=${resultado.finishReason}`);
      }

      const { valor: salida } = await restituirTildes(resultado.output, { omitir: ["hoja", "celda"], abortSignal });
      return {
        resultado: { archivo: formato.archivo, salida } as ResultadoLlenador,
        modelo: await nombreModelo("formulador"),
        usage: { entrada: resultado.totalUsage.inputTokens ?? 0, salida: resultado.totalUsage.outputTokens ?? 0 },
      };
    },
  );
}
