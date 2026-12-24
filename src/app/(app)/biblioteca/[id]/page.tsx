import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Lineas, PanelCarga, Skeleton, TextoCarga } from "@/components/ui/skeleton";
import { DetalleDocumento } from "@/features/biblioteca/components/detalle-documento";
import { CATEGORIAS_DE_APRENDIZAJE } from "@/features/biblioteca/domain/categorias";
import { AprenderDeDocumento } from "@/features/criterios/components/aprender-de-documento";
import { fuenteDeDocumento } from "@/features/criterios/domain/fuente";
import { filtroBibliotecaSchema, paginaDocumentoSchema } from "@/features/biblioteca/schemas";
import { prepararDetalleBiblioteca } from "@/features/biblioteca/server/biblioteca";
import { requireUser } from "@/lib/auth";

async function Contenido({
  params,
  searchParams,
}: {
  params: PageProps<"/biblioteca/[id]">["params"];
  searchParams: PageProps<"/biblioteca/[id]">["searchParams"];
}) {
  const usuario = await requireUser();
  const { id } = await params;
  const crudos = await searchParams;
  const filtro = filtroBibliotecaSchema.parse(crudos);
  const detalle = await prepararDetalleBiblioteca(id);
  if (!detalle) notFound();

  // Hugo aprende de los proyectos de ejemplo, los aprobados de otras firmas y las observaciones
  // de los ministerios: los demás documentos no traen criterios de una línea.
  const aprendible = (CATEGORIAS_DE_APRENDIZAJE as readonly string[]).includes(detalle.archivo.categoria);
  return (
    <DetalleDocumento
      archivo={detalle.archivo}
      bloques={detalle.bloques}
      filtro={filtro}
      pagina={paginaDocumentoSchema.parse(crudos.pagina)}
      admin={usuario.admin}
      acciones={
        usuario.admin && aprendible ? (
          <AprenderDeDocumento
            documento={detalle.archivo.id}
            titulo={detalle.archivo.titulo}
            fuente={fuenteDeDocumento(detalle.archivo)}
            listo={!detalle.archivo.subido || detalle.archivo.subido.estado === "texto"}
          />
        ) : null
      }
    />
  );
}

function Cargando() {
  return (
    <div role="status" className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <span className="sr-only">Cargando documento</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-6 w-48 rounded-full" />
      </div>
      <PanelCarga className="shrink-0 p-5">
        <div className="flex gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Lineas anchos={["92%", "44%"]} />
          </div>
        </div>
        <div className="mt-5 grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => <Lineas key={i} anchos={["45%", "76%"]} />)}
        </div>
      </PanelCarga>
      <PanelCarga className="h-[76svh] min-h-[32rem] shrink-0">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-9 w-72" />
        </div>
        <TextoCarga />
      </PanelCarga>
    </div>
  );
}

export default function DocumentoBibliotecaPage({
  params,
  searchParams,
}: PageProps<"/biblioteca/[id]">) {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido params={params} searchParams={searchParams} />
    </Suspense>
  );
}
