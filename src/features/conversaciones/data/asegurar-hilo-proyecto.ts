import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, type FaseHilo } from "@/db/schema";
import { principalDelProyecto } from "@/features/conversaciones/hilos";
import { asegurarHiloPrincipal } from "./asegurar-hilo-principal";

/** El hilo principal del proyecto, sea cual sea la etapa en que se abrió. Si no hay ninguno, abre el de `fase`. */
export async function asegurarHiloProyecto(datos: { proyectoId: string; fase: FaseHilo; creadoPor: string | null }) {
  const principales = await db.select().from(hilos).where(and(eq(hilos.proyectoId, datos.proyectoId), eq(hilos.principal, true)));
  return principalDelProyecto(principales) ?? asegurarHiloPrincipal(datos);
}
