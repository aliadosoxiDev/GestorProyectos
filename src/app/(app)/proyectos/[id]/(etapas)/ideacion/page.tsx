import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, Lightbulb } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { datosFormatos, formatosDelProyecto } from "@/features/formatos/catalogo";
import { PanelFormatos } from "@/features/formatos/components/panel-formatos";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { PanelIdea } from "@/features/ideacion/components/panel-idea";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/etapas";
import { documentosExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Ideación" };

/** Ideación: Hugo propone la idea del proyecto, el validador la revisa y se arma el expediente. */
async function Ideacion({ params }: { params: PageProps<"/proyectos/[id]/ideacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, ideacion, aprobada, formatos] = await Promise.all([
    obtenerProyecto(id),
    obtenerUltimaIdeacion(id),
    obtenerIdeaAprobada(id),
    listarFormatos(id),
  ]);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("ideacion", proyecto.estado)) redirect(rutaProyecto(proyecto));
  const enIdeacion = proyecto.estado === "ideacion";
  const diferidos = aprobada?.perfil ? formatosDelProyecto(datosFormatos(proyecto, aprobada.perfil), aprobada.perfil).diferidos : [];

  return (
    <div className="space-y-8">
      {enIdeacion && <AvisoIdeacion proyectoId={proyecto.id} />}
      <SeccionEtapa
        id="idea"
        titulo="Idea del proyecto"
        descripcion="El perfil del proyecto según la MGA: problema, objetivos, alternativa y clasificación normativa, con las fuentes de cada dato."
      >
        <PanelIdea proyectoId={proyecto.id} ideacion={ideacion} editable={enIdeacion} />
      </SeccionEtapa>
      <SeccionEtapa
        id="formatos"
        titulo="Formatos del expediente"
        descripcion="Los formatos de la ART que Hugo llena con la idea aprobada. Los completos están listos y los borradores dicen qué dato falta conseguir."
      >
        <PanelFormatos proyectoId={proyecto.id} formatos={formatos} diferidos={diferidos} ideaAprobada={Boolean(aprobada)} />
      </SeccionEtapa>
      <SeccionEtapa
        id="expediente"
        titulo="Expediente"
        descripcion="Los soportes del proyecto: cartas, certificaciones, estudios y documentos técnicos. Se arma aquí y en Estructuración Hugo lo revisa contra los requisitos."
      >
        <ExpedienteProyecto proyectoId={proyecto.id} documentos={documentosExpediente(proyecto)} />
      </SeccionEtapa>
    </div>
  );
}

/** En ideación no hay catálogo con qué evaluar: se invita a completar la clasificación para pasar a estructuración. */
function AvisoIdeacion({ proyectoId }: { proyectoId: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-200">
      <p className="flex items-start gap-2">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" />
        Pide a Hugo la idea del proyecto y arma el expediente. Para que Hugo lo evalúe, pasa el proyecto a Estructuración y confirma su clasificación normativa.
      </p>
      <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ size: "sm" })}>
        Pasar a estructuración
        <ArrowRight />
      </Link>
    </div>
  );
}

export default function IdeacionPage(props: PageProps<"/proyectos/[id]/ideacion">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando ideación…</p>}>
      <Ideacion params={props.params} />
    </Suspense>
  );
}
