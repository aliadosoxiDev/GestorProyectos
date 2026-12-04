import { Suspense } from "react";
import type { Modalidad } from "@/db/schema";
import { FoldText } from "@/components/ui/fold-text";
import { Skeleton } from "@/components/ui/skeleton";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { RequisitosExpediente } from "@/features/evaluaciones/components/requisitos-expediente";
import { listarRequisitos } from "@/features/evaluaciones/data/listar-requisitos";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Nuevo proyecto" };

async function Requisitos({ modalidad }: { modalidad: Modalidad }) {
  await requireUser();
  return <RequisitosExpediente requisitos={await listarRequisitos(modalidad)} />;
}

/** El panel de cada modalidad se arma en el servidor y el asistente muestra el de la elegida. */
function panelRequisitos(modalidad: Modalidad) {
  return (
    <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
      <Requisitos modalidad={modalidad} />
    </Suspense>
  );
}

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">
        <FoldText text="Nuevo proyecto" hoverRefold refoldRadius={60} />
      </h1>
      <AsistenteProyecto
        requisitos={{
          oxi_reconstruccion: panelRequisitos("oxi_reconstruccion"),
          oxi_tradicional: panelRequisitos("oxi_tradicional"),
        }}
        evaluarProyecto={solicitarEvaluacion}
      />
    </div>
  );
}
