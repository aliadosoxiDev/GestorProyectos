import "server-only";
import { db } from "@/db";
import { avancesIdeacion, type PosicionesIdea } from "@/db/schema";

export async function guardarAvance(ideacionId: string, clave: string, posiciones: PosicionesIdea | null) {
  await db.insert(avancesIdeacion).values({ ideacionId, clave, posiciones })
    .onConflictDoUpdate({ target: [avancesIdeacion.ideacionId, avancesIdeacion.clave], set: { posiciones } });
}
