import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";
import { ChatFlotante } from "@/features/chat/components/chat-flotante";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { VistaProyectos } from "@/features/proyectos/components/vista-proyectos";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";

async function Proyectos({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { vista } = await searchParams;
  const carpetas = vista === "carpetas";
  return (
    <Suspense fallback={<Cargando carpetas={carpetas} />}>
      <ListaProyectos carpetas={carpetas} />
    </Suspense>
  );
}

async function ListaProyectos({ carpetas }: { carpetas: boolean }) {
  await requireUser();
  const proyectos = await listarProyectos();

  if (proyectos.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-slate-500 dark:border-white/15 dark:text-slate-400">
        Aún no hay proyectos.
      </p>
    );
  }

  return <VistaProyectos proyectos={proyectos} actual={carpetas ? "carpetas" : "tablero"} />;
}

/** Hugo sobre la cartera, siempre con una conversación vacía al abrir. */
async function ChatCartera() {
  await requireUser();
  return <ChatFlotante modelos={await modelosElegibles()} />;
}

function Cargando({ carpetas = false }: { carpetas?: boolean }) {
  return (
    <>
      <div role="status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <span className="sr-only">Cargando proyectos</span>
        {[1, 2, 3, 4].map((i) => (
          <PanelCarga key={i} className="flex h-[108px] flex-col justify-between rounded-lg p-3.5">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-6 w-12" />
            <Skeleton className="h-3 w-2/3" />
          </PanelCarga>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2.5">
          <Skeleton className="h-9 w-48 rounded-lg" />
          {!carpetas && <Skeleton className="h-9 w-10 rounded-lg sm:w-36" />}
        </div>
        <Skeleton className="h-9 min-w-64 flex-1 rounded-lg sm:w-80 sm:flex-initial" />
      </div>
      {carpetas ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] justify-items-center gap-x-4 gap-y-10 pt-16 pb-6">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="w-48 space-y-4">
              <Skeleton className="h-32 rounded-2xl" />
              <Lineas anchos={["92%", "58%"]} />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex min-h-72 flex-1 gap-2 overflow-hidden">
          {[3, 2, 1, 2, 1, 1].map((cantidad, i) => (
            <div key={i} className="min-w-60 flex-1 space-y-2 rounded-lg border bg-muted/40 px-2 pt-3">
              <Skeleton className="mx-1 mb-3 h-5 w-3/5" />
              {Array.from({ length: cantidad }, (_, j) => (
                <PanelCarga key={j} className="space-y-3 rounded-lg p-3">
                  <Lineas anchos={["88%", "62%", "46%"]} />
                  <Skeleton className="h-3 w-1/3" />
                </PanelCarga>
              ))}
            </div>
          ))}
          <Skeleton className="w-11 shrink-0 rounded-lg" />
        </div>
      )}
    </>
  );
}

export default function InicioPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Proyectos" hoverRefold refoldRadius={60} />
        </h1>
        <Link
          href="/proyectos/nuevo"
          className="boton-marca group flex items-center gap-2 py-2 pr-5 pl-4 text-sm font-semibold transition-opacity hover:opacity-90"
        >
          <PlusIcon aria-hidden="true" strokeWidth={3} className="size-5 shrink-0 transition-transform duration-200 group-hover:rotate-90" />
          Nuevo proyecto
        </Link>
      </div>
      <Suspense fallback={<Cargando />}>
        <Proyectos searchParams={searchParams} />
      </Suspense>
      <Suspense>
        <ChatCartera />
      </Suspense>
    </div>
  );
}
