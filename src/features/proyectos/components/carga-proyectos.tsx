import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";

/** La página de inicio mientras llegan los proyectos, con la misma forma que tendrá. */
export function CargaProyectos({ carpetas = false }: { carpetas?: boolean }) {
  return (
    <>
      <div role="status" className="@container">
        <span className="sr-only">Cargando proyectos</span>
        <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <div className="flex gap-1">
            <Skeleton className="h-9 w-20 rounded-full" />
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 flex-1 rounded-lg @2xl:w-60 @2xl:flex-none" />
            <Skeleton className="h-9 w-24 rounded-lg @5xl:w-52" />
          </div>
        </div>
      </div>
      {carpetas ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-10 pt-10 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] sm:gap-x-5">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="h-35 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="@container">
          <div className="grid gap-x-3 gap-y-6 @lg:grid-cols-2 @min-[50rem]:grid-cols-4 @5xl:gap-x-5">
            {[3, 2, 2, 1].map((cantidad, i) => (
              <div key={i} className="space-y-2">
                <div className="flex h-9 items-center border-b border-slate-200 dark:border-white/10">
                  <Skeleton className="h-4 w-2/5" />
                </div>
                {Array.from({ length: cantidad }, (_, j) => (
                  <PanelCarga key={j} className="rounded-lg p-3">
                    <Lineas anchos={["88%", "62%", "46%"]} />
                  </PanelCarga>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
