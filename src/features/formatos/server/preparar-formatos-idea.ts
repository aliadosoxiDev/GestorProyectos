import "server-only";
import { datosFormatos, formatosDelProyecto } from "../domain/catalogo";
import { obtenerInsumosFormatos } from "../data/obtener-insumos-formatos";
import { prepararFormatos } from "../data/preparar-formatos";
import { originalesSubidos } from "./originales";

/**
 * Calcula los formatos de la ART que aplican a la idea aprobada y los deja en
 * estado pendiente en la base de datos antes de encolar su llenado en Inngest,
 * para que la interfaz muestre la cola completa de inmediato sin esperar al worker.
 */
export async function prepararFormatosIdea({ proyectoId, ideacionId }: { proyectoId: string; ideacionId: string }) {
  const insumos = await obtenerInsumosFormatos({ proyectoId, ideacionId });
  if (!insumos) throw new Error("Proyecto no encontrado");
  const { formatos } = formatosDelProyecto(
    datosFormatos(insumos.proyecto, insumos.perfil),
    insumos.perfil,
    new Set((await originalesSubidos()).keys()),
  );
  const ids = formatos.map((f) => f.id);
  await prepararFormatos({ proyectoId, ideacionId, formatos: ids });
  return ids;
}
