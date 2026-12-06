import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DetalleDocumento } from "@/features/biblioteca/components/detalle-documento";
import { filtroBibliotecaSchema } from "@/features/biblioteca/schemas";
import { obtenerDocumentoBiblioteca } from "@/features/biblioteca/server/biblioteca";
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
  const filtro = filtroBibliotecaSchema.parse(await searchParams);
  const detalle = await obtenerDocumentoBiblioteca(id);
  if (!detalle) notFound();

  return <DetalleDocumento archivo={detalle.archivo} bloques={detalle.bloques} filtro={filtro} admin={usuario.admin} />;
}

function Cargando() {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <Skeleton className="h-5 w-44 rounded-md" />
      <Skeleton className="h-44 rounded-2xl" />
      <Skeleton className="h-[34rem] rounded-2xl" />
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
