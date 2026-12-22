import { CargaAsistente } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Lightbulb } from "lucide-react";
import { z } from "zod";
import { FoldText } from "@/components/ui/fold-text";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { panelesRequisitos } from "@/features/evaluaciones/server/paneles-requisitos";
import { completarConIdea } from "@/features/ideacion/domain/clasificacion-sugerida";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { AsistenteProyecto } from "@/features/proyectos/components/asistente-proyecto";
import { datosParaEstructurar } from "@/features/proyectos/components/asistente/formulario";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Pasar a estructuración" };

/**
 * Abre el asistente sobre un proyecto en ideación para completar la
 * clasificación normativa. Sin idea aprobada vuelve a la ficha de la idea: ninguna
 * etapa se salta.
 */
async function Estructurar({ params }: { params: PageProps<"/proyectos/[id]/estructurar">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, idea] = await Promise.all([obtenerProyecto(id), obtenerIdeaAprobada(id)]);
  if (!proyecto) notFound();
  if (proyecto.estado !== "ideacion") redirect(`/proyectos/${id}`);
  if (!idea) redirect(rutaEscritorio(id, "idea", "ficha"));

  // Lo que el equipo no eligió se completa con la clasificación de la idea aprobada.
  const base = datosParaEstructurar(proyecto);
  const { datos, completados } = idea.perfil ? completarConIdea(base, idea.perfil.clasificacion) : { datos: base, completados: [] };

  return (
    <>
      {completados.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-200">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" />
          Hugo precargó la clasificación de la idea aprobada. Revísala antes de guardar.
        </p>
      )}
      <AsistenteProyecto
      requisitos={panelesRequisitos}
      evaluarProyecto={solicitarEvaluacion}
      retomado={{
        id: proyecto.id,
        datos,
        documentos: proyecto.documentos.map(({ id, nombre, mimeType, tamanoBytes }) => ({ id, nombre, mimeType, tamanoBytes })),
      }}
      />
    </>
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
      <Suspense fallback={<CargaAsistente />}>
        <Estructurar params={props.params} />
      </Suspense>
    </div>
  );
}
