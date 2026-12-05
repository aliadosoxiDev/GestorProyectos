import { Suspense } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Skeleton } from "@/components/ui/skeleton";
import { ListaBiblioteca } from "@/features/biblioteca/components/lista-biblioteca";
import { SelectorBiblioteca } from "@/features/biblioteca/components/selector-biblioteca";
import { VisorDocumento } from "@/features/biblioteca/components/visor-documento";
import { filtroBibliotecaSchema, type FiltroBiblioteca } from "@/features/biblioteca/schemas";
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
  await requireUser();
  const { doc, ...filtro } = filtroBibliotecaSchema.parse(await searchParams);
  const { grupos, total, abierto, bloques } = await prepararBiblioteca(filtro, doc);

  return (
    <>
      <SelectorBiblioteca actual={filtro} doc={abierto?.id ?? null} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <ListaBiblioteca grupos={grupos} total={total} filtro={filtro} abierto={abierto?.id ?? null} titulo={tituloFiltro(filtro)} />
        </div>
        <div className="min-w-0 lg:sticky lg:top-0">
          <VisorDocumento key={abierto?.id} archivo={abierto} bloques={bloques} />
        </div>
      </div>
    </>
  );
}

function Cargando() {
  return (
    <>
      <Skeleton className="h-9 w-full max-w-2xl rounded-lg" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </>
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
          Los archivos originales de la Agencia de Renovación del Territorio (ART) que usa la plataforma: normativa, listas de verificación, plantillas y modelos. Filtra por
          modalidad, opción y fase para ver los que aplican a un proyecto. Elige uno para leerlo o descárgalo tal como lo publicó la ART.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
