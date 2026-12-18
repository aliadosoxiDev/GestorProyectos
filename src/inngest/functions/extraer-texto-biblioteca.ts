import {
  extraerDocumentoBiblioteca,
  recuperarFalloBiblioteca,
  ubicarDocumentoBiblioteca,
} from "@/features/biblioteca/server/extraer-documento";
import { inngest } from "../client";
import { documentoBibliotecaRegistrado } from "../events";

/**
 * Extrae el texto de un archivo subido a la biblioteca y deja que Hugo lo
 * clasifique y ubique en la categoría y alcance donde aplica.
 */
export const extraerTextoBibliotecaFn = inngest.createFunction(
  {
    id: "extraer-texto-biblioteca",
    triggers: [documentoBibliotecaRegistrado],
    retries: 2,
    concurrency: { limit: 2 },
    // Sin esto, el archivo quedaría "ubicando" para siempre y la pantalla refrescándose.
    onFailure: async ({ event }) => {
      const { documentoId, nota } = event.data.event.data as { documentoId: string; nota?: string };
      await recuperarFalloBiblioteca(documentoId, nota);
    },
  },
  async ({ event, step }) => {
    const { documentoId, nota, carpetaElegida, sinClasificar } = event.data;
    // El binario se descarga y se usa dentro del paso: su salida queda guardada en Inngest y debe ser pequeña.
    const extraccion = await step.run("extraer-texto", () =>
      extraerDocumentoBiblioteca(documentoId, { nota, publicarDirecto: Boolean(sinClasificar) }),
    );
    if ("clasificar" in extraccion && extraccion.clasificar) {
      const ubicacion = await step.run("clasificar-con-hugo", () => ubicarDocumentoBiblioteca(documentoId, nota, carpetaElegida));
      return { extraccion, ubicacion };
    }
    return extraccion;
  },
);
