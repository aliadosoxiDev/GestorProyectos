/*
 * Aparte de `hugo-identidad.tsx`, que es de cliente: un componente de servidor
 * que importa una constante de un archivo "use client" recibe una referencia y
 * no el texto, y `cn` la descarta sin avisar.
 */

/** Tarjeta de trabajo o llamado a la acción con la firma visual de Hugo. */
export const CLASE_TARJETA_HUGO =
  "relative isolate overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.06)] dark:border-white/10 dark:bg-[#0d0e12]";
