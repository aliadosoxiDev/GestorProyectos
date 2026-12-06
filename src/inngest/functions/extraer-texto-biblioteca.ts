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
  },
  async ({ event, step }) =>
    // El binario se descarga y se usa dentro del paso: su salida queda guardada en Inngest y debe ser pequeña.
    step.run("extraer-y-guardar", () => extraerDocumentoBiblioteca(event.data.documentoId)),
);
