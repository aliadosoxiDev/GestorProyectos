import Link from "next/link";
import { ArrowRight, CheckCircle2, Lightbulb } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Invita a pasar a Estructuración según si la idea ya quedó aprobada o sigue en preparación. */
export function AvisoIdeacion({ proyectoId, listaParaEstructurar }: { proyectoId: string; listaParaEstructurar: boolean }) {
  if (listaParaEstructurar) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-100">
        <p className="flex items-start gap-2.5">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            La idea está aprobada. Cuando quieras evaluar el expediente en Estructuración, su clasificación normativa quedará precargada.
          </span>
        </p>
        <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ size: "sm" })}>
          Pasar a estructuración
          <ArrowRight />
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
      <p className="flex items-center gap-2">
        <Lightbulb size={15} className="shrink-0 text-violet-600 dark:text-violet-400" />
        <span>Construye la idea con Hugo antes de evaluar requisitos en Estructuración.</span>
      </p>
      <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ variant: "outline", size: "sm" })}>
        Pasar a estructuración
        <ArrowRight />
      </Link>
    </div>
  );
}
