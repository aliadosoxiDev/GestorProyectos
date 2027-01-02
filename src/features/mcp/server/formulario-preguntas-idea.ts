import "server-only";
import { acceptedContent, inputRequired, inputResponse, type ElicitRequestFormParams, type RequestStateCodec, type ServerContext } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { PreguntaIdea } from "@/db/schema";
import { env } from "@/env";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { IdeacionNoDisponibleError } from "@/features/ideacion/domain/estados";
import { responderPreguntas } from "@/features/ideacion/server/responder-preguntas";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { clienteAdmiteFormularios, crearCodecEstado, huellaTexto, MAX_MENSAJE_FORMULARIO, unaLinea, type EstadoConfirmacion } from "./confirmacion-elicitation";
import { deProyecto, type HerramientaMcp } from "./herramienta-mcp";

const CLAVE = "preguntas";
const OTRA = "otra";
const DECIDE_HUGO = "hugo";
const MAX_OTRA = 1000;
const MAX_NOTA = 3000;
const campoOtra = (id: string) => `${id}_otra`;

const OTRO_CAMINO = "La persona puede contestar en la app, o decirte en el chat qué responde a cada una para mandarlo con responderPreguntasIdea. No contestes por ella.";

const contenidoSchema = z.record(z.string(), z.unknown());

function mensajeDe(preguntas: PreguntaIdea[]): string {
  return [
    "Hugo necesita estas respuestas para armar la idea. Después de enviarlas no se pueden cambiar.",
    // Cada pregunta ya es el título de su campo. Aquí va solo el porqué, legible aunque claude.ai quite los saltos de línea.
    ...preguntas.flatMap((p, i) => (p.porQue ? [`Por qué pregunta la ${i + 1}: ${unaLinea(p.porQue).replace(/\.*$/, "")}.`] : [])),
  ].join("\n");
}

/** Ninguna viene marcada: una opción puesta de antemano se enviaría sin leerla. */
function formularioDe(preguntas: PreguntaIdea[]): ElicitRequestFormParams["requestedSchema"] {
  return {
    type: "object",
    properties: {
      ...Object.fromEntries(
        preguntas.flatMap((p, i) => [
          [p.id, {
            type: "string" as const, title: `${i + 1}. ${unaLinea(p.pregunta)}`,
            oneOf: [
              ...p.opciones.map((o) => ({ const: o.id, title: unaLinea(o.texto) })),
              { const: OTRA, title: "Otra respuesta, la escribo abajo" },
              { const: DECIDE_HUGO, title: "Que lo decida Hugo" },
            ],
          }],
          [campoOtra(p.id), { type: "string" as const, title: `Otra respuesta a la ${i + 1}`, description: "Solo si elegiste escribir otra respuesta.", maxLength: MAX_OTRA }],
        ]),
      ),
      nota: { type: "string", title: "Algo más para Hugo", description: "Opcional.", maxLength: MAX_NOTA },
    },
    required: preguntas.map((p) => p.id),
  };
}

type Leidas = { respuestas: { preguntaId: string; opcionId: string | null; otra: string | null }[]; nota: string | null } | { problemas: string[] };

/** Lo que llegó del formulario. Una respuesta a medias no se adivina: se devuelve y no se guarda ninguna. */
export function leerFormulario(preguntas: PreguntaIdea[], contenido: Record<string, unknown>): Leidas {
  const texto = (clave: string) => (typeof contenido[clave] === "string" ? contenido[clave].trim() : "");
  const problemas: string[] = [];
  const respuestas = preguntas.map((p, i) => {
    const elegida = texto(p.id);
    const otra = texto(campoOtra(p.id));
    if (elegida !== OTRA && elegida !== DECIDE_HUGO && !p.opciones.some((o) => o.id === elegida)) problemas.push(`La ${i + 1} quedó sin contestar.`);
    else if (elegida === OTRA && !otra) problemas.push(`En la ${i + 1} eligió otra respuesta y no la escribió.`);
    else if (elegida !== OTRA && otra) problemas.push(`En la ${i + 1} eligió una opción y además escribió otra respuesta.`);
    if (otra.length > MAX_OTRA) problemas.push(`La respuesta escrita en la ${i + 1} pasa de ${MAX_OTRA} caracteres.`);
    return { preguntaId: p.id, opcionId: elegida === OTRA || elegida === DECIDE_HUGO ? null : elegida, otra: elegida === OTRA ? otra : null };
  });
  const nota = texto("nota");
  if (nota.length > MAX_NOTA) problemas.push(`La nota pasa de ${MAX_NOTA} caracteres.`);
  return problemas.length > 0 ? { problemas } : { respuestas, nota: nota || null };
}

async function preguntar(proyectoId: string, usuarioId: string, ctx: ServerContext | undefined, origen: string, codec: RequestStateCodec<EstadoConfirmacion>) {
  const enlace = `${origen}${rutaEscritorio(proyectoId, "idea")}`;
  const sinGuardar = (motivo: string) => ({ registradas: false, motivo, sigue: OTRO_CAMINO, enlace });
  if (!clienteAdmiteFormularios(ctx)) return sinGuardar("Este cliente no admite formularios en el chat.");

  const ultima = await obtenerUltimaIdeacion(proyectoId);
  const respuesta = inputResponse(ctx?.mcpReq?.inputResponses, CLAVE);
  if (ultima?.estado !== "esperando_respuestas" || !ultima.preguntas?.length) {
    return { registradas: false, error: "Hugo no tiene preguntas sin responder en este proyecto. Puede que alguien ya las contestara: míralo con leerIdea.", enlace };
  }
  const { preguntas } = ultima;
  const huella = huellaTexto(JSON.stringify(preguntas));

  if (respuesta.kind === "missing") {
    const message = mensajeDe(preguntas);
    if (message.length > MAX_MENSAJE_FORMULARIO) return sinGuardar("Las preguntas no caben completas en el formulario.");
    return inputRequired({
      inputRequests: { [CLAVE]: inputRequired.elicit({ message, requestedSchema: formularioDe(preguntas) }) },
      requestState: await codec.mint({ tipo: "preguntas", usuarioId, proyectoId, propuestaId: ultima.id, version: huella }, ctx),
    });
  }

  if (respuesta.kind !== "elicit" || respuesta.action !== "accept") return sinGuardar("La persona cerró el formulario o no alcanzó a contestarlo. No se guardó nada.");
  const estado = ctx?.mcpReq?.requestState<EstadoConfirmacion>();
  if (!estado || estado.tipo !== "preguntas" || estado.usuarioId !== usuarioId || estado.proyectoId !== proyectoId || estado.propuestaId !== ultima.id || estado.version !== huella) {
    return { registradas: false, error: "Esas respuestas son de otras preguntas. No se guardó nada. Abre el formulario otra vez.", enlace };
  }
  const leidas = leerFormulario(preguntas, acceptedContent(ctx?.mcpReq?.inputResponses, CLAVE, contenidoSchema) ?? {});
  if ("problemas" in leidas) {
    return { registradas: false, error: "No se guardó ninguna respuesta porque el formulario quedó a medias. Cuéntale a la persona qué faltó y ábrelo otra vez si quiere.", problemas: leidas.problemas, enlace };
  }
  try {
    await responderPreguntas({ ideacionId: ultima.id, respuestas: leidas.respuestas, nota: leidas.nota });
  } catch (err) {
    if (err instanceof IdeacionNoDisponibleError) return { registradas: false, error: err.message, enlace };
    throw err;
  }
  return { registradas: true, sigue: "Hugo arma la idea con esas respuestas en unos minutos. Mira en qué va con leerIdea cuando la persona pregunte.", enlace };
}

/** Las preguntas de Hugo sobre la idea, contestadas por la persona sin que el modelo las transcriba. */
export function herramientasPreguntasIdeaMcp(origen = "", codec?: RequestStateCodec<EstadoConfirmacion>): HerramientaMcp[] {
  if (!env.mcpFormularios) return [];
  const estadoCodec = codec ?? crearCodecEstado();
  return [
    deProyecto(
      {
        nombre: "abrirPreguntasIdea",
        titulo: "Contestar las preguntas de Hugo",
        descripcion:
          "Abre en el chat un formulario con las preguntas que Hugo dejó antes de armar la idea, para que la persona las conteste ella misma. Úsala antes que responderPreguntasIdea, cuando la persona diga que puede contestarlas ya: el formulario se cierra en poco más de un minuto. " +
          "Muéstrale primero las preguntas, que están en leerIdea. Si no se puede abrir, no guarda nada y dice cómo seguir.",
        escribe: true,
        esquema: z.object({}),
      },
      (proyectoId, _entrada, usuarioId, ctx) => preguntar(proyectoId, usuarioId, ctx, origen, estadoCodec),
    ),
  ];
}
