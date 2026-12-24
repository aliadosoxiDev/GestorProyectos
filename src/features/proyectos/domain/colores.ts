import type { ColorProyecto } from "@/db/schema";

/**
 * Tonos de cada color. `fondo` es la tapa trasera de la carpeta y la marca del
 * tablero, `frente` la tapa delantera y `tinta` el texto que va sobre ella.
 */
export type TonosColor = { nombre: string; fondo: string; frente: string; tinta: string };

export const COLORES_PROYECTO: Record<ColorProyecto, TonosColor> = {
  coral: { nombre: "Coral", fondo: "#f87171", frente: "#fca5a5", tinta: "#7f1d1d" },
  naranja: { nombre: "Naranja", fondo: "#fb923c", frente: "#fdba74", tinta: "#7c2d12" },
  ambar: { nombre: "Ámbar", fondo: "#fbbf24", frente: "#fcd34d", tinta: "#78350f" },
  verde: { nombre: "Verde", fondo: "#34d399", frente: "#6ee7b7", tinta: "#064e3b" },
  cielo: { nombre: "Cielo", fondo: "#38bdf8", frente: "#7dd3fc", tinta: "#0c4a6e" },
  indigo: { nombre: "Índigo", fondo: "#818cf8", frente: "#a5b4fc", tinta: "#312e81" },
  violeta: { nombre: "Violeta", fondo: "#c084fc", frente: "#d8b4fe", tinta: "#581c87" },
  rosa: { nombre: "Rosa", fondo: "#f472b6", frente: "#f9a8d4", tinta: "#831843" },
  pizarra: { nombre: "Pizarra", fondo: "#94a3b8", frente: "#cbd5e1", tinta: "#0f172a" },
};

/** Los colores en el orden en que se ofrecen. */
export const COLORES = Object.keys(COLORES_PROYECTO) as [ColorProyecto, ...ColorProyecto[]];

/** El coral se lee como error y el ámbar como pendiente: solo salen si alguien los elige. */
const AUTOMATICOS = COLORES.filter((c) => c !== "coral" && c !== "ambar");

/**
 * El color elegido o, si nadie eligió, uno fijo derivado del id: así cada
 * proyecto se ve distinto desde el principio y no cambia entre visitas.
 */
export function colorDe(proyecto: { id: string; color: ColorProyecto | null }): ColorProyecto {
  if (proyecto.color) return proyecto.color;
  let suma = 0;
  for (const c of proyecto.id) suma = (suma * 31 + c.charCodeAt(0)) >>> 0;
  return AUTOMATICOS[suma % AUTOMATICOS.length];
}
