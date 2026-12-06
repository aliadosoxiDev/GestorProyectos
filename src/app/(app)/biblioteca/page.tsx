import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Skeleton } from "@/components/ui/skeleton";
import { RefrescarMientrasProcesa, SubirDocumentoBiblioteca } from "@/features/biblioteca/components/acciones-biblioteca";
import { ListaBiblioteca } from "@/features/biblioteca/components/lista-biblioteca";
import { SelectorBiblioteca } from "@/features/biblioteca/components/selector-biblioteca";
import { filtroBibliotecaSchema, hrefDocumentoBiblioteca, type FiltroBiblioteca } from "@/features/biblioteca/schemas";
import { prepararBiblioteca } from "@/features/biblioteca/server/biblioteca";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { requireUser } from "@/lib/auth";

function tituloFiltro({ modalidad, opcion, fase }: FiltroBiblioteca) {
  const partes = [
    modalidad && MODALIDADES_PROYECTO[modalidad].nombre,
    opcion && OPCIONES_VINCULACION[opcion].nombre,
    fase && FASES_PROYECTO[fase].nombre,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(", ") : "Todos los archivos";
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/biblioteca">["searchParams"] }) {
  const usuario = await requireUser();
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SelectorBiblioteca actual={filtro} />
        {usuario.admin && <SubirDocumentoBiblioteca />}
      </div>
      <ListaBiblioteca grupos={grupos} total={total} filtro={filtro} titulo={tituloFiltro(filtro)} />
    </>
  );
}

function Cargando() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-full max-w-2xl rounded-lg" />
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export default function BibliotecaPage({ searchParams }: PageProps<"/biblioteca">) {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Biblioteca" hoverRefold refoldRadius={60} />
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          La normativa y los formatos que expiden la Agencia de Renovación del Territorio (ART) y los ministerios, y el conocimiento propio de Aliados Oxi. Elige un archivo para ver dónde aplica, leerlo o descargarlo.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
