import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { FileText } from "lucide-react";
import { z } from "zod";
import { catalogoDe } from "@/features/proyectos/clasificacion";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/etapas";
import { documentosExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Formulación" };

/** Formulación: se redacta el documento técnico. Por ahora solo muestra el expediente y la radicación. */
async function Formulacion({ params }: { params: PageProps<"/proyectos/[id]/formulacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const proyecto = await obtenerProyecto(id);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("formulacion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const catalogo = catalogoDe(proyecto);
  const radicado = proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo ? { ...catalogo, radicadoEn: proyecto.radicadoEn } : null;

  return (
    <div className="space-y-10">
      {radicado && <PlazoRevision {...radicado} />}
      <SeccionEtapa id="documento-tecnico" titulo="Documento técnico" descripcion="El entregable de esta etapa, redactado con ayuda del agente de formulación.">
        <div className="flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-sm text-slate-600 dark:border-white/15 dark:bg-white/[0.02] dark:text-slate-300">
          <FileText size={18} className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500" />
          <p>
            Próximamente. Aquí el agente de formulación va a redactar el documento técnico a partir de la ficha, el expediente y el resultado de la
            estructuración.
          </p>
        </div>
      </SeccionEtapa>
      <SeccionEtapa id="expediente" titulo="Expediente" descripcion="Los soportes que se reunieron y evaluaron en las etapas anteriores.">
        <ExpedienteProyecto proyectoId={proyecto.id} documentos={documentosExpediente(proyecto)} />
      </SeccionEtapa>
    </div>
  );
}

export default function FormulacionPage(props: PageProps<"/proyectos/[id]/formulacion">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando formulación…</p>}>
      <Formulacion params={props.params} />
    </Suspense>
  );
}
