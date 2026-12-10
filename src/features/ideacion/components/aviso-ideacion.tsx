import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Invita a pasar a Estructuración según si la idea ya quedó aprobada o sigue en preparación. */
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
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs text-slate-500 dark:text-slate-400">
      <span>
        {hayIdeacion
          ? "También puedes pasar directo a Estructuración si ya cuentas con el expediente."
          : "¿Ya tienes el expediente completo? Puedes omitir la ideación."}
      </span>
      <Link
        href={`/proyectos/${proyectoId}/estructurar`}
        className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
      >
        <span>Saltar a estructuración</span>
        <ArrowRight size={13} />
      </Link>
    </div>
  );
}
