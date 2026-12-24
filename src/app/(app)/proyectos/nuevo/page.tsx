import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { panelesRequisitos } from "@/features/evaluaciones/server/paneles-requisitos";
import { idearConExpediente } from "@/features/ideacion/actions";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";
import { correoCuentaServicio } from "@/features/expediente/server/google-drive";
import { pickerDriveDisponible } from "@/features/expediente/server/google-drive-oauth";

export const metadata = { title: "Nuevo proyecto" };

export default function NuevoProyectoPage() {
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3">
      <h1 className="shrink-0 text-xl font-semibold">
        <FoldText text="Nuevo proyecto" hoverRefold refoldRadius={60} />
      </h1>
      <Suspense fallback={<p>Preparando la ficha…</p>}><NuevoProyecto /></Suspense>
    </div>
  );
}

async function NuevoProyecto() {
  const usuario = await requireUser();
  return (
    <AsistenteProyecto
      usuarioId={usuario.id}
      correoDrive={correoCuentaServicio()}
      pickerDriveDisponible={pickerDriveDisponible()}
      requisitos={panelesRequisitos}
      evaluarProyecto={solicitarEvaluacion}
      idearProyecto={idearConExpediente}
    />
  );
}
