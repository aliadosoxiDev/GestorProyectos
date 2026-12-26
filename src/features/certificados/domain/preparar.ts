import type { Certificado, FichaMaestra, Modalidad, PlanCertificados } from "@/db/schema";
import { certificadosDelProyecto } from "./catalogo";
import { paqueteEnProceso } from "./estados";

/** Lo que hay que saber del paquete para decidir si se prepara y para contarlo. */
export type EstadoPaquete = {
  plan: (Pick<PlanCertificados, "estado" | "updatedAt" | "error"> & { fichaMaestra: Pick<FichaMaestra, "seleccion"> | null }) | null;
  certificados: Pick<Certificado, "tipo" | "ambito" | "estado" | "updatedAt" | "descartado">[];
  desactualizado: boolean;
};

/** En qué va la propuesta: sin hacer, por confirmar en la carpeta, confirmada, o vieja porque cambiaron las fuentes. */
export function etapaPropuesta({ plan, desactualizado }: Pick<EstadoPaquete, "plan" | "desactualizado">): "ninguna" | "por_confirmar" | "confirmada" | "desactualizada" {
  if (plan?.estado !== "listo" || !plan.fichaMaestra?.seleccion) return "ninguna";
  if (desactualizado) return "desactualizada";
  return plan.fichaMaestra.seleccion.aprobadas ? "confirmada" : "por_confirmar";
}

/** Por qué no se puede preparar la propuesta ahora, o null si se puede. `rehacer`: el equipo quiere reemplazar una vigente. */
export function motivoParaNoPreparar({ modalidad, paquete, rehacer }: { modalidad: Modalidad | null; paquete: EstadoPaquete; rehacer: boolean }): string | null {
  const { motivo } = certificadosDelProyecto({ modalidad });
  if (motivo) return motivo;
  if (paqueteEnProceso(paquete)) return "Hugo ya está trabajando en los certificados de este proyecto.";
  if (rehacer) return null;
  const etapa = etapaPropuesta(paquete);
  if (etapa === "por_confirmar") return "Ya hay una propuesta del paquete que espera confirmación en la carpeta Certificados.";
  if (etapa === "confirmada") return "El paquete ya está confirmado y sigue vigente. Cada documento se redacta, se rehace o se agrega en la carpeta Certificados.";
  return null;
}
