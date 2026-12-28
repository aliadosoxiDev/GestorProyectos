import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, presupuestos, proyectos } from "@/db/schema";
import { modalidadCertificados } from "./modalidad-certificados";

/** La huella solo incluye los datos que se entregan a Hugo, sin fechas de edición. */
export async function contextoCertificados(proyectoId: string) {
  const [proyecto, idea, presupuesto] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    db.query.ideaciones.findFirst({
      where: and(eq(ideaciones.proyectoId, proyectoId), eq(ideaciones.estado, "aprobada"), isNotNull(ideaciones.perfil)),
      orderBy: [desc(ideaciones.createdAt)],
      columns: { perfil: true },
    }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId) }),
  ]);
  if (!proyecto) return null;
  proyecto.modalidad = await modalidadCertificados(proyecto);
  const perfil = idea?.perfil ?? null;
  const huellaInterna = createHash("sha256").update(JSON.stringify([
    // Los dos códigos van juntos: pasar uno del campo del BPIN al del ID MGA no cambia lo que lee Hugo ni invalida el paquete.
    { ...proyecto, bpin: [proyecto.bpin, proyecto.idMga].filter(Boolean).join(" ") || null, idMga: undefined, updatedAt: undefined, color: undefined }, perfil, presupuesto?.presupuesto, presupuesto?.cronograma,
  ])).digest("hex");
  return { proyecto, idea: perfil, presupuesto: presupuesto ?? null, huellaInterna };
}
