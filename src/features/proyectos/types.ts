import type { obtenerProyecto } from "./data/obtener-proyecto";

/** Solo tipos: el import de arriba se borra al compilar y no arrastra código de servidor. */
export type ProyectoDetalle = NonNullable<Awaited<ReturnType<typeof obtenerProyecto>>>;
