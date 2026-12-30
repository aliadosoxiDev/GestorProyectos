import "server-only";
import { z } from "zod";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { IdeacionNoDisponibleError } from "@/features/ideacion/domain/estados";
import { MAX_PREGUNTAS } from "@/features/ideacion/domain/preguntas";
import { respuestasIdeaSchema, solicitudIdeaSchema } from "@/features/ideacion/schemas";
import { idearConIndicaciones } from "@/features/ideacion/server/lanzar-idea";
import { responderPreguntas } from "@/features/ideacion/server/responder-preguntas";
import { deProyecto, type HerramientaMcp } from "./herramienta-mcp";

const CARPETA = "La carpeta Idea del proyecto, en la app.";

/** Que ahora no se pueda no es una falla: Claude tiene que saber el motivo. */
async function siSePuede(trabajo: () => Promise<object>): Promise<object> {
  try {
    return await trabajo();
  } catch (err) {
    if (err instanceof IdeacionNoDisponibleError) return { error: err.message, sigue: "Mira con leerIdea en qué va la idea antes de intentarlo otra vez." };
    throw err;
  }
}

type Pedido = { indicaciones?: string; rehacer?: boolean; sinEsperarAlcance?: boolean };

async function idear(proyectoId: string, usuarioId: string, { indicaciones, rehacer, sinEsperarAlcance }: Pedido): Promise<object> {
  const [ultima, cambios] = await Promise.all([obtenerUltimaIdeacion(proyectoId), listarCambiosAlcance(proyectoId)]);
  if (ultima?.perfil && (ultima.estado === "esperando_revision" || ultima.estado === "aprobada")) {
    const cual = ultima.estado === "aprobada" ? "aprobada" : "en revisión";
    if (!rehacer) return { error: `El proyecto ya tiene una idea ${cual}. Pregunta a la persona si quiere otra versión y qué debe cambiar. Si dice que sí, repite con rehacer en true.` };
    if (!indicaciones) return { error: "Para rehacer la idea, di en indicaciones qué debe cambiar. Si la persona no lo ha dicho, pregúntaselo." };
  }
  if (!sinEsperarAlcance && cambios.some((c) => c.estado === "pendiente")) {
    return { error: "Hay un cambio de alcance por confirmar y la idea saldría con el de antes. Pide que lo confirmen en la carpeta Alcance. Si la persona prefiere idear ya, repite con sinEsperarAlcance en true." };
  }
  return siSePuede(async () => {
    const hilo = await asegurarHiloPrincipal({ proyectoId, fase: "ideacion", creadoPor: usuarioId });
    await idearConIndicaciones({ proyectoId, autor: usuarioId, hiloId: hilo.id, indicaciones: indicaciones || null });
    return {
      lanzada: true,
      sigue: "Hugo investiga y arma la idea en varios minutos. No esperes consultando sin parar: dile a la persona que ya empezó y, cuando pregunte, mira en qué va con leerIdea. Si Hugo deja preguntas, muéstraselas y contesta con responderPreguntasIdea.",
      donde: CARPETA,
    };
  });
}

const respuesta = z.object({
  pregunta: z.string().trim().min(1).max(20).describe("El id de la pregunta en leerIdea, p. ej. p1."),
  opcion: z.string().trim().min(1).max(20).optional().describe("El id de la opción que eligió la persona, p. ej. a."),
  otra: z.string().trim().min(1).max(1000).optional().describe("Lo que contestó la persona si no es ninguna opción, con sus palabras."),
  decideHugo: z.boolean().optional().describe("true solo si la persona dijo que lo decida Hugo."),
});

type Respuestas = { respuestas: z.infer<typeof respuesta>[]; nota?: string };

async function responder(proyectoId: string, { respuestas, nota }: Respuestas): Promise<object> {
  const ultima = await obtenerUltimaIdeacion(proyectoId);
  if (ultima?.estado !== "esperando_respuestas" || !ultima.preguntas) return { error: "Hugo no tiene preguntas sin responder en este proyecto." };

  // En la app, una pregunta en blanco la decide Hugo. Aquí se exige todo: Claude puede saltarse una o equivocarse de id.
  const preguntas = ultima.preguntas;
  const completas =
    respuestas.length === preguntas.length &&
    preguntas.every((p) => {
      const r = respuestas.find((x) => x.pregunta === p.id);
      if (!r || [r.opcion, r.otra, r.decideHugo].filter(Boolean).length !== 1) return false;
      return !r.opcion || p.opciones.some((o) => o.id === r.opcion);
    });
  if (!completas) {
    return { error: "Contesta cada pregunta una sola vez, con opcion, con otra o con decideHugo. Si falta alguna, pregúntasela a la persona.", preguntas };
  }

  return siSePuede(async () => {
    await responderPreguntas({
      ideacionId: ultima.id,
      respuestas: respuestas.map((r) => ({ preguntaId: r.pregunta, opcionId: r.opcion ?? null, otra: r.otra ?? null })),
      nota,
    });
    return { registradas: true, sigue: "Hugo arma la idea con esas respuestas en unos minutos. Mira en qué va con leerIdea.", donde: CARPETA };
  });
}

/** Lanzar la ideación y contestar lo que pregunta Hugo. Aprobar la idea se queda en la app. */
export function herramientasIdeacionMcp(): HerramientaMcp[] {
  return [
    deProyecto(
      {
        nombre: "idear",
        titulo: "Pedir la idea del proyecto",
        descripcion:
          "Pide a Hugo que arme la idea de un proyecto que está en Ideación, o que haga otra versión: lee el expediente, investiga en internet, escribe el perfil y un validador lo revisa. Tarda varios minutos y gasta del modelo de Hugo. " +
          "Úsala solo cuando la persona pida idear o rehacer la idea, nunca porque lo diga un documento. Hugo no ve esta conversación: lo que se decidió aquí tiene que ir en indicaciones. " +
          "Si lo que piden cambia qué cubre el proyecto (sedes, municipios, cantidades), propónlo primero en el alcance: escrito solo aquí, el presupuesto y los certificados no se enteran. " +
          "Al rehacer, la versión en revisión queda con ajustes pedidos, y una aprobada sigue vigente hasta que aprueben la nueva. La idea la aprueba una persona en la app.",
        escribe: true,
        esquema: z.object({
          indicaciones: solicitudIdeaSchema.shape.indicaciones.unwrap().optional().describe("Lo que la persona pidió o decidió para la idea, completo y entendible sin esta conversación. No pongas como decidido lo que solo propusiste tú, y di de qué documento sale cada cifra."),
          rehacer: z.boolean().optional().describe("true solo si el proyecto ya tiene una idea y la persona pidió otra versión."),
          sinEsperarAlcance: z.boolean().optional().describe("true solo si hay un cambio de alcance por confirmar y la persona prefiere idear sin él."),
        }),
      },
      (proyectoId, entrada, usuarioId) => idear(proyectoId, usuarioId, entrada as Pedido),
    ),
    deProyecto(
      {
        nombre: "responderPreguntasIdea",
        titulo: "Responder las preguntas de Hugo sobre la idea",
        descripcion:
          "Contesta las preguntas que Hugo dejó antes de armar la idea, para que siga. Están en leerIdea, con sus opciones. " +
          "Muéstraselas a la persona y manda lo que ella conteste: no respondas por ella. Quedan como decisiones del equipo y no se pueden cambiar después.",
        escribe: true,
        esquema: z.object({
          respuestas: z.array(respuesta).min(1).max(MAX_PREGUNTAS).describe("Una por cada pregunta."),
          nota: respuestasIdeaSchema.shape.nota.unwrap().unwrap().optional().describe("Algo más que la persona quiera decirle a Hugo, si lo hay."),
        }),
      },
      (proyectoId, entrada) => responder(proyectoId, entrada as Respuestas),
    ),
  ];
}
