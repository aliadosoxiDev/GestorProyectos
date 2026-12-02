import type { listarProyectos } from "./data/listar-proyectos";
import type { obtenerProyecto } from "./data/obtener-proyecto";

/** Solo tipos: los imports de arriba se borran al compilar y no arrastran código de servidor. */
export type ProyectoDetalle = NonNullable<Awaited<ReturnType<typeof obtenerProyecto>>>;

/** Una tarjeta del tablero de proyectos. */
export type ProyectoResumen = Awaited<ReturnType<typeof listarProyectos>>[number];
