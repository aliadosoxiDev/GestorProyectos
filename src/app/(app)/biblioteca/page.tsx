import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";
import { BarraSincronizacion, RefrescarMientrasProcesa, SubirDocumentoBiblioteca } from "@/features/biblioteca/components/acciones-biblioteca";
import { ListaBiblioteca } from "@/features/biblioteca/components/lista-biblioteca";
import { filtroBibliotecaSchema, hrefDocumentoBiblioteca } from "@/features/biblioteca/schemas";
import { prepararBiblioteca } from "@/features/biblioteca/server/biblioteca";
import { fuentesHugo } from "@/features/biblioteca/server/fuentes-hugo";
import { requireUser } from "@/lib/auth";

async function AccionSubir() {
  const usuario = await requireUser();
  if (!usuario.admin) return null;
  return <SubirDocumentoBiblioteca />;
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/biblioteca">["searchParams"] }) {
  const usuario = await requireUser();
  const crudos = await searchParams;
  const filtro = filtroBibliotecaSchema.parse(crudos);
  if (typeof crudos.doc === "string" && crudos.doc) {
    redirect(hrefDocumentoBiblioteca(crudos.doc, filtro));
  }
  const { grupos, sincronizaciones } = await prepararBiblioteca(filtro);
  const pendientes = grupos.flatMap((g) => g.archivos).filter((a) => a.subido && a.subido.estado === null).length;
  const sincronizando = sincronizaciones.some((s) => s.estado === "en_curso");

  return (
    <>
      <RefrescarMientrasProcesa pendientes={pendientes} sincronizando={sincronizando} />
      <BarraSincronizacion sincronizaciones={sincronizaciones} admin={usuario.admin} />
      <ListaBiblioteca fuentes={fuentesHugo} grupos={grupos} filtro={filtro} admin={usuario.admin} />
    </>
  );
}

function Cargando() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Cargando biblioteca</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-7 w-44 rounded-lg" />
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Skeleton className="h-9 flex-1 rounded-full sm:w-64 sm:flex-initial lg:w-80" />
          <Skeleton className="h-9 w-20 rounded-full" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-24 rounded-lg" />
        ))}
      </div>

      <div className="space-y-3">
        <Skeleton className="h-4 w-24" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <PanelCarga key={i} className="flex items-center gap-3 rounded-xl px-3.5 py-2.5">
              <Skeleton className="size-9 rounded-lg" />
              <Lineas anchos={["72%", "48%"]} />
            </PanelCarga>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => (
            <PanelCarga key={i} className="space-y-2.5 rounded-xl p-2.5">
              <div className="flex items-center gap-2 px-1">
                <Skeleton className="size-4 rounded" />
                <Skeleton className="h-4 flex-1" />
              </div>
              <Skeleton className="h-40 w-full rounded-lg" />
            </PanelCarga>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function BibliotecaPage({ searchParams }: PageProps<"/biblioteca">) {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">
            <FoldText text="Biblioteca" hoverRefold refoldRadius={60} />
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Documentos de Aliados Oxi, normativa, catálogos y fuentes de precios y honorarios que consulta Hugo.
          </p>
        </div>
        <Suspense fallback={null}>
          <AccionSubir />
        </Suspense>
      </div>
      <Suspense fallback={<Cargando />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
