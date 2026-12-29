import { esCategoriaDeProyecto, type CategoriaBiblioteca } from "./domain/categorias";
import {
  FORMATOS_FILTRO,
  filtroBibliotecaSchema,
  type FiltroBiblioteca,
  type FormatoFiltro,
  type OrdenBiblioteca,
  type VistaBiblioteca,
} from "./schemas";

/** La lista muestra el título y el alcance completos. No va en la URL: solo va la cuadrícula. */
const VISTA_INICIAL: VistaBiblioteca = "lista";

/** Dónde se está. Cada cambio de lugar es una entrada del historial: el botón Atrás vuelve al anterior. */
export type Lugar = {
  seccion?: "consultas";
  /** Fuente abierta en la pestaña Consultas. */
  consulta?: string;
  /** Todos los archivos, sin carpeta. */
  ver?: "todos";
  categoria?: CategoriaBiblioteca;
  /** Subcarpeta abierta dentro de una categoría de proyectos. */
  proyecto?: string;
};

export type EstadoVista = Lugar & {
  formato: string;
  vista: VistaBiblioteca;
  orden: OrdenBiblioteca;
  busqueda: string;
};

export const RAIZ: Lugar = {
  seccion: undefined,
  consulta: undefined,
  ver: undefined,
  categoria: undefined,
  proyecto: undefined,
};

/** La vista que describe la URL. */
export function leerVista(parametros: URLSearchParams): EstadoVista {
  const f = filtroBibliotecaSchema.parse(Object.fromEntries(parametros));
  return {
    seccion: f.seccion,
    consulta: f.consulta,
    ver: f.ver,
    categoria: f.categoria,
    proyecto: f.categoria && esCategoriaDeProyecto(f.categoria) ? f.proyecto : undefined,
    formato: f.formato ?? "todos",
    vista: f.vista ?? VISTA_INICIAL,
    orden: f.orden ?? "asc",
    busqueda: f.q ?? "",
  };
}

export function filtroDeVista({ busqueda, formato, vista, orden, ...lugar }: EstadoVista): FiltroBiblioteca {
  return {
    ...lugar,
    formato: FORMATOS_FILTRO.includes(formato as FormatoFiltro) ? (formato as FormatoFiltro) : undefined,
    vista: vista === VISTA_INICIAL ? undefined : vista,
    orden: orden === "asc" ? undefined : orden,
    q: busqueda.trim() || undefined,
  };
}
