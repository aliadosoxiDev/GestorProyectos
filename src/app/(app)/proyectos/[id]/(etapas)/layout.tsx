import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { ChatOxia } from "@/features/chat/components/chat-oxia";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { BarraEtapas } from "@/features/proyectos/components/barra-etapas";
import { FichaProyecto } from "@/features/proyectos/components/ficha-proyecto";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { requireUser } from "@/lib/auth";

/**
 * Marco común a las etapas del proyecto: la ficha con la barra de etapas arriba
 * y Hugo a la derecha. Al cambiar de etapa solo cambia la página del centro, así
 * que la conversación con Hugo sigue abierta.
 */
async function MarcoProyecto({ params, children }: { params: LayoutProps<"/proyectos/[id]">["params"]; children: React.ReactNode }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, modelos] = await Promise.all([obtenerProyecto(id), modelosChat()]);
  if (!proyecto) notFound();

  // En pantallas anchas Hugo ocupa un panel a la derecha con todo el alto y el
  // detalle se desplaza por su cuenta. En pantallas angostas va debajo.
  return (
    <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
      <div className="scroll-sutil min-w-0 flex-1 lg:overflow-y-auto">
        <FichaProyecto proyecto={proyecto} pie={<BarraEtapas proyectoId={proyecto.id} estado={proyecto.estado} />} />
        <div className="mx-auto w-full max-w-5xl pt-8 lg:px-6 lg:pb-8">{children}</div>
      </div>
      <aside className="h-[36rem] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white lg:h-auto lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l xl:w-[30rem] dark:border-white/10 dark:bg-[#0d0e12]">
        <ChatOxia
          key={proyecto.id}
          proyectoId={proyecto.id}
          inicial={{ id: crypto.randomUUID(), mensajes: [] }}
          tieneDocumentos={proyecto.documentos.length > 0}
          modelos={modelos}
        />
      </aside>
    </div>
  );
}

export default function EtapasLayout({ params, children }: LayoutProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando proyecto…</p>}>
      <MarcoProyecto params={params}>{children}</MarcoProyecto>
    </Suspense>
  );
}
