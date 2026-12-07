import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output, type TextPart } from "ai";
import type { LineaInversion, Modalidad, PerfilIdea, Proyecto } from "@/db/schema";
import { INDICE, partesDeReferencia, seleccionarReferencia } from "@/features/referencia/server/referencia";
import { FASES, FASES_PROYECTO } from "@/features/proyectos/fases";
import { LINEAS_INVERSION, NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { TIPOLOGIAS, TIPOLOGIAS_IDS } from "@/features/proyectos/tipologias";
import { TIPOS, TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";
import { CACHE, CACHE_1H, modelo, nombreModelo, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { errorDeContexto, partesDeExpediente, type DocumentoEntrada } from "@/lib/ai/partes-documento";
import { perfilIdeaSchema } from "../schemas";
import { textoFicha } from "./ficha";
import type { Investigacion } from "./investigar";

/** Sin modalidad elegida se parte de la primera línea de trabajo de Aliados Oxi. */
export const MODALIDAD_POR_DEFECTO: Modalidad = "oxi_reconstruccion";

export const INSTRUCCIONES = `Eres el agente de ideación de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). El proyecto lo presenta un contribuyente con Aliados Oxi y lo recibe una entidad territorial.

Te llega un proyecto que todavía es una idea: una necesidad en un territorio, a veces con algunos documentos. Tu trabajo es convertirla en el perfil de un proyecto que pueda pasar a estructuración, con la lógica de la identificación de la MGA: problema, causas y efectos, población, objetivos y alternativa.

Cómo trabajar:
- Usa la investigación en internet, los documentos que subió el equipo y la biblioteca de referencia. Cada cifra o hecho verificable lleva su fuente en "fuentes": la URL exacta de la investigación o el nombre exacto del documento. No inventes cifras, decretos ni metas de planes. Si un dato no tiene fuente, ponlo en "vacios" y deja la cifra en null.
- El problema central es una situación negativa que sufre la población ("alta deserción escolar en..."), no la falta de una solución ("falta de un colegio"). Las causas explican el problema y los objetivos específicos atacan las causas directas: deben corresponderse.
- La alternativa responde al objetivo general y es algo que Obras por Impuestos puede financiar: obra, dotación u obra con dotación en una de las 14 líneas de inversión. No propongas gasto de funcionamiento, subsidios ni compra de predios.
- Clasificación: respeta lo que el equipo ya eligió. Lo demás propónlo solo con base en la norma: en Obras por Impuestos para la Reconstrucción, el proyecto debe responder a una afectación registrada por la UNGRD y el vínculo va en "vinculoEmergencia". En la modalidad ordinaria, el territorio debe ser ZOMAC o estar habilitado. Si no hay base para un campo, déjalo en null y dilo en la justificación. No propongas la opción de vinculación (Fiducia o Convenio): la elige el contribuyente.
- La fase: prefactibilidad si todavía hay que hacer estudios y diseños, factibilidad si el proyecto se puede presentar estructurado. En educación, la dotación va directo a factibilidad según el Anexo 1.
- En "soportes" lista lo que exigirán la modalidad y la línea propuestas (certificados de la entidad, estudios, cotizaciones...) y que no está en lo subido. Di quién lo expide.
- El nombre sigue la regla de la MGA: proceso + objeto + localización ("Dotación de equipos de cómputo para sedes educativas rurales del municipio de...").
- El costo es un orden de magnitud con su base. Si no hay referencia, déjalo en null.
- Si te dan indicaciones del equipo, una idea anterior con comentarios o las observaciones del validador, atiéndelas todas y corrige lo que señalan.

Escribe en español formal de Colombia, sin rayas ni punto y coma.`;

/** Valores válidos de la clasificación, para que la propuesta use los ids del sistema. */
const CATALOGO_CLASIFICACION = [
  "=== VALORES DE LA CLASIFICACIÓN NORMATIVA ===",
  "Modalidad:",
  ...MODALIDADES.map((m) => `- ${m}: ${MODALIDADES_PROYECTO[m].nombre}. ${MODALIDADES_PROYECTO[m].descripcion}`),
  "Línea de inversión (Anexo 1):",
  ...LINEAS_INVERSION.map((l) => `- ${l}: ${NOMBRES_LINEA_INVERSION[l]}`),
  "Tipo de intervención:",
  ...TIPOS.map((t) => `- ${t}: ${TIPOS_INTERVENCION[t].nombre}. ${TIPOS_INTERVENCION[t].descripcion}`),
  "Tipología del Anexo 1 (solo las líneas que las distinguen):",
  ...TIPOLOGIAS_IDS.map((t) => `- ${t} (línea ${TIPOLOGIAS[t].linea}): ${TIPOLOGIAS[t].nombre}. ${TIPOLOGIAS[t].descripcion}`),
  "Fase de presentación:",
  ...FASES.map((f) => `- ${f}: ${FASES_PROYECTO[f].nombre}. ${FASES_PROYECTO[f].descripcion}`),
].join("\n");

/** El informe de la investigación como lo leen el ideador y el validador. */
export function textoInvestigacion(investigacion: Pick<Investigacion, "informe" | "fuentes"> | null): string {
  if (!investigacion?.informe) {
    const motivo = investigacion ? "La búsqueda en internet no dejó informe en esta corrida." : "No se buscó en internet en esta corrida.";
    return `=== INVESTIGACIÓN EN INTERNET ===\n${motivo} Trabaja con la ficha, los documentos y la biblioteca, y declara como vacío lo que no puedas sustentar.`;
  }
  const urls = investigacion.fuentes.map((f) => `- ${f.titulo ?? "Sin título"}: ${f.url}`).join("\n");
  return `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion.informe}${urls ? `\n\nPáginas consultadas:\n${urls}` : ""}`;
}

/** Biblioteca para el ideador o el validador: normativa de la modalidad, estructura MGA y, si hay línea, su sección del Anexo 1. */
export async function referenciaIdeacion(
  proyecto: Pick<Proyecto, "modalidad" | "opcion" | "fase">,
  linea: LineaInversion | null,
  maxTokens: number,
) {
  const seleccion = seleccionarReferencia(INDICE, {
    uso: "ideador",
    modalidad: proyecto.modalidad ?? MODALIDAD_POR_DEFECTO,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    linea,
    maxTokens,
  });
  const partes = await partesDeReferencia(seleccion, { avisoSinSeccion: false });
  partes.at(-1)!.providerOptions = CACHE_1H;
  return { partes, tokens: seleccion.tokens };
}

export type EntradaIdeador = {
  proyecto: Proyecto;
  documentos: DocumentoEntrada[];
  investigacion: Pick<Investigacion, "informe" | "fuentes"> | null;
  indicaciones: string | null;
  anterior: { perfil: PerfilIdea; comentario: string | null } | null;
  /** Observaciones del validador a la ronda anterior de esta ideación. */
  observaciones: string | null;
  ronda: number;
};

export async function idearPerfil(entrada: EntradaIdeador) {
  const { proyecto, documentos, investigacion, indicaciones, anterior, observaciones, ronda } = entrada;

  // La referencia ocupa hasta el 30 % del presupuesto y lo subido el resto.
  const presupuesto = await presupuestoExpediente();
  const referencia = await referenciaIdeacion(proyecto, proyecto.lineaInversion, Math.floor(presupuesto.maxTokens * 0.3));

  const { partes: partesDocumentos, omitidos } =
    documentos.length > 0
      ? await partesDeExpediente(documentos, { ...presupuesto, maxTokens: presupuesto.maxTokens - referencia.tokens }, "una ideación")
      : { partes: [], omitidos: [] };
  // La segunda ronda relee lo mismo desde el caché.
  const ultima = partesDocumentos.at(-1);
  if (ultima) ultima.providerOptions = CACHE;

  const cierre: string[] = [textoFicha(proyecto)];
  if (indicaciones) cierre.push(`=== INDICACIONES DEL EQUIPO ===\n${indicaciones}`);
  if (anterior) {
    cierre.push(
      `=== IDEA ANTERIOR ===\nEl equipo pidió ajustarla${anterior.comentario ? `: ${anterior.comentario}` : "."}\n${JSON.stringify(anterior.perfil, null, 2)}`,
    );
  }
  if (observaciones) cierre.push(`=== OBSERVACIONES DEL VALIDADOR A TU PROPUESTA ANTERIOR ===\n${observaciones}`);
  cierre.push(anterior || observaciones ? "Propón el perfil corregido." : "Propón el perfil de la idea.");

  const contenido: TextPart[] = [
    { type: "text", text: CATALOGO_CLASIFICACION, providerOptions: CACHE_1H },
    ...referencia.partes,
    {
      type: "text",
      text:
        documentos.length > 0
          ? "=== DOCUMENTOS QUE SUBIÓ EL EQUIPO ==="
          : "=== DOCUMENTOS QUE SUBIÓ EL EQUIPO ===\nTodavía no hay documentos.",
    },
  ];

  const idModelo = await nombreModelo("ideador");

  return propagateAttributes(
    { traceName: "idear-perfil", sessionId: proyecto.id, tags: ["ideador", `ronda-${ronda}`] },
    async () => {
      const resultado = await generateText({
        model: await modelo("ideador"),
        instructions: INSTRUCCIONES,
        messages: [
          {
            role: "user",
            content: [
              ...contenido,
              ...partesDocumentos,
              { type: "text", text: textoInvestigacion(investigacion) },
              { type: "text", text: cierre.join("\n\n") },
            ],
          },
        ],
        output: Output.object({ schema: perfilIdeaSchema }),
        maxOutputTokens: 16_000,
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "agente-ideador" },
      }).catch((err: unknown) => {
        throw errorDeContexto(err, "una ideación") ?? err;
      });

      if (resultado.finishReason !== "stop") {
        throw new Error(`El ideador terminó con finishReason=${resultado.finishReason}`);
      }

      return {
        perfil: resultado.output satisfies PerfilIdea,
        modelo: idModelo,
        omitidos,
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
