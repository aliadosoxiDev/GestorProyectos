import Link from "next/link";
import { Suspense } from "react";
import { EstadoBadge } from "@/components/estado-badge";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";

async function ListaProyectos() {
  await requireUser();
  const proyectos = await listarProyectos();

  if (proyectos.length === 0) {
    return <p className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-slate-500">Aún no hay proyectos.</p>;
  }

  return (
    <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {proyectos.map((p) => (
        <li key={p.id}>
          <Link href={`/proyectos/${p.id}`} className="flex items-center justify-between px-5 py-4 hover:bg-slate-50">
            <div>
              <p className="font-medium">{p.nombre}</p>
              <p className="flex flex-wrap gap-x-3 text-sm text-slate-500">
                <span>{p.entidad}</span>
                {p.municipio && <span>{p.municipio}</span>}
              </p>
            </div>
            <EstadoBadge estado={p.estado} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function InicioPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Proyectos</h1>
        <Link href="/proyectos/nuevo" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
          Nuevo proyecto
        </Link>
      </div>
      <Suspense fallback={<p className="text-slate-500">Cargando proyectos…</p>}>
        <ListaProyectos />
      </Suspense>
    </div>
  );
}
