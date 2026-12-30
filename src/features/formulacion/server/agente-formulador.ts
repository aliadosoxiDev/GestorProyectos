import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import type { DocumentoTecnico } from "@/db/schema";
import { modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import { restituirTildes } from "@/lib/ai/restituir-tildes";
import { errorDeContexto } from "@/lib/ai/partes-documento";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import { CAPITULOS, GRUPOS, type Capitulo, type Grupo } from "../domain/capitulos";
import { salidaDelGrupo, salidaFormuladorSchema, type SalidaGrupo } from "../schemas";
import { grupoDelDocumento } from "../domain/validacion";
import { capitulosDelGrupo, capitulosQueFaltan, completarGrupo } from "../domain/capitulos-faltantes";
import type { ContextoFormulacion } from "./contexto";

export const INSTRUCCIONES = `Eres el agente formulador de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). Redactas el documento técnico del proyecto con la estructura de la plantilla de la biblioteca, para que la entidad territorial lo radique junto con la MGA.

Cómo trabajar:
- Los datos salen del expediente, de la idea aprobada y de la evaluación. La biblioteca dice qué exige la norma y cómo se ve un buen documento técnico (sigue el ejemplo en tono y profundidad), pero sus cifras son de otro proyecto: nunca las copies.
- Si viene el alcance vigente, qué cubre el proyecto (municipios, sedes, componentes y cantidades) sale de ahí y no del expediente, la idea, el presupuesto ni el modelo MGA.
- No inventes cifras, metas de planes, decretos, valores ni nombres de sedes. Si un dato no está en las fuentes, escribe "por confirmar" en su lugar y agrégalo a "vacios" diciendo qué dato es y quién lo puede dar.
- Si el proyecto tiene modelo MGA, el documento lo cuenta: sus textos y sus cifras son los del modelo, salvo lo que cambie el alcance. Las cifras marcadas van con su marcador ({{poblacion_objetivo}}) y las tablas que pone el código no las escribes.
- Cada tabla dice su fuente: el nombre exacto del documento del expediente, la URL de la idea o "Elaboración propia" cuando la armas tú. En el texto, cuando una cifra salga de un documento, nómbralo ("según el certificado de la Secretaría de Educación").
- Coherencia: el problema central, las causas, los objetivos, la alternativa, los productos, el presupuesto, los indicadores y el cronograma cuentan la misma historia, con las mismas cifras de población, costo y duración en todos los capítulos. Cada componente, en especial los nuevos frente a proyectos de referencia, debe quedar sustentado con razón de ser, cifras, propósito y respaldo de costos de mercado.
- Enfoque de evaluación: redacta para demostrar con claridad la priorización, el interés y el mayor impacto posible (maximizar población beneficiaria) con cifras y comparaciones verificables ante los evaluadores de la ART, el ministerio y el DNP.
- Confidencialidad: este documento va a la entidad territorial, al ministerio, a la ART y al DNP. Nunca incluyas notas internas de Aliados Oxi sobre honorarios de formulación ni sobre márgenes de gerencia para cubrir estructuración.
- Respeta la modalidad: en Obras por Impuestos para la Reconstrucción el proyecto responde a una afectación registrada por la UNGRD y lo dices. Obras por Impuestos financia obra, dotación u obra con dotación, no funcionamiento ni subsidios.
- Escribe para quien evalúa el proyecto en el ministerio: prosa técnica, concreta y sin relleno. Párrafos de 3 a 6 frases. Usa tablas para lo que tiene filas y columnas (indicadores, presupuesto, involucrados, riesgos, cronograma, población) y listas solo para enumeraciones cortas.
- El texto va plano: sin LaTeX, sin Markdown (salvo **negrita** para una frase corta), sin numerar los títulos, que los numera el documento. Cifras con el formato colombiano (1.234.567,89) y pesos con el signo $.
- Si te dan indicaciones del equipo, un documento anterior con comentarios o las observaciones del validador, atiéndelas todas y corrige lo que señalan sin perder lo que estaba bien.

Escribe en español formal de Colombia, sin rayas.`;

/** La estructura completa, para que cada grupo sepa qué escriben los demás y no lo repita. */
const ESTRUCTURA = CAPITULOS.map((c) => `- ${c.id}: ${c.titulo}`).join("\n");

/** Lo que fijó el primer grupo y los demás deben respetar: nombre, duración y árboles. */
export function textoPlanteamiento(planteamiento: SalidaGrupo): string {
  const { nombreCorto, duracionMeses, arbolProblemas, arbolObjetivos, capitulos } = planteamiento;
  const objetivos = capitulos.find((c) => c.id === "objetivos");
  return [
    "=== LO QUE YA QUEDÓ REDACTADO EN EL PLANTEAMIENTO (respétalo) ===",
    `Nombre corto: ${nombreCorto ?? ""}`,
    `Duración: ${duracionMeses ? `${duracionMeses} meses` : "por confirmar"}`,
    `Árbol de problemas: ${JSON.stringify(arbolProblemas)}`,
    `Árbol de objetivos: ${JSON.stringify(arbolObjetivos)}`,
    objetivos ? `Capítulo de objetivos: ${JSON.stringify(objetivos)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Máximo de tokens que puede escribir el formulador en una llamada. */
const MAX_SALIDA = 32_000;

/** Veces que se vuelven a pedir los capítulos que el formulador omitió. */
const INTENTOS_FALTANTES = 2;
/** Después de esto no se pide nada más: el paso tiene 300 s y una respuesta que se corta gasta unos 80. */
const LIMITE_PARA_PEDIR_MS = 180_000;

/**
 * El grupo no cupo en el máximo de salida, tampoco al pedirlo otra vez. Que lo
 * reintente Inngest solo pagaría de nuevo lo mismo.
 */
export class RespuestaCortadaError extends Error {
  constructor(grupo: string) {
    super(`La redacción del grupo ${grupo} superó ${MAX_SALIDA} tokens y quedó cortada. Hay que repartir sus capítulos en grupos más pequeños.`);
  }
}

export type EntradaFormulador = {
  contexto: ContextoFormulacion;
  grupo: Grupo;
  proyectoId: string;
  indicaciones: string | null;
  /** Lo que fijó el primer grupo. Null al redactar el primero. */
  planteamiento: SalidaGrupo | null;
  /** Documento anterior que la persona pidió ajustar. */
  anterior: { documento: DocumentoTecnico; comentario: string | null } | null;
  /** Lo que este grupo redactó en la ronda anterior y las observaciones del validador. */
  correccion: { previo: SalidaGrupo; observaciones: string } | null;
  ronda: number;
  /** Qué cambió del planteamiento si este grupo se rehace por él (ver `cambiosDelHilo`). Va como etiqueta de la traza. */
  hilo?: readonly string[];
  abortSignal?: AbortSignal;
};

export async function redactarGrupo(entrada: EntradaFormulador) {
  const { contexto, grupo, proyectoId, indicaciones, planteamiento, anterior, correccion, ronda, hilo = [], abortSignal } = entrada;

  const cierre: string[] = [`=== ESTRUCTURA DEL DOCUMENTO TÉCNICO ===\n${ESTRUCTURA}`];
  if (planteamiento && grupo.id !== GRUPOS[0].id) cierre.push(textoPlanteamiento(planteamiento));
  if (indicaciones) cierre.push(`=== INDICACIONES DEL EQUIPO ===\n${indicaciones}`);
  if (anterior) {
    const vaciosAnteriores =
      anterior.documento.vacios.length > 0
        ? `\nVacíos declarados en el documento anterior (conserva en "vacios" los que sigan sin fuente en tus capítulos): ${JSON.stringify(anterior.documento.vacios)}`
        : "";
    cierre.push(
      `=== VERSIÓN ANTERIOR DE ESTOS CAPÍTULOS ===\nEl equipo pidió ajustar el documento${anterior.comentario ? `: ${anterior.comentario}` : "."}\n` +
        JSON.stringify(grupoDelDocumento(anterior.documento, grupo)) +
        vaciosAnteriores,
    );
  }
  if (correccion) {
    cierre.push(
      `=== TU REDACCIÓN ANTERIOR DE ESTOS CAPÍTULOS ===\n${JSON.stringify(correccion.previo)}`,
      `=== OBSERVACIONES DEL VALIDADOR ===\n${correccion.observaciones}`,
    );
  }

  /** Lo que se pide: los capítulos del grupo o, si alguno no vino, solo los que faltan con lo ya escrito a la vista. */
  const pedido = (capitulos: readonly Capitulo[], escrito: SalidaGrupo | null) =>
    [
      ...cierre,
      escrito && `=== LO QUE YA ESCRIBISTE DE ESTE GRUPO ===\n${JSON.stringify(escrito)}`,
      [
        `=== TU TAREA ===`,
        escrito ? "Tu entrega quedó incompleta. Redacta solo lo que falta, coherente con lo que ya escribiste y sin repetirlo:" : `Redacta ${capitulos.length === 1 ? "el capítulo" : "los capítulos"}:`,
        ...capitulos.map((c) => `- ${c.id} (${c.titulo}): ${c.guia}`),
        grupo.id === GRUPOS[0].id && !escrito
          ? "Entrega también el nombre corto, la duración en meses y los dos árboles. El árbol de objetivos es el de problemas en positivo."
          : "Deja en null el nombre corto, la duración y los árboles: los fija el planteamiento.",
        correccion ? "Entrega los capítulos completos y corregidos, no solo los cambios." : "",
      ]
        .filter(Boolean)
        .join("\n"),
      contexto.recordatorio,
    ]
      .filter(Boolean)
      .join("\n\n");

  const idModelo = await nombreModelo("formulador");

  return propagateAttributes(
    { traceName: "redactar-documento-tecnico", sessionId: proyectoId, tags: ["formulador", grupo.id, `ronda-${ronda}`, ...hilo.map((h) => `hilo-${h}`)] },
    async () => {
      const inicio = Date.now();
      const hayTiempo = () => Date.now() - inicio < LIMITE_PARA_PEDIR_MS;
      const usage = { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 };
      const pedir = async (texto: string): Promise<SalidaGrupo> => {
        const resultado = await generateText({
          model: await modelo("formulador"),
          instructions: INSTRUCCIONES,
          messages: [{ role: "user", content: [...contexto.partes, { type: "text", text: texto }] }],
          output: Output.object({ schema: salidaFormuladorSchema }),
          maxOutputTokens: MAX_SALIDA,
          abortSignal,
          providerOptions: opcionesAnthropic({ effort: "medium" }),
          telemetry: { functionId: "agente-formulador" },
        }).catch((err: unknown) => {
          if (esRespuestaCortada(err)) throw new RespuestaCortadaError(grupo.id);
          throw errorDeContexto(err, "una formulación") ?? err;
        });
        usage.entrada += resultado.totalUsage.inputTokens ?? 0;
        usage.salida += resultado.totalUsage.outputTokens ?? 0;
        usage.cacheLectura += resultado.totalUsage.inputTokenDetails?.cacheReadTokens ?? 0;
        usage.cacheEscritura += resultado.totalUsage.inputTokenDetails?.cacheWriteTokens ?? 0;

        // Sin texto no hay JSON que leer y el SDK no lanza: el corte se ve aquí.
        if (resultado.finishReason === "length") throw new RespuestaCortadaError(grupo.id);
        if (resultado.finishReason !== "stop") {
          throw new Error(`El formulador terminó con finishReason=${resultado.finishReason} en ${grupo.id}`);
        }
        const { valor: escrito } = await restituirTildes(resultado.output, { omitir: ["id", "tipo", "cual", "fuente"], abortSignal });
        return salidaDelGrupo(escrito, grupo);
      };

      const completo = pedido(capitulosDelGrupo(grupo), null);
      // DeepSeek a veces se repite hasta el máximo de salida. Con otro intento casi siempre sale bien.
      // Si se corta dos veces, el grupo sí es muy largo y reintentar solo paga otra vez lo mismo.
      let salida = await pedir(completo).catch((err: unknown) => {
        if (!(err instanceof RespuestaCortadaError) || !hayTiempo()) throw err;
        console.warn(`formulador: respuesta cortada en ${grupo.id}, se pide otra vez`);
        return pedir(completo);
      });
      // Con un solo esquema para todos los grupos, el esquema ya no exige los árboles: los demás capítulos se escriben sobre ellos.
      if (grupo.id === GRUPOS[0].id && (!salida.arbolProblemas || !salida.arbolObjetivos)) {
        throw new Error("El formulador no entregó los árboles del planteamiento");
      }

      let faltan = capitulosQueFaltan(salida, grupo);
      for (let intento = 0; faltan.length > 0 && intento < INTENTOS_FALTANTES && hayTiempo(); intento++) {
        console.warn(`formulador: faltaron capítulos en ${grupo.id}, se piden otra vez: ${faltan.map((c) => c.id).join(", ")}`);
        try {
          salida = completarGrupo(salida, await pedir(pedido(faltan, salida)), grupo);
        } catch (err) {
          // Lo ya escrito vale: si tampoco llegan, lo observa `revisarCapitulos`.
          if (abortSignal?.aborted) throw err;
          console.warn(`formulador: no se pudieron completar los capítulos de ${grupo.id}:`, err instanceof Error ? err.message : err);
        }
        faltan = capitulosQueFaltan(salida, grupo);
      }
      // Al corregir, un capítulo de la ronda anterior vale más que ninguno: el validador lo vuelve a leer.
      if (correccion && faltan.length > 0) salida = completarGrupo(salida, { ...correccion.previo, vacios: [] }, grupo);

      return { salida, modelo: idModelo, usage };
    },
  );
}
