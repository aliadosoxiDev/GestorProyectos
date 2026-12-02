import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RequisitosExpediente } from "@/features/evaluaciones/components/requisitos-expediente";
import { listarRequisitos } from "@/features/evaluaciones/data/listar-requisitos";
import { requireUser } from "@/lib/auth";
import { AsistenteProyecto } from "./asistente-proyecto";

export const metadata = { title: "Nuevo proyecto" };

async function Requisitos() {
  await requireUser();
  return <RequisitosExpediente requisitos={await listarRequisitos("oxi_reconstruccion")} />;
}

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">Nuevo proyecto</h1>
      <AsistenteProyecto
        requisitos={
          <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
            <Requisitos />
          </Suspense>
        }
      />
    </div>
  );
}
