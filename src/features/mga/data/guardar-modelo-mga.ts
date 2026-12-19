import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga, type FuentesModeloMga, type ModeloMga } from "@/db/schema";
import { revisarReferencias } from "../domain/referencias";
import { modeloMgaSchema } from "../schemas";

type Guardado = {
  proyectoId: string;
  modelo: ModeloMga;
  fuentes: FuentesModeloMga;
  /** La versión que se leyó antes de cambiarlo. 0 si todavía no había. */
  version: number;
  /** Quién lo cambió. Null cuando lo deja el armado o Hugo, que no cambian el último editor. */
  actualizadoPor: string | null;
};

/**
 * Guarda el modelo si nadie lo cambió desde que se leyó. Antes lo valida con
 * su esquema y con `revisarReferencias`: un modelo con un id colgando no se
 * guarda y lanza el error con los problemas. Devuelve la versión nueva, o
 * `guardado: false` si alguien guardó en el medio y hay que volver a leer.
 */
export async function guardarModeloMga({ proyectoId, modelo, fuentes, version, actualizadoPor }: Guardado) {
  const valido = modeloMgaSchema.parse(modelo);
  const problemas = revisarReferencias(valido);
  if (problemas.length > 0) throw new Error(`El modelo MGA tiene referencias rotas: ${problemas.join(" ")}`);

  const cambios = { modelo: valido, fuentes, ...(actualizadoPor ? { actualizadoPor } : {}) };
  const [actualizado] = await db
    .update(modelosMga)
    .set({ ...cambios, version: sql`${modelosMga.version} + 1` })
    .where(and(eq(modelosMga.proyectoId, proyectoId), eq(modelosMga.version, version)))
    .returning({ version: modelosMga.version });
  if (actualizado) return { guardado: true as const, version: actualizado.version };
  if (version !== 0) return { guardado: false as const };

  // Es el primero del proyecto. Si otro lo creó en el medio, choca con el índice único y no se guarda.
  const [creado] = await db
    .insert(modelosMga)
    .values({ proyectoId, ...cambios, version: 1 })
    .onConflictDoNothing({ target: modelosMga.proyectoId })
    .returning({ version: modelosMga.version });
  return creado ? { guardado: true as const, version: creado.version } : { guardado: false as const };
}
