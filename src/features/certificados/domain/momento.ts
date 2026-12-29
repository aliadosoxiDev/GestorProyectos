import type { Certificado, FichaMaestra, PendienteCertificado, PlanCertificados } from "@/db/schema";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { esperaAClaude } from "./entrega";
import { paqueteEnProceso, sinTerminar } from "./estados";
import { porResolver } from "./pendientes";
import { etapaPropuesta } from "./preparar";

/** En qué va el paquete, de lo que manda primero a lo último. De aquí sale la acción principal de la carpeta. */
export type Momento =
  | "preparando"
  | "redactando"
  | "alcance_por_confirmar"
  | "desactualizado"
  | "preparacion_fallida"
  | "sin_propuesta"
  | "por_confirmar"
  | "espera_a_claude"
  | "incompleto"
  | "por_revisar"
  | "listo";

type Documento = Pick<Certificado, "tipo" | "ambito" | "estado" | "error" | "updatedAt" | "descartado" | "versionGeneradaId"> & {
  pendientes: PendienteCertificado[];
  documento: { versionId: string } | null;
};

export type HechosPaquete = {
  plan:
    | (Pick<PlanCertificados, "estado" | "updatedAt" | "error" | "avisos"> & {
        fichaMaestra: Pick<FichaMaestra, "seleccion" | "pendientes" | "datos"> | null;
        revision: { hallazgos: string[] } | null;
      })
    | null;
  certificados: Documento[];
  desactualizado: boolean;
  alcance: { porConfirmar: boolean };
  control: { bloqueos: string[] };
};

/** Los Word que entran al ZIP: los que nadie ha reemplazado desde que se generaron. */
export const vaEnElZip = (c: Pick<Documento, "descartado" | "estado" | "documento" | "versionGeneradaId">) =>
  !c.descartado && c.estado === "listo" && !!c.documento && c.documento.versionId === c.versionGeneradaId;

/** Los avisos de las fuentes que siguen abiertos: el nombre y el ID MGA dejan de contar cuando el equipo los resuelve. */
export function avisosPorRevisar(plan: { avisos: string[]; fichaMaestra: Pick<FichaMaestra, "seleccion" | "datos"> | null }) {
  const tieneId = plan.fichaMaestra?.datos.some((d) => d.campo === "ID MGA");
  return plan.avisos.filter(
    (a) =>
      !(tieneId && /\bID MGA\b/.test(a)) &&
      (!plan.fichaMaestra?.seleccion?.aprobadas || !/^Falta sustentar el dato de la ficha maestra “(Nombre del proyecto|ID MGA)”/.test(a)),
  );
}

/** Los números del paquete, contados una sola vez para toda la carpeta. */
export function cuentasDelPaquete(certificados: Documento[]) {
  const activos = certificados.filter((c) => !c.descartado);
  const faltan = activos.filter(sinTerminar);
  const conPuntos = activos.filter((c) => c.estado === "listo" && porResolver(c.pendientes) > 0);
  const enClaude = faltan.filter(esperaAClaude).length;
  const detenidos = faltan.filter((c) => c.error === DETENIDO_POR_EL_EQUIPO).length;
  return {
    total: activos.length,
    procesados: activos.filter((c) => c.estado === "listo" || c.estado === "fallido").length,
    conWord: activos.length - faltan.length,
    enZip: activos.filter(vaEnElZip).length,
    faltan: faltan.length,
    enClaude,
    detenidos,
    /** Faltan por otra causa: fallaron, se quedaron en cola o perdieron su Word. */
    otros: faltan.length - enClaude - detenidos,
    puntos: conPuntos.reduce((n, c) => n + porResolver(c.pendientes), 0),
    documentosConPuntos: conPuntos.length,
    deFirma: conPuntos.reduce((n, c) => n + c.pendientes.filter((p) => p.clase === "firma").length, 0),
  };
}

/**
 * El momento del paquete. Varias cosas pasan a la vez (un paquete viejo, con
 * documentos sin redactar y puntos por revisar) y manda la primera que deja
 * sin sentido a las demás: mientras Hugo trabaja no se puede preparar otra
 * propuesta, y en un paquete desactualizado no se puede redactar lo que falta.
 */
export function momentoDelPaquete(p: HechosPaquete, ahora = Date.now()): Momento {
  const { plan, certificados } = p;
  const planSinCerrar = plan?.estado === "pendiente" || plan?.estado === "redactando";
  if (paqueteEnProceso(p, ahora)) return planSinCerrar ? "preparando" : "redactando";
  if (p.alcance.porConfirmar) return "alcance_por_confirmar";
  if (p.desactualizado) return "desactualizado";
  // Un plan que sigue «en curso» sin que Hugo trabaje es una preparación que se cayó.
  if (plan?.estado === "fallido" || planSinCerrar) return "preparacion_fallida";
  const etapa = etapaPropuesta(p);
  if (etapa === "ninguna") return "sin_propuesta";
  if (etapa === "por_confirmar") return "por_confirmar";
  const cuentas = cuentasDelPaquete(certificados);
  if (cuentas.enClaude > 0) return "espera_a_claude";
  if (cuentas.faltan > 0) return "incompleto";
  const porRevisar =
    p.control.bloqueos.length + cuentas.puntos + (plan?.revision?.hallazgos.length ?? 0) + (plan?.fichaMaestra?.pendientes?.length ?? 0) + (plan ? avisosPorRevisar(plan).length : 0);
  return porRevisar > 0 ? "por_revisar" : "listo";
}
