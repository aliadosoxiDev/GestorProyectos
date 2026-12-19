import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/**
 * Pasar a Estructuración pide la idea aprobada: con ella invita a hacerlo y,
 * mientras tanto, explica cómo se llega.
 */
export function AvisoIdeacion({
  proyectoId,
  listaParaEstructurar,
  hayIdeacion = false,
}: {
  proyectoId: string;
  listaParaEstructurar: boolean;
  hayIdeacion?: boolean;
}) {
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
    <p className="px-1 text-xs text-slate-500 dark:text-slate-400">
      {hayIdeacion
        ? "Cuando apruebes la idea pasas a Estructuración con su clasificación precargada. Si el expediente ya la sostiene, es un paso rápido."
        : "Todo proyecto empieza aquí. Si ya tienes el expediente, súbelo y pídele la idea a Hugo: la arma con ese material y te propone pasar a Estructuración."}
    </p>
  );
}
