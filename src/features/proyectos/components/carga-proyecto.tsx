import { Filas, Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";

export function CargaEtapa({ etapa }: { etapa?: "ideacion" | "estructuracion" | "formulacion" }) {
  const formulacion = etapa === "formulacion";
  const pasos = formulacion ? 2 : etapa === "estructuracion" ? 4 : 3;
  return (
    <div role="status" className={formulacion ? "space-y-10" : "space-y-9"}>
      <span className="sr-only">Cargando contenido del proyecto</span>
      {Array.from({ length: pasos }, (_, i) => (
        <div key={i} className="flex gap-x-3 sm:gap-x-4">
          {!formulacion && (
            <div className="flex flex-col items-center">
              <Skeleton className="size-7 rounded-full" />
              {i < pasos - 1 && <div className="-mb-9 w-px flex-1 bg-border" />}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 space-y-3 py-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
              <Skeleton className="h-9 w-24 rounded-lg" />
            </div>
            <PanelCarga className="divide-y">
              {formulacion && i === 0 ? (
                <div className="space-y-6 p-6">
                  <Skeleton className="h-5 w-2/3" />
                  <Lineas anchos={["98%", "92%", "95%", "54%"]} />
                  <Lineas anchos={["89%", "97%", "72%"]} />
                </div>
              ) : (
                <Filas cantidad={i === 0 ? 3 : 2} icono />
              )}
            </PanelCarga>
          </div>
        </div>
      ))}
    </div>
  );
}

export function CargaProyecto() {
  return (
    <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
      <div className="min-w-0 flex-1 lg:overflow-hidden">
        <div className="-mx-6 -mt-8 border-b bg-white lg:m-0 dark:bg-[#101622]">
          <div className="mx-auto max-w-5xl space-y-4 px-6 pt-6">
            <div className="flex items-center gap-4">
              <Skeleton className="size-7" />
              <Skeleton className="h-6 w-3/5" />
              <Skeleton className="ml-auto size-8" />
            </div>
            <Lineas anchos={["86%", "64%"]} />
            <div className="flex gap-4 py-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-5 w-32 xl:h-8" />)}
            </div>
          </div>
        </div>
        <div className="mx-auto w-full max-w-5xl pt-6 lg:px-6 lg:pb-10"><CargaEtapa /></div>
      </div>
      <div className="flex h-[38rem] shrink-0 flex-col gap-5 border-l bg-white p-4 lg:h-auto lg:w-[24rem] xl:w-[27rem] 2xl:w-[29rem] dark:bg-[#101622]">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="ml-auto size-8" />
        </div>
        <Skeleton className="mt-auto h-28 rounded-2xl" />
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
