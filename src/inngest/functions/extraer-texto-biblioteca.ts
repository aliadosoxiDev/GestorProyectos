import { marcarExtraccionFallida } from "@/features/biblioteca/data/marcar-extraccion-fallida";
import { extraerDocumentoBiblioteca } from "@/features/biblioteca/server/extraer-documento";
import { inngest } from "../client";
import { documentoBibliotecaRegistrado } from "../events";

/** Extrae el texto de un archivo subido a la biblioteca para que Hugo lo pueda consultar. */
export const extraerTextoBibliotecaFn = inngest.createFunction(
  {
    id: "extraer-texto-biblioteca",
    triggers: [documentoBibliotecaRegistrado],
    retries: 2,
    concurrency: { limit: 2 },
    // Sin esto, el archivo quedaría "leyendo" para siempre y la pantalla refrescándose.
    onFailure: async ({ event }) => {
      const { documentoId } = event.data.event.data as { documentoId: string };
      await marcarExtraccionFallida(documentoId);
    },
  },
  async ({ event, step }) =>
    // El binario se descarga y se usa dentro del paso: su salida queda guardada en Inngest y debe ser pequeña.
    step.run("extraer-y-guardar", () => extraerDocumentoBiblioteca(event.data.documentoId)),
);
