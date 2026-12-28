import type { Certificado, PlanCertificados } from "@/db/schema";

/** Más que esto sin avanzar es una redacción que se cayó (p. ej. Inngest no estaba corriendo): se puede volver a lanzar. */
const VIGENCIA_MS = 30 * 60_000;

type ConEstado = Pick<Certificado, "estado" | "updatedAt">;

const enCurso = (c: ConEstado, ahora: number) => (c.estado === "pendiente" || c.estado === "redactando") && ahora - c.updatedAt.getTime() < VIGENCIA_MS;

/** Si Hugo sigue redactando alguno de los certificados. */
export function certificadosEnProceso(certificados: ConEstado[], ahora = Date.now()) {
  return certificados.some((c) => enCurso(c, ahora));
}

/** Si Hugo sigue con el paquete: preparando el plan o redactando algún documento que no se quitó. */
export function paqueteEnProceso(
  { plan, certificados }: { plan: Pick<PlanCertificados, "estado" | "updatedAt"> | null; certificados: (ConEstado & Pick<Certificado, "descartado">)[] },
  ahora = Date.now(),
) {
  return (plan !== null && enCurso(plan, ahora)) || certificadosEnProceso(certificados.filter((c) => !c.descartado), ahora);
}

/** Si al documento le falta redacción: nunca terminó, se detuvo, falló o su Word ya no está en el expediente. */
export function sinTerminar(c: Pick<Certificado, "estado"> & { documento: unknown }) {
  return c.estado !== "listo" || !c.documento;
}

/** Evita refrescar indefinidamente si la cola de revisión está detenida. */
export function revisionReciente(certificados: Pick<Certificado, "updatedAt">[], ahora = Date.now()) {
  return certificados.some(c => ahora - c.updatedAt.getTime() < VIGENCIA_MS);
}
