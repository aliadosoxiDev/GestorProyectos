import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ChatFlotante } from "@/features/chat/components/chat-flotante";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { CargaProyectos } from "@/features/proyectos/components/carga-proyectos";
import { SinProyectos } from "@/features/proyectos/components/sin-proyectos";
import { VistaProyectos } from "@/features/proyectos/components/vista-proyectos";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";

async function Proyectos({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { vista } = await searchParams;
  const carpetas = vista === "carpetas";
  return (
    <Suspense fallback={<CargaProyectos carpetas={carpetas} />}>
      <ListaProyectos carpetas={carpetas} />
    </Suspense>
  );
}

async function ListaProyectos({ carpetas }: { carpetas: boolean }) {
  await requireUser();
  const proyectos = await listarProyectos();
  if (proyectos.length === 0) return <SinProyectos />;
  return <VistaProyectos proyectos={proyectos} actual={carpetas ? "carpetas" : "tablero"} />;
}

/** Hugo sobre la cartera, siempre con una conversación vacía al abrir. */
async function ChatCartera() {
  await requireUser();
  return <ChatFlotante modelos={await modelosElegibles()} />;
}

export default function InicioPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Proyectos" hoverRefold refoldRadius={60} />
        </h1>
        <div className="flex items-center gap-2.5">
          <Suspense>
            <ChatCartera />
          </Suspense>
          <Link
            href="/proyectos/nuevo"
            className="boton-marca group flex h-9 items-center gap-2 pr-5 pl-4 text-sm font-semibold whitespace-nowrap transition-opacity outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0f17]"
          >
            <PlusIcon aria-hidden="true" strokeWidth={3} className="size-5 shrink-0 transition-transform duration-200 group-hover:rotate-90" />
            <span>
              Nuevo<span className="max-sm:sr-only md:max-[52rem]:sr-only"> proyecto</span>
            </span>
          </Link>
        </div>
      </div>
      <Suspense fallback={<CargaProyectos />}>
        <Proyectos searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
