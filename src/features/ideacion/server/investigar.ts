import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, isStepCount, type ModelMessage } from "ai";
import type { Proyecto } from "@/db/schema";
import { busquedaWeb, modelo, opcionesAnthropic } from "@/lib/ai/models";
import { textoFicha } from "./ficha";

/** Búsquedas por investigación: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 8;

/**
 * Pasos del loop de herramientas con el worker local: cada búsqueda y cada
 * página leída es un paso (o varias en uno, si el modelo las pide juntas), más
 * el informe. Con Claude la búsqueda corre en su servidor y es un solo paso.
 */
const MAX_PASOS = MAX_BUSQUEDAS * 3 + 2;

/** Veces que se retoma un turno que la API pausó a mitad de las búsquedas. */
const MAX_REANUDACIONES = 2;

const INSTRUCCIONES = `Eres el investigador de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Te dan la ficha de un proyecto que todavía es una idea: el territorio y la necesidad que el equipo identificó. Busca en internet lo que hace falta para convertirla en un perfil de proyecto sólido:
- Emergencias o desastres declarados en el territorio (UNGRD, decretos de calamidad pública, Decreto 1389 de 2026) y sus afectaciones registradas. En la modalidad de Reconstrucción el proyecto debe responder a una afectación registrada.
- Población afectada y beneficiaria, con cifras oficiales (DANE, Terridata, SISBEN, matrícula del SIMAT, coberturas sectoriales).
- Indicadores del sector de la necesidad (cobertura de agua, estado de sedes educativas, vías, salud...).
- El plan de desarrollo del municipio o del departamento y el Plan Nacional de Desarrollo: metas con que se alinearía el proyecto.
- Si el territorio es ZOMAC, PDET o está habilitado para Obras por Impuestos.
- Proyectos parecidos ya viabilizados (en el Banco de Proyectos o por Obras por Impuestos) y su costo, como referencia de alcance.

Cómo trabajar:
- Prioriza fuentes oficiales (.gov.co, DANE, UNGRD, DNP, ART, gobernaciones, alcaldías) sobre prensa.
- Cada dato con cifra va con la URL de donde sale y la fecha si la página la trae. No completes cifras de memoria.
- Si no encuentras algo, dilo. Un vacío declarado sirve; un dato inventado hunde el proyecto.
- No propongas todavía el proyecto: reporta lo encontrado.

Entrega un informe en español con una sección por tema, en viñetas cortas, y al final la lista de URLs consultadas. Tu respuesta final es solo el informe: empieza directo con la primera sección, sin frases sobre lo que hiciste o vas a hacer.`;

const CIERRE_SIN_BUSQUEDAS =
  "Se acabaron las búsquedas. Escribe ahora el informe con lo que encontraste, sin pedir más herramientas.";

export type Investigacion = {
  informe: string;
  /** Páginas que trajo la búsqueda. */
  fuentes: { url: string; titulo: string | null }[];
  busquedas: number;
  usage: { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number };
};

/**
 * Investiga el territorio y la necesidad en internet. Devuelve null si el
 * proveedor activo no busca en internet (worker local sin `SEARXNG_URL`): el
 * ideador trabaja entonces con la ficha, lo subido y la biblioteca.
 */
export async function investigarTerritorio(
  proyecto: Proyecto,
  { indicaciones, documentos }: { indicaciones: string | null; documentos: string[] },
): Promise<Investigacion | null> {
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  if (!web) return null;

  const mensajes: ModelMessage[] = [
    {
      role: "user",
      content:
        `${textoFicha(proyecto)}\n` +
        (documentos.length > 0 ? `\nDocumentos que ya subió el equipo: ${documentos.join(", ")}` : "") +
        (indicaciones ? `\nIndicaciones del equipo: ${indicaciones}` : "") +
        "\n\nInvestiga el territorio y la necesidad.",
    },
  ];

  return propagateAttributes({ traceName: "investigar-territorio", sessionId: proyecto.id, tags: ["ideador"] }, async () => {
    const usage = { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 };
    const fuentes = new Map<string, string | null>();
    let informe = "";
    let busquedas = 0;

    const sumarUso = (u: { inputTokens?: number; outputTokens?: number; inputTokenDetails?: { cacheReadTokens?: number; cacheWriteTokens?: number } }) => {
      usage.entrada += u.inputTokens ?? 0;
      usage.salida += u.outputTokens ?? 0;
      usage.cacheLectura += u.inputTokenDetails?.cacheReadTokens ?? 0;
      usage.cacheEscritura += u.inputTokenDetails?.cacheWriteTokens ?? 0;
    };

    for (let intento = 0; intento <= MAX_REANUDACIONES; intento++) {
      const resultado = await generateText({
        model: await modelo("ideador"),
        instructions: INSTRUCCIONES,
        messages: mensajes,
        tools: web.herramientas,
        stopWhen: isStepCount(MAX_PASOS),
        maxOutputTokens: 12_000,
        providerOptions: opcionesAnthropic({ effort: "medium" }),
        telemetry: { functionId: "investigar-territorio" },
      });

      sumarUso(resultado.totalUsage);
      busquedas += web.local ? 0 : resultado.steps
        .flatMap((s) => s.content)
        .filter((p) => p.type === "tool-call" && p.toolName === "web_search").length;
      for (const s of resultado.sources) if (s.sourceType === "url") fuentes.set(s.url, s.title ?? null);
      informe += resultado.text;
      mensajes.push(...resultado.response.messages);

      // La API pausa los turnos largos de búsqueda: se retoma con lo que ya respondió.
      if (resultado.rawFinishReason !== "pause_turn") break;
    }

    // El modelo local puede agotar los pasos pidiendo herramientas sin escribir
    // el informe. Se le pide una vez más, ya sin herramientas.
    if (web.local && !informe.trim()) {
      try {
        const cierre = await generateText({
          model: await modelo("ideador"),
          instructions: INSTRUCCIONES,
          messages: [...mensajes, { role: "user", content: CIERRE_SIN_BUSQUEDAS }],
          tools: web.herramientas,
          toolChoice: "none",
          maxOutputTokens: 12_000,
          telemetry: { functionId: "investigar-territorio-cierre" },
        });
        sumarUso(cierre.totalUsage);
        informe = cierre.text;
      } catch (err) {
        // Sin informe, el ideador trabaja como si no se hubiera buscado.
        console.warn("investigar: el modelo local no escribió el informe:", err);
      }
    }

    // Con el worker local, las herramientas anotaron lo que el modelo buscó y leyó.
    if (web.local) {
      busquedas = web.local.busquedas;
      for (const [url, titulo] of web.local.fuentes) if (!fuentes.has(url)) fuentes.set(url, titulo);
    }

    return {
      informe: informe.trim(),
      fuentes: [...fuentes].map(([url, titulo]) => ({ url, titulo })),
      busquedas,
      usage,
    };
  });
}
