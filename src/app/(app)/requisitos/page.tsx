import { Suspense } from "react";
import { Filas, PanelCarga, Skeleton, TextoCarga } from "@/components/ui/skeleton";
import { FoldText } from "@/components/ui/fold-text";
import { CATALOGOS, type Catalogo } from "@/features/catalogos/catalogo";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { CatalogoRequisitos } from "@/features/requisitos/components/catalogo-requisitos";
import { EspacioRequisitos } from "@/features/requisitos/components/espacio-requisitos";
import { SelectorCatalogo } from "@/features/requisitos/components/selector-catalogo";
import { VisorFuente } from "@/features/requisitos/components/visor-fuente";
import { listarCatalogo } from "@/features/requisitos/data/listar-catalogo";
import { catalogoSchema } from "@/features/requisitos/schemas";
import { prepararFuentes } from "@/features/requisitos/server/fuentes";
import { requireUser } from "@/lib/auth";

function nombreLista({ modalidad, opcion, fase }: Catalogo) {
  return `${MODALIDADES_PROYECTO[modalidad].nombre}, ${OPCIONES_VINCULACION[opcion].nombre}, ${FASES_PROYECTO[fase].nombre}`;
}

async function Catalogo({ searchParams }: { searchParams: PageProps<"/requisitos">["searchParams"] }) {
  const usuario = await requireUser();
  const params = await searchParams;
  const parsed = catalogoSchema.safeParse(params);
  const catalogo = parsed.success ? parsed.data : CATALOGOS[0];
  const requisitos = await listarCatalogo(catalogo);
  const fuente = typeof params.fuente === "string" ? params.fuente : undefined;
  const { fuentes, listaId, actual, bloques, numerales } = await prepararFuentes(
    catalogo,
    fuente,
    requisitos.map((r) => r.codigo),
  );

  return (
    <>
      <SelectorCatalogo actual={catalogo} />
      <EspacioRequisitos
        numerales={numerales}
        lista={
          <CatalogoRequisitos catalogo={catalogo} nombreLista={nombreLista(catalogo)} requisitos={requisitos} admin={usuario.admin} />
        }
        visor={<VisorFuente catalogo={catalogo} fuentes={fuentes} listaId={listaId} actual={actual} bloques={bloques} />}
      />
    </>
  );
}

function Cargando() {
  return (
    <>
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="sr-only">Cargando requisitos</span>
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-9 w-60" />
      </div>
      <div className="grid shrink-0 items-start gap-5 lg:grid-cols-2">
        <PanelCarga className="divide-y">
          <div className="px-4 py-3"><Skeleton className="h-5 w-3/5" /></div>
          <div className="bg-muted/40"><Filas cantidad={1} /></div>
          <Filas cantidad={10} icono />
        </PanelCarga>
        <PanelCarga className="lg:h-[calc(100svh-4rem)]">
          <div className="border-b pt-3">
            <Skeleton className="mx-4 h-9" />
            <Filas cantidad={1} icono />
          </div>
          <TextoCarga />
        </PanelCarga>
      </div>
    </>
  );
}

export default function RequisitosPage({ searchParams }: PageProps<"/requisitos">) {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Requisitos" hoverRefold refoldRadius={60} />
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Las listas de verificación con que el agente evalúa cada expediente, junto al documento de la ART de donde salen. Elige un
          requisito para verlo en la lista original. Un cambio aplica desde la próxima evaluación.
        </p>
      </div>
      <Suspense fallback={<Cargando />}>
        <Catalogo searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
