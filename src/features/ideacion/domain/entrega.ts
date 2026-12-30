import type { PerfilIdea, Proyecto } from "@/db/schema";

/** El modelo que queda en una idea escrita en Claude: no la escribió el de Hugo ni gastó sus tokens. */
export const ESCRITA_EN_CLAUDE = "claude-conector";

/** Un dato que Claude encontró en internet, con la página de donde sale. */
export type HallazgoDeClaude = { dato: string; url: string; titulo: string; fecha?: string };

/** El informe de la investigación con lo que buscó Claude. Dice que nadie abrió esas páginas: el código no las leyó. */
export function informeDeClaude(anterior: string | null, hallazgos: readonly HallazgoDeClaude[]): string | null {
  if (hallazgos.length === 0) return anterior;
  const lineas = hallazgos.map((h) => `- ${h.dato}${h.fecha ? ` (${h.fecha})` : ""} Fuente: ${h.titulo}, ${h.url}`);
  return [anterior, `Lo que buscó Claude al escribir la idea. Son sus lecturas: el código no abrió estas páginas.\n${lineas.join("\n")}`].filter(Boolean).join("\n\n");
}

/** Las páginas que el perfil cita y que no están en la investigación. */
export function paginasSinHallazgo(perfil: PerfilIdea, investigacion: string | null): string[] {
  return perfil.fuentes.flatMap((f, i) => (f.url && !investigacion?.includes(f.url) ? [`[${i + 1}] ${f.url}`] : []));
}

const DECIDIDOS = [
  ["modalidad", "la modalidad"],
  ["lineaInversion", "la línea de inversión"],
  ["tipoIntervencion", "el tipo de intervención"],
  ["tipologia", "la tipología"],
  ["fase", "la fase"],
] as const;

/** Lo que el equipo ya eligió en la ficha y la idea trae distinto. */
export function contradiceLaFicha(perfil: PerfilIdea, proyecto: Pick<Proyecto, (typeof DECIDIDOS)[number][0]>): string[] {
  return DECIDIDOS.flatMap(([campo, nombre]) => {
    const elegido = proyecto[campo];
    return elegido && perfil.clasificacion[campo] !== elegido ? [`El equipo ya eligió ${nombre} (${elegido}) y la idea trae ${perfil.clasificacion[campo] ?? "null"}.`] : [];
  });
}
