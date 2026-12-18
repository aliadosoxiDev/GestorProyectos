import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { planesCertificados, type FuenteAnexo } from "@/db/schema";
import { registrarEnExpediente, type Archivo } from "./registrar-en-expediente";

/**
 * Deja listo el plan del paquete: la definición del anexo, lo que Hugo le
 * dice al equipo y, si se armó, el anexo en Excel en el expediente (como
 * versión siguiente del de antes). Devuelve la versión creada para extraer su
 * texto.
 */
export async function guardarPlanCertificados({
  proyectoId,
  anexo,
  archivo,
  ...datos
}: {
  proyectoId: string;
  anexo: FuenteAnexo | null;
  archivo: Archivo | null;
  resumen: string;
  avisos: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = eq(planesCertificados.proyectoId, proyectoId);
    const [actual] = await tx.select({ anexoDocumentoId: planesCertificados.anexoDocumentoId }).from(planesCertificados).where(donde);
    if (!actual) throw new Error(`El plan de certificados no está preparado para el proyecto ${proyectoId}`);

    const registrado = archivo ? await registrarEnExpediente(tx, proyectoId, actual.anexoDocumentoId, archivo) : null;
    await tx
      .update(planesCertificados)
      .set({
        ...datos,
        anexo,
        // Sin anexo nuevo, el de antes sigue en el expediente pero ya no es del paquete.
        anexoDocumentoId: registrado?.documentoId ?? null,
        estado: "listo",
        error: null,
        finalizadoEn: new Date(),
      })
      .where(donde);
    return { versiones: registrado ? [registrado.versionId] : [] };
  });
}
