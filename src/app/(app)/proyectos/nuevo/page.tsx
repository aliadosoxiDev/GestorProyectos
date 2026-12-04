import { cache, Suspense, type ReactNode } from "react";
import { FoldText } from "@/components/ui/fold-text";
import { Skeleton } from "@/components/ui/skeleton";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { RequisitosExpediente } from "@/features/evaluaciones/components/requisitos-expediente";
import { listarRequisitos } from "@/features/evaluaciones/data/listar-requisitos";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";
import { CATALOGOS, claveCatalogo, type Catalogo, type ClaveCatalogo } from "@/features/proyectos/catalogo";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Nuevo proyecto" };

/** Los paneles de una misma petición comparten la consulta. */
const catalogos = cache(listarRequisitos);

async function Requisitos({ catalogo }: { catalogo: Catalogo }) {
  await requireUser();
  const clave = claveCatalogo(catalogo);
  return <RequisitosExpediente requisitos={(await catalogos()).filter((r) => claveCatalogo(r) === clave)} />;
}

/** El panel de cada catálogo (modalidad, opción y fase) se arma en el servidor y el asistente muestra el del elegido. */
const panelesRequisitos = Object.fromEntries(
  CATALOGOS.map((c) => [
    claveCatalogo(c),
    <Suspense key={claveCatalogo(c)} fallback={<Skeleton className="h-72 rounded-2xl" />}>
      <Requisitos catalogo={c} />
    </Suspense>,
  ]),
) as Record<ClaveCatalogo, ReactNode>;

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">
        <FoldText text="Nuevo proyecto" hoverRefold refoldRadius={60} />
      </h1>
      <AsistenteProyecto requisitos={panelesRequisitos} evaluarProyecto={solicitarEvaluacion} />
    </div>
  );
}
