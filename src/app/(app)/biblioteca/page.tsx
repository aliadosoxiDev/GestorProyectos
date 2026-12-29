import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";
import { RefrescarMientrasProcesa, SubirDocumentoBiblioteca } from "@/features/biblioteca/components/acciones-biblioteca";
import { EstadoFuentes } from "@/features/biblioteca/components/estado-fuentes";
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
      <ListaBiblioteca
        fuentes={fuentesHugo}
        grupos={grupos}
        filtro={filtro}
        admin={usuario.admin}
        estadoFuentes={<EstadoFuentes sincronizaciones={sincronizaciones} admin={usuario.admin} />}
      />
    </>
  );
}

function Cargando() {
  return (
    <div role="status" className="space-y-5">
      <span className="sr-only">Cargando biblioteca</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-52 rounded-lg" />
        <Skeleton className="h-6 w-56 rounded-full" />
      </div>
      <Skeleton className="h-12 w-full rounded-full" />
      <div className="grid gap-x-6 gap-y-7 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {[4, 2].map((carpetas) => (
          <div key={carpetas} className="space-y-2.5">
            <Skeleton className="h-5 w-56" />
            <div className={`grid grid-cols-1 gap-2.5 ${carpetas === 4 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-1"}`}>
              {Array.from({ length: carpetas }, (_, i) => (
                <PanelCarga key={i} className="flex gap-3 rounded-xl px-3.5 py-3">
                  <Skeleton className="size-9 rounded-lg" />
                  <Lineas anchos={["60%", "88%"]} />
                </PanelCarga>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Skeleton className="h-11 rounded-xl" />
              <Skeleton className="h-11 rounded-xl" />
            </div>
          </div>
        ))}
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
            Los documentos y los datos que Hugo consulta para trabajar en los proyectos.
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
