import type { ArchivoEnDrive } from "@/features/expediente/domain/drive";

/** Lo que las piezas simuladas comparten con el montaje. */
export const mundo = {
  usuarioId: "",
  /** Lo que la app le pidió a Inngest. Nadie lo ejecuta, salvo la copia de Drive. */
  eventos: [] as { name: string; data: unknown }[],
  /** Una carpeta de Drive por proyecto, con su id. `copiar` trae lo que falta, como haría la función de Inngest. */
  carpetas: new Map<string, { archivos: ArchivoEnDrive[]; copiar: () => Promise<void> }>(),
};
