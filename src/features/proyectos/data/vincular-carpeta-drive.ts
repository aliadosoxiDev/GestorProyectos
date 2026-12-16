import "server-only";
import {  } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive } from "@/db/schema";

/** Vincula la carpeta al proyecto. Null si el proyecto ya tiene una. */
export async function vincularCarpetaDrive(valores: { proyectoId: string; carpetaId: string; nombre: string; vinculadaPor: string }) {
  const [carpeta] = await db
    .insert(carpetasDrive)
    .values(valores)
    .onConflictDoNothing({ target: carpetasDrive.proyectoId })
    .returning({ id: carpetasDrive.id });
  return carpeta ?? null;
}
