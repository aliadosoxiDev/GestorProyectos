import "server-only";
import { inngest } from "@/inngest/client";
import { certificadosSolicitados } from "@/inngest/events";
import { aprobarPlan } from "../data/aprobar-plan";
import { guardarIdMga } from "../data/guardar-id-mga";
import { listarCertificados } from "../data/listar-certificados";
import { obtenerProyectoCertificados } from "../data/obtener-proyecto-certificados";
import { certificadosDelProyecto } from "../domain/catalogo";
import { paqueteEnProceso } from "../domain/estados";
import { seleccionarDocumentos } from "../domain/seleccion";
import { aprobacionSchema, type Aprobacion } from "../schemas";

/**
 * Confirma el paquete de certificados propuesto (para Hugo o para redactar en Claude).
 * Lo usan el botón de la app y la confirmación por formulario en MCP.
 * Si viene `planActualizado`, exige que la propuesta en BD siga siendo exactamente esa versión.
 */
export async function confirmarCertificadosDe(
  input: Aprobacion,
  { planActualizado }: { planActualizado?: Date } = {},
): Promise<{ ids: string[] }> {
  const entrada = aprobacionSchema.parse(input);
  const { proyectoId } = entrada;
  const proyecto = await obtenerProyectoCertificados(proyectoId);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  const { motivo } = certificadosDelProyecto(proyecto);
  if (motivo) throw new Error(motivo);
  const paquete = await listarCertificados(proyectoId);
  if (paqueteEnProceso(paquete)) throw new Error("Hugo ya está redactando certificados de este proyecto");
  const { plan } = paquete;
  if (!plan?.fichaMaestra || !plan.anexo || paquete.desactualizado) {
    throw new Error("Prepara de nuevo el anexo antes de aprobar.");
  }
  if (planActualizado && plan.updatedAt.getTime() !== planActualizado.getTime()) {
    throw new Error("La propuesta cambió. Actualiza la página.");
  }
  const { fichaMaestra, filas } = seleccionarDocumentos(plan.fichaMaestra, entrada);
  const huella = entrada.mga && fichaMaestra.huellaInterna ? await guardarIdMga(proyectoId, entrada.mga) : null;
  if (huella) fichaMaestra.huellaInterna = huella;
  const ids = await aprobarPlan(proyectoId, planActualizado ?? plan.updatedAt, fichaMaestra, filas, entrada.redacta === "claude");
  if (entrada.redacta !== "claude") {
    await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: ids.map((f) => f.id) }));
  }
  return { ids: ids.map((f) => f.id) };
}
