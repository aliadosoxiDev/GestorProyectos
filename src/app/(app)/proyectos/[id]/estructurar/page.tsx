import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { FoldText } from "@/components/ui/fold-text";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { panelesRequisitos } from "@/features/evaluaciones/server/paneles-requisitos";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";
import { datosParaEstructurar } from "@/features/proyectos/components/asistente/formulario";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Pasar a estructuración" };

/** Abre el asistente sobre un proyecto en ideación para completar la clasificación normativa. */
async function Estructurar({ params }: { params: PageProps<"/proyectos/[id]/estructurar">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyecto(id);
  if (!proyecto) notFound();
  if (proyecto.estado !== "ideacion") redirect(`/proyectos/${id}`);

  return (
    <AsistenteProyecto
      requisitos={panelesRequisitos}
      evaluarProyecto={solicitarEvaluacion}
      retomado={{
        id: proyecto.id,
        datos: datosParaEstructurar(proyecto),
        documentos: proyecto.documentos.map(({ id, nombre, mimeType, tamanoBytes }) => ({ id, nombre, mimeType, tamanoBytes })),
      }}
    />
  );
}

export default function EstructurarPage(props: PageProps<"/proyectos/[id]/estructurar">) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">
          <FoldText text="Pasar a estructuración" hoverRefold refoldRadius={60} />
        </h1>
        <p className="text-sm text-muted-foreground">
          Completa la clasificación normativa y la entidad beneficiaria. Al guardar, el proyecto pasa a Estructuración y Hugo puede evaluar el expediente.
        </p>
      </div>
      <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando proyecto…</p>}>
        <Estructurar params={props.params} />
      </Suspense>
    </div>
  );
}
