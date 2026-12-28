import { Suspense } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga } from "@/components/ui/skeleton";
import { ListaNovedades } from "@/features/novedades/components/lista-novedades";
import { NOVEDADES } from "@/features/novedades/novedades";
import { requireUser } from "@/lib/auth";

async function Historial() {
  await requireUser();
  return <ListaNovedades publicaciones={NOVEDADES} />;
}

function Cargando() {
  return (
    <div role="status">
      <span className="sr-only">Cargando novedades</span>
      <PanelCarga className="rounded-xl px-4 py-3.5">
        <Lineas anchos={["40%", "85%", "70%"]} />
      </PanelCarga>
    </div>
  );
}

export default function NovedadesPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Novedades" hoverRefold refoldRadius={60} />
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">Lo que ha cambiado en la app, de lo más reciente a lo más antiguo.</p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Historial />
      </Suspense>
    </div>
  );
}
