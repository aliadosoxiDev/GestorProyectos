import "server-only";
import type { z } from "zod";
import { inngest } from "@/inngest/client";
import { ideacionRespondida } from "@/inngest/events";
import { obtenerIdeacion } from "../data/obtener-ideacion";
import { registrarRespuestasIdea } from "../data/registrar-respuestas-idea";
import { IdeacionNoDisponibleError } from "../domain/estados";
import { conNota, resolverRespuestas } from "../domain/preguntas";
import type { respuestasIdeaSchema } from "../schemas";

/** Registra lo que contestó el equipo y despierta a Hugo para que arme el perfil. */
export async function responderPreguntas(datos: z.output<typeof respuestasIdeaSchema>): Promise<void> {
  const ideacion = await obtenerIdeacion(datos.ideacionId);
  if (!ideacion?.preguntas) throw new IdeacionNoDisponibleError("Hugo no tiene preguntas en esta ideación");

  const registrada = await registrarRespuestasIdea({
    ideacionId: ideacion.id,
    respuestas: conNota(resolverRespuestas(ideacion.preguntas, datos.respuestas), datos.nota),
  });
  if (!registrada) throw new IdeacionNoDisponibleError("Las preguntas ya no están esperando respuesta");

  await inngest.send(ideacionRespondida.create({ ideacionId: ideacion.id, modelo: datos.modelo, esfuerzo: datos.esfuerzo }));
}
