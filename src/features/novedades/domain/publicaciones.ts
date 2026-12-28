import type { UbicacionEscritorio } from "@/features/proyectos/domain/escritorio";

export type TipoCambio = "nuevo" | "mejora" | "arreglo";

/** Dónde se usa un cambio dentro de un proyecto: una carpeta del escritorio, o su entrada, donde está el chat con Hugo. */
export type LugarCambio = UbicacionEscritorio | "proyecto";

export type Cambio = {
  tipo: TipoCambio;
  titulo: string;
  /** Qué puede hacer ahora la persona y dónde, en una o dos frases. */
  texto: string;
  /** A dónde lleva el enlace del cambio. Sin lugar no hay enlace. */
  lugar?: LugarCambio;
  /** Va primero y con su texto a la vista. Los demás salen como títulos que se abren. */
  destacado?: boolean;
};

export type Publicacion = {
  /** Consecutivo. Decide qué le falta por ver a cada persona, así que nunca se cambia ni se reutiliza. */
  numero: number;
  /** Día en que salió, AAAA-MM-DD. */
  fecha: string;
  cambios: readonly Cambio[];
};

/** Cuántos cambios se leen de un vistazo en el aviso, sin desplazarlo. */
export const MAX_DESTACADOS = 3;

/**
 * Lo que la persona no ha visto, de lo más reciente a lo más antiguo. Quien
 * entra por primera vez ve solo la última publicación, no todo el historial.
 */
export function publicacionesSinVer(publicaciones: readonly Publicacion[], ultimaVista: number | null) {
  if (ultimaVista === null) return publicaciones.slice(0, 1);
  return publicaciones.filter((p) => p.numero > ultimaVista);
}

/**
 * Los cambios de una o varias publicaciones en dos grupos. Si se juntan más
 * destacados de los que caben, los más antiguos pasan al segundo.
 */
export function resumirCambios(publicaciones: readonly Publicacion[]): { destacados: Cambio[]; otros: Cambio[] } {
  const cambios = publicaciones.flatMap((p) => p.cambios);
  const destacados = cambios.filter((c) => c.destacado).slice(0, MAX_DESTACADOS);
  return { destacados, otros: cambios.filter((c) => !destacados.includes(c)) };
}

/** El proyecto abierto en una ruta, o null si no es la de un proyecto. */
export function proyectoEnRuta(ruta: string): string | null {
  return /^\/proyectos\/([0-9a-f]{8}-[0-9a-f-]{27})(?:\/|$)/i.exec(ruta)?.[1] ?? null;
}
