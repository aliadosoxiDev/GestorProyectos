import "server-only";
import type { Proyecto } from "@/db/schema";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { listarFormatos } from "../data/listar-formatos";
import { formatosArrancando } from "../domain/estados";
import { vistaFormatos } from "../domain/vista";
import { planFormatos } from "./plan-formatos";

/** Los formatos del proyecto como se muestran: los llenados, los que siguen, los que ya trajo el equipo y si Hugo está por arrancar. */
export async function obtenerVistaFormatos(proyecto: Proyecto) {
  const [filas, idea] = await Promise.all([listarFormatos(proyecto.id), obtenerIdeaAprobada(proyecto.id)]);
  if (!idea?.perfil) return { ideaAprobada: false, formatos: filas, diferidos: [], enExpediente: [], porLlenar: false, arrancando: false };
  const vista = vistaFormatos(filas, await planFormatos(proyecto, idea.perfil));
  return { ideaAprobada: true, ...vista, arrancando: vista.porLlenar && formatosArrancando(idea, filas) };
}
