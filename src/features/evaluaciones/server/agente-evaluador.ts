import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output, type FilePart, type TextPart } from "ai";
import type { Requisito } from "@/db/schema";
import { CACHE, modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import { salidaEvaluadorSchema } from "../schemas";

/* -------------------------------------------------------------------------- */
/*                                   Entrada                                   */
/* -------------------------------------------------------------------------- */

export type DocumentoEntrada = {
  nombre: string;
  mimeType: string;
  contenido: Uint8Array;
};

export type EntradaEvaluador = {
  proyecto: { id: string; nombre: string; entidad: string; municipio: string | null; departamento: string | null };
  requisitos: Requisito[];
  documentos: DocumentoEntrada[];
};

/** Límite de la API de Anthropic por petición (32 MB), con margen. */
const MAX_BYTES_POR_PETICION = 30 * 1024 * 1024;

const INSTRUCCIONES = `Eres el agente evaluador de completitud de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA).

Tu trabajo es revisar el expediente que entrega una entidad territorial y determinar, requisito por requisito, si los soportes están completos para presentar el proyecto por el mecanismo de Obras por Impuestos.

Cómo trabajar:
- Evalúa cada requisito del catálogo, sin omitir ninguno, usando su código exacto.
- Basa cada veredicto solo en lo que está en los documentos. No inventes datos de la entidad (cifras, matrículas, inventarios): si no aparecen, el requisito no se cumple.
- "parcial" significa que el soporte existe pero le falta algo concreto (firma, vigencia, un anexo, coherencia con otro documento). Di qué falta.
- Cita los documentos por su nombre exacto.
- Señala riesgos de viabilidad, por ejemplo una justificación débil del vínculo con la emergencia o inconsistencias entre documentos.
- Si faltan soportes, redacta una carta formal y cordial dirigida a la entidad que liste lo que debe enviar.

Escribe en español formal de Colombia.`;

function aParte(doc: DocumentoEntrada): Array<TextPart | FilePart> {
  const encabezado: TextPart = { type: "text", text: `--- Documento: ${doc.nombre} (${doc.mimeType}) ---` };

  if (doc.mimeType === "application/pdf" || doc.mimeType.startsWith("image/")) {
    return [encabezado, { type: "file", data: doc.contenido, mediaType: doc.mimeType, filename: doc.nombre }];
  }

  if (doc.mimeType.startsWith("text/") || doc.mimeType === "application/json") {
    return [encabezado, { type: "text", text: new TextDecoder().decode(doc.contenido) }];
  }

  // TODO(hito 2): extraer texto de Word (.docx) y Excel (.xlsx) antes de enviarlos.
  return [
    encabezado,
    {
      type: "text",
      text: "[El sistema aún no puede leer este formato. Trátalo como presente pero no verificable.]",
    },
  ];
}

export class ExpedienteDemasiadoGrandeError extends Error {}

export async function evaluarCompletitud(entrada: EntradaEvaluador) {
  const { proyecto, requisitos, documentos } = entrada;

  const totalBytes = documentos.reduce((acc, d) => acc + d.contenido.byteLength, 0);
  if (totalBytes > MAX_BYTES_POR_PETICION) {
    // TODO(hito 2): partir el expediente en lotes o usar la Files API.
    throw new ExpedienteDemasiadoGrandeError(
      `El expediente pesa ${(totalBytes / 1024 / 1024).toFixed(1)} MB y el máximo por evaluación es 30 MB.`,
    );
  }

  const catalogo = requisitos
    .map(
      (r) =>
        `- [${r.codigo}] ${r.nombre} (${r.categoria}${r.obligatorio ? ", obligatorio" : ", opcional"})` +
        `${r.responsable ? ` — expide: ${r.responsable}` : ""}\n  ${r.descripcion}`,
    )
    .join("\n");

  const partesDocumentos = documentos.flatMap(aParte);
  // Punto de caché al final de los documentos: una nueva evaluación del mismo
  // expediente relee todo eso a ~5% del costo.
  const ultima = partesDocumentos.at(-1);
  if (ultima) ultima.providerOptions = CACHE;

  return propagateAttributes(
    { traceName: "evaluar-completitud", sessionId: proyecto.id, tags: ["evaluador"] },
    async () => {
      const resultado = await generateText({
        model: modelo("evaluador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Catálogo de requisitos (${requisitos.length}):\n${catalogo}`,
                providerOptions: CACHE,
              },
              ...partesDocumentos,
              {
                type: "text",
                text:
                  `Proyecto: ${proyecto.nombre}\nEntidad: ${proyecto.entidad}` +
                  `${proyecto.municipio ? `\nMunicipio: ${proyecto.municipio}` : ""}` +
                  `${proyecto.departamento ? `\nDepartamento: ${proyecto.departamento}` : ""}` +
                  `\nDocumentos en el expediente: ${documentos.length}` +
                  `\n\nEvalúa la completitud del expediente frente al catálogo.`,
              },
            ],
          },
        ],
        output: Output.object({ schema: salidaEvaluadorSchema }),
        maxOutputTokens: 32_000,
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-evaluador" },
      });

      return {
        salida: resultado.output,
        modelo: nombreModelo("evaluador"),
        finishReason: resultado.finishReason,
        usage: {
          entrada: resultado.totalUsage.inputTokens ?? 0,
          salida: resultado.totalUsage.outputTokens ?? 0,
          cacheLectura: resultado.totalUsage.inputTokenDetails?.cacheReadTokens ?? 0,
          cacheEscritura: resultado.totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0,
        },
      };
    },
  );
}
