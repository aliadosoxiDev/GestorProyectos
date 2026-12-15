import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { panelesRequisitos } from "@/features/evaluaciones/server/paneles-requisitos";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";

export const metadata = { title: "Nuevo proyecto" };

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold">
        <FoldText text="Nuevo proyecto" hoverRefold refoldRadius={60} />
      </h1>
      <Suspense fallback={<p>Preparando la ficha…</p>}><NuevoProyecto /></Suspense>
    </div>
  );
}

async function NuevoProyecto() {
  const usuario = await requireUser();
  return <AsistenteProyecto usuarioId={usuario.id} requisitos={panelesRequisitos} evaluarProyecto={solicitarEvaluacion} />;
}
