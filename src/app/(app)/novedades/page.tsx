import { Suspense } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga } from "@/components/ui/skeleton";
import { HistorialNovedades } from "@/features/novedades/components/historial-novedades";
import { NOVEDADES } from "@/features/novedades/novedades";
import { listarProyectosRecientes } from "@/features/proyectos/data/listar-proyectos-recientes";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Novedades" };

/** Los que se ofrecen para abrir un cambio. El resto se busca en Proyectos. */
const MAX_PROYECTOS = 15;

async function Historial() {
  await requireUser();
  return <HistorialNovedades publicaciones={NOVEDADES} proyectos={await listarProyectosRecientes(MAX_PROYECTOS)} />;
}

function Cargando() {
  return (
    <div role="status">
      <span className="sr-only">Cargando novedades</span>
      <PanelCarga className="space-y-6 rounded-xl px-4 py-5 sm:px-5">
        {[0, 1, 2].map((i) => (
          <Lineas key={i} anchos={["40%", "85%", "70%"]} />
        ))}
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
