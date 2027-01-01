import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { alcances, documentos, modelosMga, presupuestos, proyectos } from "@/db/schema";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import type { CambioDeClaude } from "./guardar-cambio";

export type Vigencia = { revision?: number; versiones: string[] };

/** La edición y su comprobación deben usar la misma transacción. */
export function comprobarVersion(
  id: string,
  pieza: "modelo" | "presupuesto",
  version: number,
  { revision, versiones }: Vigencia,
): NonNullable<CambioDeClaude["comprobar"]> {
  return async (tx) => {
    const [proyecto] = await tx.select({ estado: proyectos.estado }).from(proyectos).where(eq(proyectos.id, id)).for("share");
    if (!proyecto || !modeloEditableEn(proyecto.estado)) return false;
    if (revision !== undefined) {
      const [alcance] = await tx.select({ revision: alcances.revision }).from(alcances).where(eq(alcances.proyectoId, id)).for("share");
      if ((alcance?.revision ?? 0) !== revision) return false;
    }
    if (versiones.length) {
      const vigentes = await tx
        .select({ id: documentos.id })
        .from(documentos)
        .where(and(eq(documentos.proyectoId, id), isNull(documentos.eliminadoEn), inArray(documentos.versionActualId, versiones)))
        .for("share");
      if (vigentes.length !== new Set(versiones).size) return false;
    }
    const [p] = await tx
      .select({ version: presupuestos.version, estado: presupuestos.estado })
      .from(presupuestos)
      .where(eq(presupuestos.proyectoId, id))
      .for("update");
    if (p?.estado === "armando") return false;
    if (pieza === "presupuesto") return (p?.version ?? 0) === version;
    const [m] = await tx.select({ version: modelosMga.version }).from(modelosMga).where(eq(modelosMga.proyectoId, id)).for("update");
    return m?.version === version;
  };
}
