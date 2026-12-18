import { NonRetriableError } from "inngest";
import { marcarCertificadoFallido } from "@/features/certificados/data/marcar-certificado-fallido";
import { marcarCertificadoRedactando } from "@/features/certificados/data/marcar-certificado-redactando";
import { obtenerInsumosCertificados } from "@/features/certificados/data/obtener-insumos-certificados";
import { tipoCertificado } from "@/features/certificados/domain/catalogo";
import { redactarCertificado } from "@/features/certificados/server/redactar-certificado";
import { flushTelemetria } from "@/lib/telemetria/langfuse";
import { inngest } from "../client";
import { certificadosSolicitados, documentoRegistrado } from "../events";

/**
 * Hugo redacta con el expediente los certificados que debe firmar la entidad
 * territorial (afectación, planeación, precios, único) y los deja en el
 * expediente con su anexo. No depende de la etapa del proyecto: usa lo que
 * haya.
 *
 * Cada certificado es un paso durable y corren a la vez: si uno falla, Inngest
 * reintenta solo ese, y si se agotan los intentos queda fallido sin tumbar a
 * los demás.
 */
export const redactarCertificadosFn = inngest.createFunction(
  {
    id: "redactar-certificados",
    triggers: [certificadosSolicitados],
    retries: 2,
    concurrency: { key: "event.data.proyectoId", limit: 1 },
  },
  async ({ event, step }) => {
    const { proyectoId, tipos } = event.data;

    const resultados = await Promise.all(
      tipos.map((id) =>
        step
          .run(`redactar-${id}`, async () => {
            const tipo = tipoCertificado(id);
            if (!tipo) throw new NonRetriableError(`No existe el certificado ${id}`);
            await marcarCertificadoRedactando({ proyectoId, tipo: id });
            const insumos = await obtenerInsumosCertificados({ proyectoId, tipo: id });
            if (!insumos) throw new NonRetriableError(`El proyecto ${proyectoId} no existe`);
            try {
              return await redactarCertificado({ insumos, tipo });
            } finally {
              await flushTelemetria();
            }
          })
          .catch(async (err: unknown) => {
            const mensaje = err instanceof Error ? err.message : String(err);
            await step.run(`fallo-${id}`, () => marcarCertificadoFallido({ proyectoId, tipo: id, error: mensaje }));
            return null;
          }),
      ),
    );

    const versiones = resultados.flatMap((r) => r?.versiones ?? []);
    // El texto se extrae como el de cualquier subida, para que el chat y el evaluador lean los certificados.
    if (versiones.length > 0) {
      await step.sendEvent("extraer-textos", versiones.map((versionId) => documentoRegistrado.create({ versionId })));
    }
    return { proyectoId, listos: resultados.filter(Boolean).length, fallidos: resultados.filter((r) => !r).length };
  },
);
