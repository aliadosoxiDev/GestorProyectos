import { Filas, Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";

/** Lo que se abre en el escritorio: título, para qué sirve y su contenido. */
export function CargaEtapa() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Cargando contenido del proyecto</span>
      <div className="space-y-3 py-1.5">
        <Skeleton className="h-4 w-40 max-w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      <PanelCarga className="divide-y"><Filas cantidad={4} icono /></PanelCarga>
    </div>
  );
}

export function CargaProyecto() {
  return (
    <div className="-mx-6 -my-8 flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col gap-5 bg-white p-4 lg:w-1/2 lg:flex-none lg:border-r dark:bg-[#101622]">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="ml-auto size-8" />
        </div>
        <Skeleton className="mt-auto h-28 rounded-2xl" />
      </div>
      <div className="hidden min-w-0 flex-1 overflow-hidden lg:block">
        <div className="space-y-4 border-b bg-white px-6 pt-6 pb-4 dark:bg-[#101622]">
          <div className="flex items-center gap-4">
            <Skeleton className="size-7" />
            <Skeleton className="h-6 w-3/5" />
            <Skeleton className="ml-auto size-8" />
          </div>
          <Lineas anchos={["86%", "64%"]} />
        </div>
        <div className="grid grid-cols-2 gap-3 p-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      </div>
    </div>
  );
}

export function CargaAsistente() {
  return (
    <div role="status" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <PanelCarga className="space-y-5 p-5">
        <span className="sr-only">Cargando datos del proyecto</span>
        <Lineas anchos={["40%", "80%"]} />
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 rounded-lg" />
            </div>
          ))}
        </div>
        <Skeleton className="ml-auto h-10 w-32" />
      </PanelCarga>
      <PanelCarga><Filas cantidad={4} icono /></PanelCarga>
    </div>
  );
}
