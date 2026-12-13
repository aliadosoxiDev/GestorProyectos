import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FoldText } from "@/components/ui/fold-text";
import { Lineas, PanelCarga, Skeleton } from "@/components/ui/skeleton";
import { RefrescarMientrasProcesa, SubirDocumentoBiblioteca } from "@/features/biblioteca/components/acciones-biblioteca";
import { ListaBiblioteca } from "@/features/biblioteca/components/lista-biblioteca";
import { filtroBibliotecaSchema, hrefDocumentoBiblioteca } from "@/features/biblioteca/schemas";
import { prepararBiblioteca } from "@/features/biblioteca/server/biblioteca";
import { requireUser } from "@/lib/auth";

async function AccionSubir() {
  const usuario = await requireUser();
  if (!usuario.admin) return null;
  return <SubirDocumentoBiblioteca />;
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/biblioteca">["searchParams"] }) {
  await requireUser();
  const crudos = await searchParams;
  const filtro = filtroBibliotecaSchema.parse(crudos);
  if (typeof crudos.doc === "string" && crudos.doc) {
    redirect(hrefDocumentoBiblioteca(crudos.doc, filtro));
  }
  const { grupos } = await prepararBiblioteca(filtro);
  const pendientes = grupos.flatMap((g) => g.archivos).filter((a) => a.subido && a.subido.estado === null).length;

  return (
    <>
      <RefrescarMientrasProcesa pendientes={pendientes} />
      <ListaBiblioteca grupos={grupos} filtro={filtro} />
    </>
  );
}

function Cargando() {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Cargando biblioteca</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-80 max-w-full rounded-lg" />
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Skeleton className="h-9 flex-1 rounded-lg sm:w-64 sm:flex-initial lg:w-72" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>
      <div className="space-y-5">
        <Skeleton className="h-4 w-32" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <div className="grid gap-2.5 md:grid-cols-2">
            {Array.from({ length: 8 }, (_, i) => (
              <PanelCarga key={i} className="flex items-start gap-3.5 rounded-xl px-4 py-3.5">
                <Skeleton className="size-9 rounded-lg" />
                <Lineas anchos={[i % 3 ? "86%" : "64%", "72%", "39%"]} />
              </PanelCarga>
            ))}
          </div>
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
            Normativa de la ART, formatos habilitantes y guías propias de Aliados Oxi.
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
