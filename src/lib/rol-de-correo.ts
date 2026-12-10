import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { accesos, type RolAcceso } from "@/db/schema";

/** Rol del correo en la tabla `accesos`, o null si no está. */
export async function obtenerRolDeCorreo(correo: string): Promise<RolAcceso | null> {
  const fila = await db.query.accesos.findFirst({
    columns: { rol: true },
    where: eq(accesos.correo, correo.trim().toLowerCase()),
  });
  return fila?.rol ?? null;
}
