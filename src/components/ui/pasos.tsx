import type { ReactNode } from "react";

/** Una guía numerada: cada `Paso` con su título, qué hacer y, si hace falta, un botón o un dato. */
export function Pasos({ children }: { children: ReactNode }) {
  return (
    <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:divide-white/10 dark:border-white/10 dark:bg-[#121824]">
      {children}
    </ol>
  );
}

export function Paso({ numero, titulo, texto, children }: { numero: number; titulo: string; texto: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4 py-5 first:pt-0 last:pb-0">
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 tabular-nums dark:bg-white/10 dark:text-slate-200"
      >
        {numero}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-1">
          <h2 className="pt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{texto}</p>
        </div>
        {children}
      </div>
    </li>
  );
}
