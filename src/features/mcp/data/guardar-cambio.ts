import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type EdicionFase, type FaseHilo } from "@/db/schema";
import { cambiarEnSitio } from "@/features/agentes/data/cambiar-en-sitio";
import { esperaRespuesta } from "@/features/agentes/mensajes";
import { idDeContenido } from "./id-de-contenido";

export type CambioDeClaude = {
  proyectoId: string;
  /** Quien conectó Claude: queda como autor del mensaje del equipo. */
  usuarioId: string;
  fase: FaseHilo;
  ideacionId?: string | null;
  /** De qué es el chat, p. ej. `evaluacion:<id>`. Lo que una persona cambia de la misma pieza queda en un solo chat. */
  pieza: string;
  /** El título del chat, la primera vez. */
  chat: string;
  /** Lo que identifica la entrega: la herramienta, la versión que leyó Claude y su entrada. Repetirla no guarda nada. */
  entrega: readonly unknown[];
  equipo: string;
  hugo: string;
  /** Lo que cambia en su sitio. Se aplica todo o nada, y se deshace desde el mensaje. */
  edicion?: EdicionFase[];
  /** Con las filas bloqueadas, comprueba la versión y la etapa antes de aplicar la edición. */
  comprobar?: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<boolean>;
};

export type ResultadoCambio =
  /** Quedó guardado con su mensaje. */
  | "guardado"
  /** Esta misma entrega ya se había guardado. */
  | "ya_estaba"
  /** Ya se había guardado y el equipo la deshizo. */
  | "deshecho"
  /** Lo que iba a cambiar ya no está como se leyó, o ya no está en revisión. No se guardó nada. */
  | "cambio"
  /** Hugo está contestando: cambiarle lo que leyó haría que se pierda lo suyo. No se guardó nada. */
  | "hugo_contesta";

class NoSeGuarda extends Error {
  constructor(readonly resultado: "cambio" | "hugo_contesta") {
    super(resultado);
  }
}

type Identidad = Pick<CambioDeClaude, "proyectoId" | "usuarioId" | "entrega">;
const idDelMensaje = ({ proyectoId, usuarioId, entrega }: Identidad) => idDeContenido(["cambio", proyectoId, usuarioId, ...entrega]);

type Lector = Pick<typeof db, "select">;

async function buscarEntrega(lector: Lector, id: string): Promise<"ya_estaba" | "deshecho" | null> {
  const [previa] = await lector.select({ deshecha: sql<boolean>`${mensajesFase.datos} ? 'deshecha'` }).from(mensajesFase).where(eq(mensajesFase.id, id));
  if (!previa) return null;
  return previa.deshecha ? "deshecho" : "ya_estaba";
}

/**
 * Si esta misma entrega ya se guardó. Se mira antes de comparar la versión: en
 * un reintento, la versión que leyó Claude ya no es la vigente porque su
 * propio cambio la movió.
 */
export const entregaGuardada = (identidad: Identidad) => buscarEntrega(db, idDelMensaje(identidad));

/** Los hilos del proyecto donde el equipo escribió y Hugo todavía no contesta. */
async function hilosEsperando(lector: Pick<typeof db, "selectDistinctOn">, proyectoId: string): Promise<string[]> {
  const ultimos = await lector
    .selectDistinctOn([mensajesFase.hiloId], { hiloId: mensajesFase.hiloId, de: mensajesFase.de, en: mensajesFase.createdAt })
    .from(mensajesFase)
    .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
    .where(eq(hilos.proyectoId, proyectoId))
    .orderBy(mensajesFase.hiloId, desc(mensajesFase.createdAt), desc(mensajesFase.id));
  return ultimos.filter((u) => esperaRespuesta(u)).map((u) => u.hiloId);
}

/**
 * Guarda un cambio que se hizo en Claude como los de Hugo: un mensaje ya
 * contestado, con el antes y el después, que el equipo deshace con el mismo
 * botón. El cambio y su mensaje van en una transacción: no queda uno sin otro.
 *
 * Hugo es la vía principal. Mientras contesta en cualquier chat del proyecto no
 * se cambia nada, porque su respuesta traería cambios sobre lo que leyó antes y
 * los perdería. Un mensaje sin cambios solo espera si es en ese mismo chat.
 */
export async function guardarCambio(cambio: CambioDeClaude): Promise<{ resultado: ResultadoCambio; chat: string }> {
  const { proyectoId, usuarioId, fase, ideacionId = null, pieza, edicion = [] } = cambio;
  const hiloId = idDeContenido(["chat-de-claude", proyectoId, usuarioId, pieza]);
  const id = idDelMensaje(cambio);
  try {
    const resultado = await db.transaction(async (tx): Promise<ResultadoCambio> => {
      await tx.insert(hilos).values({ id: hiloId, proyectoId, fase, titulo: cambio.chat, creadoPor: usuarioId }).onConflictDoNothing({ target: hilos.id });
      // Con el hilo bloqueado, la segunda de dos entregas iguales ve el mensaje de la primera.
      await tx.select({ id: hilos.id }).from(hilos).where(eq(hilos.id, hiloId)).for("update");
      const previa = await buscarEntrega(tx, id);
      if (previa) return previa;

      const esperando = await hilosEsperando(tx, proyectoId);
      if (edicion.length > 0 ? esperando.length > 0 : esperando.includes(hiloId)) throw new NoSeGuarda("hugo_contesta");
      if (cambio.comprobar && !(await cambio.comprobar(tx))) throw new NoSeGuarda("cambio");
      for (const e of edicion) {
        const aplicada = await cambiarEnSitio(tx, e, "despues");
        // Del presupuesto se aplican solo las cifras que siguen igual: aquí, si falta una, no entra ninguna.
        const completa = aplicada && (e.tipo !== "presupuesto" || (aplicada.tipo === "presupuesto" && aplicada.cifras.length === e.cifras.length));
        if (!completa) throw new NoSeGuarda("cambio");
      }

      const pregunta = idDeContenido([id, "equipo"]);
      const ahora = Date.now();
      const comun = { hiloId, ideacionId };
      await tx.insert(mensajesFase).values([
        { ...comun, id: pregunta, de: "equipo", texto: cambio.equipo, autor: usuarioId, respondeA: null, datos: { etapa: fase }, createdAt: new Date(ahora) },
        { ...comun, id, de: "hugo", texto: cambio.hugo, autor: null, respondeA: pregunta, datos: { etapa: fase, ...(edicion.length > 0 && { edicion }) }, createdAt: new Date(ahora + 1) },
      ]);
      await tx.update(hilos).set({ updatedAt: new Date(ahora + 1) }).where(eq(hilos.id, hiloId));
      return "guardado";
    });
    return { resultado, chat: cambio.chat };
  } catch (err) {
    if (err instanceof NoSeGuarda) return { resultado: err.resultado, chat: cambio.chat };
    throw err;
  }
}
