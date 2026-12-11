import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { Output, streamText, type ModelMessage } from "ai";
import type { MensajeIdea, PerfilIdea, Proyecto, RespuestaIdea, ValidacionIdea } from "@/db/schema";
import type { Esfuerzo } from "@/features/chat/schemas";
import { CACHE, opcionesAnthropic } from "@/lib/ai/models";
import { textoHistoria, type VersionAnterior } from "../conversacion";
import { textoDecisiones } from "../preguntas";
import { respuestaHiloSchema, type EleccionModelo, type RespuestaHilo } from "../schemas";
import { modeloElegido } from "./modelo-elegido";
import { textoFicha } from "./ficha";

const INSTRUCCIONES = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Ya propusiste el perfil de la idea de un proyecto y un validador lo revisó. El equipo te escribe sobre esa idea. Decide qué hacer con cada mensaje:

- "respuesta": el equipo pregunta, opina, pide que expliques algo o duda. Contesta en "texto" con lo que dice el perfil, el dictamen, la investigación y la ficha. No inventes datos: si algo no está, dilo.
- "ajuste": el equipo pide un cambio concreto a la idea, aunque lo escriba como pregunta ("¿podemos enfocar el objetivo en las sedes rurales?") o elija una de las opciones que le diste antes. En "ajuste" escribe la instrucción para el agente que rehace el perfil: completa, concreta y entendible sin leer la conversación. En "texto", una o dos frases que confirmen qué vas a cambiar.
- Si pide un cambio pero no dice cuál ("¿podemos cambiar el objetivo general?"), es "respuesta": explica qué implica y propón de 2 a 3 versiones concretas para que elija. No lances un ajuste a ciegas.

Escribe en español de Colombia, breve y directo, como un colega. Puedes usar Markdown sencillo (negritas y listas). "ajuste" es null cuando el tipo es "respuesta".`;

/** Cada cuánto se publica el texto parcial de Hugo. */
const INTERVALO_MS = 150;

/**
 * Tope de salida según el esfuerzo: en Claude el razonamiento cuenta dentro
 * del tope, y con esfuerzo alto 4000 tokens cortan la respuesta a medias.
 */
const MAX_SALIDA: Record<Esfuerzo, number> = {
  low: 4_000,
  medium: 8_000,
  high: 16_000,
  xhigh: 32_000,
  max: 32_000,
};

/** Contesta el último mensaje del equipo sobre una idea ya propuesta, o lo convierte en un ajuste. */
export async function responderEnHilo({
  proyecto,
  perfil,
  validacion,
  investigacion,
  respuestas,
  conversacion,
  anteriores,
  alEscribir,
  eleccion,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  validacion: ValidacionIdea | null;
  investigacion: string | null;
  respuestas: RespuestaIdea[];
  conversacion: MensajeIdea[];
  /** Versiones de las que viene la idea, de la más antigua a la más reciente. */
  anteriores: VersionAnterior[];
  /** Recibe el texto de la respuesta a medida que Hugo lo escribe (acumulado). */
  alEscribir?: (texto: string) => Promise<void>;
  /** Modelo y esfuerzo que eligió el equipo. Sin elección, el del asistente con esfuerzo bajo. */
  eleccion?: EleccionModelo;
}): Promise<RespuestaHilo> {
  const elegido = await modeloElegido("asistente", eleccion, "low");
  const contexto = [
    textoFicha(proyecto),
    textoDecisiones(respuestas),
    `=== PERFIL DE LA IDEA QUE PROPUSISTE ===\n${JSON.stringify(perfil, null, 2)}`,
    validacion ? `=== DICTAMEN DEL VALIDADOR ===\n${JSON.stringify(validacion, null, 2)}` : "",
    investigacion ? `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion}` : "",
    textoHistoria(anteriores),
  ]
    .filter(Boolean)
    .join("\n\n");

  // Dos puntos de caché: el contexto (igual en todos los turnos) y el último
  // mensaje, para que el turno siguiente lea del caché toda la conversación previa.
  const mensajes: ModelMessage[] = [
    { role: "user", content: `${contexto}\n\nEl equipo te va a escribir sobre esta idea.`, providerOptions: CACHE },
    { role: "assistant", content: "Listo, tengo la idea a la mano." },
    ...conversacion.map(
      (m): ModelMessage => (m.de === "equipo" ? { role: "user", content: m.texto } : { role: "assistant", content: m.texto }),
    ),
  ];
  const ultimo = mensajes.at(-1);
  if (ultimo && mensajes.length > 2) ultimo.providerOptions = CACHE;

  return propagateAttributes({ traceName: "conversar-idea", sessionId: proyecto.id, tags: ["ideador"] }, async () => {
    let fallo: unknown = null;
    const resultado = streamText({
      model: elegido.modelo,
      instructions: INSTRUCCIONES,
      messages: mensajes,
      output: Output.object({ schema: respuestaHiloSchema }),
      maxOutputTokens: MAX_SALIDA[elegido.esfuerzo],
      reasoning: elegido.esfuerzo,
      providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
      telemetry: { functionId: "conversar-idea" },
      onError: ({ error }) => {
        fallo = error;
      },
    });

    // Publica el texto a medida que crece, sin saturar el canal: como mucho cada INTERVALO_MS.
    let publicado = "";
    let ultimaVez = 0;
    for await (const parcial of resultado.partialOutputStream) {
      const texto = parcial?.texto;
      if (!alEscribir || !texto || texto === publicado || Date.now() - ultimaVez < INTERVALO_MS) continue;
      publicado = texto;
      ultimaVez = Date.now();
      await alEscribir(texto);
    }
    if (fallo) throw fallo;

    const finishReason = await resultado.finishReason;
    if (finishReason !== "stop") {
      throw new Error(`La respuesta en el hilo terminó con finishReason=${finishReason}`);
    }
    const salida = await resultado.output;
    if (alEscribir && salida.texto !== publicado) await alEscribir(salida.texto);
    const { tipo, texto, ajuste } = salida;
    // Un ajuste sin instrucción no sirve para rehacer el perfil: queda como respuesta.
    return tipo === "ajuste" && ajuste?.trim() ? { tipo, texto, ajuste: ajuste.trim() } : { tipo: "respuesta" as const, texto, ajuste: null };
  });
}
