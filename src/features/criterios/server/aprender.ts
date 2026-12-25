import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { LineaInversion } from "@/db/schema";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { esAnexo1, seccionDeLinea } from "@/features/referencia/domain/anexo-1";
import { buscarDocumento, leerTexto, leerTextos, obtenerIndice } from "@/features/referencia/server/indice";
import { nombreReferencia } from "@/features/referencia/server/referencia";
import { modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import { criteriosDelModelo } from "../criterios-del-modelo";
import { citaDe, fuenteDeDocumento, type FuenteCriterios } from "../domain/fuente";
import { obtenerCriteriosLinea } from "../data/obtener-criterios-linea";
import { obtenerPendienteLinea } from "../data/obtener-pendiente-linea";
import { obtenerPropuesta } from "../data/obtener-propuesta";
import { MAX_CARACTERES_CRITERIOS } from "../schemas";
import { SECCIONES_CRITERIOS } from "../domain/secciones";

/** Lo que se lee del proyecto de ejemplo. Un documento técnico completo cabe holgado (3 caracteres por token). */
const MAX_CARACTERES_EJEMPLO = 600_000;

const LEE: Record<FuenteCriterios, string> = {
  proyecto: `Lees un proyecto aprobado de una línea de inversión para aprender cómo se hace bien, no para copiarlo. De él sacas criterios que sirvan para cualquier proyecto nuevo de la misma línea, y los integras con los criterios que ya existen. Puede ser de Aliados Oxi o de otra firma: si lo formuló otra firma, contrástalo con los criterios vigentes y quédate con la mejor práctica.`,
  observaciones: `Lees las observaciones que un ministerio, la ART o un evaluador hizo sobre un proyecto de una línea de inversión: lo que pidió subsanar, aclarar o soportar. Con ellas aprendes cómo piensan los evaluadores, para que los proyectos nuevos de la línea lleguen sin esas observaciones. Las integras con los criterios que ya existen.`,
};

const ENFOQUE: Record<FuenteCriterios, string> = {
  proyecto: `- Lo más valioso es lo que el proyecto trae y las listas de verificación o el Anexo 1 no piden de forma explícita. Lo que la lista ya pide con claridad no lo repitas.`,
  observaciones: `- Lo más valioso va en "Cómo evalúan los ministerios" (qué miran, qué soporte esperan, con qué criterio deciden) y en "Errores frecuentes" (qué hizo observar el proyecto y cómo se evita). Toca las demás secciones solo si una observación dice con claridad qué debe traer el presupuesto, el cronograma o un soporte.
- Generaliza: una observación sobre un proyecto se vuelve un criterio para cualquier proyecto de la línea. Si la observación parece propia de ese caso y no de la línea, no la conviertas en criterio.
- Si el documento trae la respuesta del formulador, usa la que el evaluador aceptó para decir cómo evitar la observación.`,
};

const TITULO_PROMPT: Record<FuenteCriterios, string> = {
  proyecto: "PROYECTO APROBADO",
  observaciones: "OBSERVACIONES DEL EVALUADOR",
};

function instrucciones(fuente: FuenteCriterios) {
  return `Eres Hugo, el asistente de Aliados Oxi, firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA.

${LEE[fuente]}

Recibes:
- Los criterios vigentes de la línea (pueden estar vacíos).
- Las listas de verificación de requisitos habilitantes de la ART y la sección del Anexo 1 de la línea.
- ${fuente === "proyecto" ? "El proyecto aprobado" : "Las observaciones del evaluador"}.

Escribe los criterios completos en markdown con exactamente estas secciones, en este orden, cada una con su título "## ":
${SECCIONES_CRITERIOS.map((s) => `- ${s.titulo}: ${s.guia}`).join("\n")}

Reglas:
${ENFOQUE[fuente]}
- Cada criterio es una viñeta corta y accionable que se pueda aplicar a otro proyecto. Nada propio de este proyecto: ni municipio, ni nombres, ni cantidades exactas.
- Las cifras van como rangos o proporciones (por ejemplo, "la interventoría suele ir entre el 6 % y el 8 % del costo directo"), y solo si salen del documento o de los criterios vigentes. No inventes cifras.
- Termina cada viñeta nueva o cambiada con la fuente entre paréntesis, tal como viene en "Cita como": "(de: ...)". Las que ya existían conservan la suya.
- Integra: conserva los criterios vigentes, únelos si dicen lo mismo y no borres ninguno salvo que el documento muestre con claridad que está mal. Si dos fuentes difieren, deja los dos casos.
- Si los criterios vigentes no traen alguna de las secciones pedidas, agrégala en su lugar.
- La normativa manda: no propongas nada que contradiga las listas de verificación o el Anexo 1.
- Si una sección no tiene nada, escribe "Sin criterios todavía." debajo de su título.
- Máximo ${MAX_CARACTERES_CRITERIOS.toLocaleString("es-CO")} caracteres en total.
- Escribe en español de Colombia. Usa puntos y comas: nunca rayas largas, semirrayas, punto y coma ni interpunto.

En "resumen" cuenta en tres a seis viñetas cortas qué agregaste o cambiaste frente a los criterios vigentes, para que el equipo lo revise rápido.
Si el documento no aporta nada que no esté ya en los criterios vigentes, pon "aporta" en false y deja los criterios como estaban.`;
}

const salidaSchema = z.object({
  aporta: z.boolean().describe("False si el documento no agrega nada a los criterios vigentes."),
  criterios: z.string().describe("Los criterios completos de la línea en markdown, con las secciones pedidas."),
  resumen: z.string().describe("Qué cambió frente a los criterios vigentes, en viñetas cortas."),
});

/**
 * Las listas de verificación de requisitos habilitantes (las de una fase) y la
 * sección de la línea en el Anexo 1 de cada modalidad.
 */
async function normativaDeLinea(linea: LineaInversion) {
  const { documentos } = await obtenerIndice();
  const deAgentes = documentos.filter((d) => d.usos.some((u) => u !== "chat"));
  const listas = deAgentes.filter((d) => d.tipo === "lista" && d.fases && d.ruta);
  const anexos = deAgentes.flatMap((d) => {
    const seccion = esAnexo1(d.id) && d.secciones ? seccionDeLinea(d.secciones, linea) : undefined;
    return seccion ? [{ titulo: `${d.titulo}. ${seccion.titulo}`, ruta: seccion.ruta }] : [];
  });
  const piezas = [...listas.map((d) => ({ titulo: nombreReferencia(d), ruta: d.ruta! })), ...anexos];
  const textos = await leerTextos(piezas.map((p) => p.ruta));
  return piezas
    .filter((p) => textos.has(p.ruta))
    .map((p) => `--- ${p.titulo} ---\n${textos.get(p.ruta)}`)
    .join("\n\n");
}

/**
 * Lee el proyecto de ejemplo de una propuesta en curso y devuelve los
 * criterios propuestos para su línea. Parte de la pendiente que haya (que esta
 * reemplaza) o, si no hay, de los vigentes. `abortSignal` corta la llamada al
 * modelo si el equipo la detiene.
 */
export async function aprenderDeEjemplo(propuestaId: string, abortSignal?: AbortSignal) {
  const propuesta = await obtenerPropuesta(propuestaId);
  if (!propuesta || propuesta.estado !== "en_curso") return null;
  const { linea } = propuesta;

  const documento = await buscarDocumento(propuesta.documento);
  if (!documento?.ruta) throw new Error(`El documento ${propuesta.documento} de la biblioteca no tiene texto para leer`);

  const [vigente, pendiente, ejemplo, normativa] = await Promise.all([
    obtenerCriteriosLinea(linea),
    obtenerPendienteLinea(linea, propuesta.id),
    leerTexto(documento.ruta),
    normativaDeLinea(linea),
  ]);
  // Una pendiente hecha sobre otra revisión ya no se puede aprobar: no sirve de base.
  const base = pendiente && pendiente.revisionBase === (vigente?.revision ?? 0) && pendiente.contenido ? pendiente : null;
  const actuales = base?.contenido ?? vigente?.contenido ?? "";
  const recortado = ejemplo.length > MAX_CARACTERES_EJEMPLO;
  const fuente = fuenteDeDocumento(documento);

  const prompt = [
    `Línea de inversión: ${NOMBRES_LINEA_INVERSION[linea]}`,
    `=== CRITERIOS VIGENTES ===\n${actuales || "La línea todavía no tiene criterios."}`,
    `=== LISTAS DE VERIFICACIÓN Y ANEXO 1 ===\n${normativa}`,
    `=== ${TITULO_PROMPT[fuente]}: ${documento.titulo} ===\nCita como: (de: ${citaDe(documento, fuente)})\n\n${ejemplo.slice(0, MAX_CARACTERES_EJEMPLO)}${recortado ? "\n\n[... el resto del documento no cupo ...]" : ""}`,
  ].join("\n\n");

  const salida = await propagateAttributes(
    { traceName: "aprender-criterios", sessionId: propuesta.id, tags: ["criterios"] },
    async () => {
      const resultado = await generateText({
        model: await modelo("criterios"),
        instructions: instrucciones(fuente),
        prompt,
        abortSignal,
        output: Output.object({ schema: salidaSchema }),
        maxOutputTokens: 16_000,
        providerOptions: opcionesAnthropic({ effort: "high" }),
        telemetry: { functionId: "aprender-criterios" },
      });
      if (resultado.finishReason !== "stop") throw new Error(`aprender-criterios terminó con finishReason=${resultado.finishReason}`);
      return resultado.output;
    },
  );

  const fuentes = [...new Set([...(base?.fuentes ?? vigente?.fuentes ?? []), propuesta.documento])];
  return {
    aporta: salida.aporta,
    contenido: criteriosDelModelo(salida.criterios),
    resumen: criteriosDelModelo(salida.resumen),
    fuentes,
    revisionBase: vigente?.revision ?? 0,
    reemplaza: base?.id ?? null,
    modelo: await nombreModelo("criterios"),
  };
}
