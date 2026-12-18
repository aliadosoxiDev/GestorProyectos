import type { Certificado } from "@/db/schema";

/** Más que esto sin avanzar es una redacción que se cayó (p. ej. Inngest no estaba corriendo): se puede volver a lanzar. */
const VIGENCIA_MS = 30 * 60_000;

/** Si Hugo sigue redactando alguno de los certificados. */
export function certificadosEnProceso(certificados: Pick<Certificado, "estado" | "updatedAt">[], ahora = Date.now()) {
  return certificados.some((c) => (c.estado === "pendiente" || c.estado === "redactando") && ahora - c.updatedAt.getTime() < VIGENCIA_MS);
}
