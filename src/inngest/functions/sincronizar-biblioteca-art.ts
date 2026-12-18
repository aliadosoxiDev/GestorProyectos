import { actualizarSincronizacionBiblioteca } from "@/features/biblioteca/data/actualizar-sincronizacion-biblioteca";
import { marcarDocumentosVerificados } from "@/features/biblioteca/data/marcar-documentos-verificados";
import { FUENTE_ART_OXI_R, URL_PAGINA_ART_OXI_R } from "@/features/biblioteca/domain/anexos-art";
import { descargarYGuardarAnexoArt, planearSincronizacionArt } from "@/features/biblioteca/server/sincronizar-art";
import { inngest } from "../client";
import { bibliotecaArtSincronizacion, documentoBibliotecaRegistrado } from "../events";

const DESCARGAS_SIMULTANEAS = 4;

/**
 * Revisa la página oficial OXI-R de la ART, descarga los anexos nuevos o
 * actualizados, sube su binario a Storage y dispara la extracción de texto sin
 * reclasificar con IA.
 */
export const sincronizarBibliotecaArtFn = inngest.createFunction(
  {
    id: "sincronizar-biblioteca-art",
    triggers: [bibliotecaArtSincronizacion],
    retries: 2,
    concurrency: { key: "event.data.fuente", limit: 1 },
    onFailure: async ({ error }) => {
      await actualizarSincronizacionBiblioteca({
        fuente: FUENTE_ART_OXI_R,
        urlPagina: URL_PAGINA_ART_OXI_R,
        estado: "error",
        ultimaVerificacionEn: new Date(),
        error: error.message,
      });
    },
  },
  async ({ step }) => {
    await step.run("marcar-en-curso", () =>
      actualizarSincronizacionBiblioteca({
        fuente: FUENTE_ART_OXI_R,
        urlPagina: URL_PAGINA_ART_OXI_R,
        estado: "en_curso",
        error: null,
      }),
    );

    const plan = await step.run("planear", () => planearSincronizacionArt());

    const nuevos: string[] = [];
    const actualizados: string[] = [];
    const fallidos: { slug: string; error: string }[] = [];

    for (let i = 0; i < plan.porDescargar.length; i += DESCARGAS_SIMULTANEAS) {
      const lote = plan.porDescargar.slice(i, i + DESCARGAS_SIMULTANEAS);
      const resultados = await Promise.all(
        lote.map((item) =>
          step
            .run(`descargar-${item.clasificacion.slug}`, () => descargarYGuardarAnexoArt(item))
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

    const porExtraer = [...nuevos, ...actualizados];
    if (porExtraer.length > 0) {
      await step.sendEvent(
        "extraer-textos-art",
        porExtraer.map((documentoId) => documentoBibliotecaRegistrado.create({ documentoId, sinClasificar: true })),
      );
    }

    const ahora = new Date();
    const resumenError =
      fallidos.length > 0
        ? `No se pudieron descargar ${fallidos.length} archivos (${fallidos.map((f) => f.slug).join(", ")})`
        : null;

    await step.run("terminar", () =>
      actualizarSincronizacionBiblioteca({
        fuente: FUENTE_ART_OXI_R,
        urlPagina: URL_PAGINA_ART_OXI_R,
        estado: fallidos.length > 0 ? "error" : "ok",
        ultimaVerificacionEn: ahora,
        ...(porExtraer.length > 0 ? { ultimoCambioEn: ahora } : {}),
        totalDocumentos: plan.totalEnPagina,
        nuevosUltimoCiclo: nuevos.length,
        actualizadosUltimoCiclo: actualizados.length,
        error: resumenError,
      }),
    );

    return {
      totalEnPagina: plan.totalEnPagina,
      nuevos: nuevos.length,
      actualizados: actualizados.length,
      vigentes: plan.vigentes.length,
      retirados: plan.retirados.length,
      fallidos: fallidos.length,
    };
  },
);

/** Valida una vez al día (6:00 a. m. hora Colombia) si la ART publicó cambios en los anexos OXI-R. */
export const programarSincronizacionArtFn = inngest.createFunction(
  { id: "programar-sincronizacion-art", triggers: [{ cron: "TZ=America/Bogota 0 6 * * *" }] },
  async ({ step }) => {
    await step.sendEvent("disparar-sincronizacion-art", bibliotecaArtSincronizacion.create({ fuente: FUENTE_ART_OXI_R }));
    return { fuente: FUENTE_ART_OXI_R };
  },
);
