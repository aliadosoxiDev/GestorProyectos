import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, presupuestos, proyectos } from "@/db/schema";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import type { Cobertura } from "../domain/alcance-anexo";
import { modalidadCertificados } from "./modalidad-certificados";

/** La huella solo incluye los datos que se entregan a Hugo, sin fechas de edición. */
export async function contextoCertificados(proyectoId: string) {
  const [proyecto, idea, presupuesto, vigente] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
    obtenerAlcance(proyectoId),
  ]);
  if (!proyecto) return null;
  proyecto.modalidad = await modalidadCertificados(proyecto);
  const cobertura: Cobertura = { municipios: proyecto.municipios, alcance: vigente?.activos ?? [] };
  const perfil = idea?.perfil ?? null;
  const huellaInterna = createHash("sha256").update(JSON.stringify([
    // Los dos códigos van juntos: pasar uno del campo del BPIN al del ID MGA no cambia lo que lee Hugo ni invalida el paquete.
    { ...proyecto, bpin: [proyecto.bpin, proyecto.idMga].filter(Boolean).join(" ") || null, idMga: undefined, updatedAt: undefined, color: undefined }, perfil, presupuesto?.presupuesto, presupuesto?.cronograma,
    // Solo si hay alcance: así no se invalidan los paquetes de antes. El concepto y el soporte salen del libro.
    ...(cobertura.alcance.length > 0 ? [cobertura.alcance.map((a) => [a.codigo, a.municipio, a.componentes.map((c) => [c.nombre, c.cantidad])])] : []),
  ])).digest("hex");
  return { proyecto, idea: perfil, presupuesto: presupuesto ?? null, cobertura, huellaInterna };
}
