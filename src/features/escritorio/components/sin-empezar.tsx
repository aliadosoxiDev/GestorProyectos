import { CalendarClock } from "lucide-react";

/** Una carpeta cuya etapa no ha llegado: se puede abrir, y dice qué falta para trabajar en ella. */
export function SinEmpezar({ motivo }: { motivo: string }) {
  return (
    <p className="flex items-start gap-x-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-white/10 dark:bg-[#121824] dark:text-slate-300">
      <CalendarClock size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500" />
      {motivo}
    </p>
  );
}
