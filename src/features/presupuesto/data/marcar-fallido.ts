import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";

/** Hugo no pudo armar el presupuesto: queda el error y lo que había antes sigue igual. */
export async function marcarFallido({ proyectoId, error }: { proyectoId: string; error: string }) {
  await db
    .update(presupuestos)
    .set({ estado: "fallido", error, finalizadoEn: new Date() })
    .where(eq(presupuestos.proyectoId, proyectoId));
}
