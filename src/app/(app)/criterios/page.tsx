import { GraduationCapIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga } from "@/components/ui/skeleton";
import { hrefCriterios } from "@/features/criterios/schemas";
import { prepararListaCriterios } from "@/features/criterios/server/pantalla";
import { requireUser } from "@/lib/auth";
import { formatoFechaCorta } from "@/lib/formato";

async function Contenido() {
  await requireUser();
  const lineas = await prepararListaCriterios();
  return (
    <div className="grid gap-2.5 md:grid-cols-2">
      {lineas.map((l) => (
        <Link
          key={l.linea}
          href={hrefCriterios(l.linea)}
          className="flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-[#121824] dark:hover:bg-[#182030]"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-50 ring-1 ring-slate-200/80 dark:bg-white/5 dark:ring-white/10">
            <GraduationCapIcon size={18} className={l.revision > 0 ? "text-azul-claro-marca" : "text-slate-400"} />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{l.nombre}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {l.revision > 0 ? (
                <>
                  <span>
                    {l.proyectos === 1 ? "Aprendido de 1 proyecto" : `Aprendido de ${l.proyectos} proyectos`}
                  </span>
                  {l.actualizado && <span>Actualizado el {formatoFechaCorta(l.actualizado)}</span>}
                </>
              ) : (
                <span>Sin criterios todavía</span>
              )}
              {l.leyendo && <span className="font-medium text-azul-claro-marca">Hugo está leyendo un proyecto</span>}
              {l.porRevisar && <span className="font-medium text-amber-700 dark:text-amber-300">Propuesta por revisar</span>}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function Cargando() {
  return (
    <div role="status" className="grid gap-2.5 md:grid-cols-2">
      <span className="sr-only">Cargando criterios</span>
      {Array.from({ length: 14 }, (_, i) => (
        <PanelCarga key={i} className="rounded-xl px-4 py-3.5">
          <Lineas anchos={[i % 3 ? "70%" : "52%", "40%"]} />
        </PanelCarga>
      ))}
    </div>
  );
}

export default function CriteriosPage() {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Criterios" hoverRefold refoldRadius={60} />
        </h1>
        <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-400">
          Lo que Hugo aprendió de proyectos aprobados de cada línea de inversión y el equipo revisó. Hugo lo tiene en cuenta
          siempre al idear, estructurar y formular, aunque la lista de chequeo no lo pida.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </div>
  );
}
