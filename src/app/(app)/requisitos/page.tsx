import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { FoldText } from "@/components/ui/fold-text";
import { CATALOGOS, type Catalogo } from "@/features/proyectos/catalogo";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { CatalogoRequisitos } from "@/features/requisitos/components/catalogo-requisitos";
import { SelectorCatalogo } from "@/features/requisitos/components/selector-catalogo";
import { listarCatalogo } from "@/features/requisitos/data/listar-catalogo";
import { catalogoSchema } from "@/features/requisitos/schemas";
import { requireUser } from "@/lib/auth";

function nombreLista({ modalidad, opcion, fase }: Catalogo) {
  return `${MODALIDADES_PROYECTO[modalidad].nombre}, ${OPCIONES_VINCULACION[opcion].nombre}, ${FASES_PROYECTO[fase].nombre}`;
}

async function Catalogo({ searchParams }: { searchParams: PageProps<"/requisitos">["searchParams"] }) {
  const usuario = await requireUser();
  const parsed = catalogoSchema.safeParse(await searchParams);
  const catalogo = parsed.success ? parsed.data : CATALOGOS[0];
  const requisitos = await listarCatalogo(catalogo);

  return (
    <>
      <SelectorCatalogo actual={catalogo} />
      <CatalogoRequisitos catalogo={catalogo} nombreLista={nombreLista(catalogo)} requisitos={requisitos} admin={usuario.admin} />
    </>
  );
}

function Cargando() {
  return (
    <>
      <Skeleton className="h-9 w-full max-w-2xl rounded-lg" />
      <Skeleton className="h-96 rounded-2xl" />
    </>
  );
}

export default function RequisitosPage({ searchParams }: PageProps<"/requisitos">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Requisitos" hoverRefold refoldRadius={60} />
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Las listas de verificación con que el agente evalúa cada expediente. Un cambio aplica desde la próxima evaluación.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Catalogo searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
