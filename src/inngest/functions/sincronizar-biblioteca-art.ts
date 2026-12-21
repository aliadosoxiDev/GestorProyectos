import { actualizarSincronizacionBiblioteca } from "@/features/biblioteca/data/actualizar-sincronizacion-biblioteca";
import { marcarDocumentosVerificados } from "@/features/biblioteca/data/marcar-documentos-verificados";
import { DNP, CONFIG_FUENTES, FUENTES, type Fuente } from "@/features/biblioteca/domain/fuentes";
import { completarSecciones } from "@/features/biblioteca/server/secciones";
import { descargarYGuardarDocumento, planearSincronizacion } from "@/features/biblioteca/server/sincronizar-art";
import { inngest } from "../client";
import { bibliotecaSincronizacion } from "../events";

const DESCARGAS_SIMULTANEAS = 4;

/**
 * Revisa una página oficial de la ART o del DNP y
 * descarga los anexos nuevos o actualizados. Cada uno se guarda en un paso,
 * con su binario, su texto y, el Anexo 1, sus secciones por línea de
 * inversión, sin reclasificar con IA.
 */
export const sincronizarBibliotecaArtFn = inngest.createFunction(
  {
    id: "sincronizar-biblioteca-art",
    triggers: [bibliotecaSincronizacion],
    retries: 2,
    concurrency: { key: "event.data.fuente", limit: 1 },
    onFailure: async ({ event, error }) => {
      const { fuente } = event.data.event.data as { fuente: Fuente };
      const { urlPagina } = CONFIG_FUENTES[fuente];
      await actualizarSincronizacionBiblioteca({
        fuente,
        urlPagina,
        estado: "error",
        ultimaVerificacionEn: new Date(),
        error: error.message,
      });
    },
  },
  async ({ event, step }) => {
    const { fuente } = event.data;
    const { urlPagina } = CONFIG_FUENTES[fuente];

    await step.run("marcar-en-curso", () =>
      actualizarSincronizacionBiblioteca({
        fuente,
        urlPagina,
        estado: "en_curso",
        error: null,
      }),
    );

    const plan = await step.run("planear", () => planearSincronizacion(fuente));

    const nuevos: string[] = [];
    const actualizados: string[] = [];
    const fallidos: { slug: string; error: string }[] = [];

    for (let i = 0; i < plan.porDescargar.length; i += DESCARGAS_SIMULTANEAS) {
      const lote = plan.porDescargar.slice(i, i + DESCARGAS_SIMULTANEAS);
      const resultados = await Promise.all(
        lote.map((item) =>
          step
            .run(`descargar-${item.clasificacion.slug}`, () => descargarYGuardarDocumento(item, fuente))
            .catch((err: unknown) => ({
              slug: item.clasificacion.slug,
              error: err instanceof Error ? err.message : String(err),
            })),
        ),
      );

      for (const r of resultados) {
        if ("error" in r) {
          fallidos.push({ slug: r.slug, error: r.error });
        } else if (r.resultado === "nuevo" && r.documentoId) {
          nuevos.push(r.documentoId);
        } else if (r.resultado === "actualizado" && r.documentoId) {
          actualizados.push(r.documentoId);
        }
      }
    }

    if (plan.vigentes.length > 0 || plan.retirados.length > 0) {
      await step.run("marcar-verificados", () =>
        marcarDocumentosVerificados({
          vigentes: plan.vigentes,
          retirados: plan.retirados,
          ahora: new Date(),
        }),
      );
    }

    // El Anexo 1 que quedó entero (se guardó antes de partirlo) se parte por línea de inversión.
    if (fuente !== DNP) await step.run("completar-secciones", () => completarSecciones());

    const totalCambios = nuevos.length + actualizados.length;
    const ahora = new Date();
    const resumenError =
      fallidos.length > 0
        ? `No se ${fallidos.length === 1 ? "pudo descargar 1 archivo" : `pudieron descargar ${fallidos.length} archivos`} (${fallidos.map((f) => f.slug).join(", ")})`
        : null;

    await step.run("terminar", () =>
      actualizarSincronizacionBiblioteca({
        fuente,
        urlPagina,
        estado: fallidos.length > 0 ? "error" : "ok",
        ultimaVerificacionEn: ahora,
        ...(totalCambios > 0 ? { ultimoCambioEn: ahora } : {}),
        totalDocumentos: plan.totalEnPagina,
        nuevosUltimoCiclo: nuevos.length,
        actualizadosUltimoCiclo: actualizados.length,
        error: resumenError,
      }),
    );

    return {
      fuente,
      totalEnPagina: plan.totalEnPagina,
      nuevos: nuevos.length,
      actualizados: actualizados.length,
      vigentes: plan.vigentes.length,
      retirados: plan.retirados.length,
      fallidos: fallidos.length,
    };
  },
);

/** Valida una vez al día (6:00 a. m. hora Colombia) si hay cambios en la ART o el DNP. */
export const programarSincronizacionArtFn = inngest.createFunction(
  { id: "programar-sincronizacion-art", triggers: [{ cron: "TZ=America/Bogota 0 6 * * *" }] },
  async ({ step }) => {
    await step.sendEvent(
      "disparar-sincronizacion-art",
      FUENTES.map((fuente) => bibliotecaSincronizacion.create({ fuente })),
    );
    return { fuentes: FUENTES };
  },
);
