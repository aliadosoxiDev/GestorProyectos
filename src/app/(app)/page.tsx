import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MetricasProyectos } from "@/features/proyectos/components/metricas-proyectos";
import { TableroProyectos } from "@/features/proyectos/components/tablero-proyectos";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";

async function Proyectos() {
  await requireUser();
  const proyectos = await listarProyectos();

  if (proyectos.length === 0) {
    return <p className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-slate-500">Aún no hay proyectos.</p>;
  }

  return (
    <>
      <MetricasProyectos proyectos={proyectos} />
      <TableroProyectos proyectos={proyectos} />
    </>
  );
}

function Cargando() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
      <div className="flex min-h-0 flex-1 gap-2 overflow-hidden">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="min-w-44 flex-1 rounded-lg" />
        ))}
      </div>
    </>
  );
}

export default function InicioPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Proyectos</h1>
        <Link href="/proyectos/nuevo" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
          Nuevo proyecto
        </Link>
      </div>
      <Suspense fallback={<Cargando />}>
        <Proyectos />
      </Suspense>
    </div>
  );
}
