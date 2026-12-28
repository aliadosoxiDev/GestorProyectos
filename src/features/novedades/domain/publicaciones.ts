export type TipoCambio = "nuevo" | "mejora" | "arreglo";

export type Cambio = {
  tipo: TipoCambio;
  titulo: string;
  /** Qué puede hacer ahora la persona y dónde, en una o dos frases. */
  texto: string;
};

export type Publicacion = {
  /** Consecutivo. Decide qué le falta por ver a cada persona, así que nunca se cambia ni se reutiliza. */
  numero: number;
  /** Día en que salió, AAAA-MM-DD. */
  fecha: string;
  cambios: readonly Cambio[];
};

/**
 * Lo que la persona no ha visto, de lo más reciente a lo más antiguo. Quien
 * entra por primera vez ve solo la última publicación, no todo el historial.
 */
export function publicacionesSinVer(publicaciones: readonly Publicacion[], ultimaVista: number | null) {
  if (ultimaVista === null) return publicaciones.slice(0, 1);
  return publicaciones.filter((p) => p.numero > ultimaVista);
}
