/** Botones de la carpeta. Van aparte porque también los usan componentes de servidor. */
export const BOTON_SECUNDARIO =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/** En un panel angosto ocupa todo el ancho. */
export const BOTON_PRIMARIO =
  "boton-marca inline-flex w-full cursor-pointer items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition-transform hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 @sm:w-auto";
