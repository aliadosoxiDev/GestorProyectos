import type { ReactNode } from "react";
import { ESFUERZOS, type Esfuerzo } from "@/lib/esfuerzos";

/**
 * Piezas que comparten los hilos de los agentes (ideador, evaluador y
 * formulador), para que todos se lean igual que las respuestas del chat.
 */

type EtiquetaEsfuerzo = keyof typeof ESFUERZOS;
const ETIQUETAS_ESFUERZO = Object.keys(ESFUERZOS) as EtiquetaEsfuerzo[];
/** El nombre con que la barra muestra un nivel de esfuerzo. */
export const etiquetaDe = (esfuerzo: Esfuerzo) => ETIQUETAS_ESFUERZO.find((e) => ESFUERZOS[e] === esfuerzo)!;
export const esEtiqueta = (texto: string): texto is EtiquetaEsfuerzo => texto in ESFUERZOS;

/** Aire a los lados del hilo: crece con el ancho del panel y casi desaparece cuando es angosto. */
export const MARGEN_HILO = "px-[clamp(1rem,6%,4rem)]";
/** El del compositor, algo menor: su borde sobresale un poco del texto del hilo. */
export const MARGEN_COMPOSITOR = "px-[clamp(0.75rem,4.5%,3rem)]";
/** Desvanece el hilo al llegar al compositor, para que no se corte en seco sobre los atajos. Deja libre la barra de scroll. */
export const DESVANECIDO_HILO =
  "relative before:pointer-events-none before:absolute before:bottom-[calc(100%-1px)] before:left-0 before:right-3 before:h-16 before:bg-linear-to-t before:from-white before:from-30% before:to-transparent dark:before:from-[#0d0e12]";

/** Botón pequeño para respuestas sugeridas y atajos del compositor. */
export const CHIP =
  "inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300";

/** Marca las burbujas del equipo: el scroll del hilo ubica con ella la última pregunta. */
export const MARCA_BURBUJA_EQUIPO = "data-burbuja-equipo";

export function BurbujaEquipo({ texto, etiqueta, en }: { texto: ReactNode; etiqueta: string; en?: Date }) {
  return (
    <div {...{ [MARCA_BURBUJA_EQUIPO]: "" }} className="flex flex-col items-end gap-1">
      <p className="max-w-[85%] rounded-2xl bg-slate-100 px-3.5 py-2 text-sm whitespace-pre-wrap text-slate-900 dark:bg-white/10 dark:text-slate-100">
        {texto}
      </p>
      <span className="flex gap-x-1.5 px-1 text-[10px] text-slate-400 dark:text-slate-500">
        <span>{etiqueta}</span>
        {en && <Hora en={en} />}
      </span>
    </div>
  );
}

export function Hora({ en }: { en: Date }) {
  const hoy = new Date().toDateString() === en.toDateString();
  const texto = en.toLocaleString("es-CO", hoy ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <time dateTime={en.toISOString()} suppressHydrationWarning>
      {texto}
    </time>
  );
}

/** Un turno de Hugo con la misma tipografía que sus respuestas en el chat de cartera. */
export function MensajeHugo({ children }: { children: ReactNode }) {
  return <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">{children}</div>;
}
