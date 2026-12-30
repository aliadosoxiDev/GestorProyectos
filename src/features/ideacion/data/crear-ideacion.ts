import "server-only";
import { db } from "@/db";
import { ideaciones, type NuevaIdeacion, type OrigenIdeacion, type RespuestaIdea } from "@/db/schema";

/** `respuestas` son las decisiones que hereda de la idea en que se basa. */
export async function crearIdeacion(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: string | null;
  respuestas: RespuestaIdea[];
  /** Por defecto, un pedido del equipo. */
  origen?: OrigenIdeacion;
  /** El hilo donde se lanzó: ahí se ve la corrida. Sin hilo, se ve en el principal. */
  hiloId?: string | null;
  /** Un perfil que llega escrito: entra directo a la revisión del validador. */
  entregada?: Required<Pick<NuevaIdeacion, "perfil" | "modelo" | "investigacion" | "calculos" | "traza">>;
}) {
  const { entregada, ...datos } = valores;
  const [ideacion] = await db
    .insert(ideaciones)
    .values({ ...datos, ...(entregada && { ...entregada, estado: "validando" as const, rondas: 1 }) })
    .returning({ id: ideaciones.id });
  return ideacion;
}
