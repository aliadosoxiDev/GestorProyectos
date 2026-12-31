import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { planesCertificados, type FichaMaestra, type FuenteAnexo } from "@/db/schema";
import { registrarDocumentoGenerado, type ArchivoGenerado } from "@/features/expediente/data/registrar-documento-generado";
import { planEnCorrida } from "./corrida-sigue";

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
  corrida,
  ...datos
}: {
  proyectoId: string;
  anexo: FuenteAnexo | null;
  archivo: ArchivoGenerado | null;
  /** La corrida que lo preparó (ver `marcarPlanCertificados`): si la detuvieron, no se guarda. */
  corrida?: Date;
  fichaMaestra: FichaMaestra;
  resumen: string;
  avisos: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = eq(planesCertificados.proyectoId, proyectoId);
    const [actual] = await tx.select({ anexoDocumentoId: planesCertificados.anexoDocumentoId }).from(planesCertificados).where(corrida ? planEnCorrida({ proyectoId, corrida }) : donde).for("update");
    if (!actual) throw new Error(`El plan de certificados no está preparado para el proyecto ${proyectoId}, o se detuvo`);

    const registrado = archivo ? await registrarDocumentoGenerado(tx, proyectoId, actual.anexoDocumentoId, archivo) : null;
    await tx
      .update(planesCertificados)
      .set({
        ...datos,
        fichaMaestra: { ...datos.fichaMaestra, versionAnexo: registrado?.versionId ?? null },
        anexo,
        // Conservamos el vínculo histórico para excluir el Excel anterior de las fuentes.
        anexoDocumentoId: registrado?.documentoId ?? actual.anexoDocumentoId,
        estado: "listo",
        error: null,
        finalizadoEn: new Date(),
      })
      .where(donde);
    return { versiones: registrado ? [registrado.versionId] : [] };
  });
}
