import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FoldText } from "@/components/ui/fold-text";
import { Skeleton } from "@/components/ui/skeleton";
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
  const { grupos, total } = await prepararBiblioteca(filtro);
  const pendientes = grupos.flatMap((g) => g.archivos).filter((a) => a.subido && a.subido.estado === null).length;

  return (
    <>
      <RefrescarMientrasProcesa pendientes={pendientes} />
      <ListaBiblioteca grupos={grupos} total={total} filtro={filtro} />
    </>
  );
}

function Cargando() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-80 rounded-lg" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-64 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-22 rounded-xl" />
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
