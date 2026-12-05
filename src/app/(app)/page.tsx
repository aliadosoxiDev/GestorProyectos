import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ChatFlotante } from "@/features/chat/components/chat-flotante";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { CarpetasProyectos } from "@/features/proyectos/components/carpetas-proyectos";
import { MetricasProyectos } from "@/features/proyectos/components/metricas-proyectos";
import { SelectorVista } from "@/features/proyectos/components/selector-vista";
import { TableroProyectos } from "@/features/proyectos/components/tablero-proyectos";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";

async function Proyectos({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await requireUser();
  const [proyectos, { vista }] = await Promise.all([listarProyectos(), searchParams]);
  const carpetas = vista === "carpetas";

  if (proyectos.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-slate-500 dark:border-white/15 dark:text-slate-400">
        Aún no hay proyectos.
      </p>
    );
  }

  return (
    <>
      <MetricasProyectos proyectos={proyectos} />
      <SelectorVista actual={carpetas ? "carpetas" : "tablero"} />
      {carpetas ? <CarpetasProyectos proyectos={proyectos} /> : <TableroProyectos proyectos={proyectos} />}
    </>
  );
}

/** Hugo sobre la cartera, siempre con una conversación vacía al abrir. */
async function ChatCartera() {
  await requireUser();
  return <ChatFlotante modelos={await modelosChat()} />;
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
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="min-w-44 flex-1 rounded-lg" />
        ))}
        <Skeleton className="w-11 shrink-0 rounded-lg" />
      </div>
    </>
  );
}

export default function InicioPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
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
