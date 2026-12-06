import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AlertTriangle, ArrowRight, Lightbulb } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { z } from "zod";
import { AutoRefresco } from "@/components/auto-refresco";
import { ChatOxia } from "@/features/chat/components/chat-oxia";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { BotonEvaluar } from "@/features/evaluaciones/components/acciones-evaluacion";
import { PanelEvaluacion, PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { SeccionPaso } from "@/features/evaluaciones/components/ruta-pasos";
import { evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { evaluacionDesactualizada, pasosDelProyecto } from "@/features/evaluaciones/pasos";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { catalogoDe } from "@/features/proyectos/clasificacion";
import { FichaProyecto } from "@/features/proyectos/components/ficha-proyecto";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { documentoDeReferencia } from "@/features/referencia/server/referencia";
import { requireUser } from "@/lib/auth";

async function DetalleProyecto({ params }: { params: PageProps<"/proyectos/[id]">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, modelos] = await Promise.all([obtenerProyecto(id), modelosChat()]);
  if (!proyecto) notFound();

  const evaluacion = proyecto.evaluaciones[0];
  const procesando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const hayDocumentos = proyecto.documentos.length > 0;
  const [pasoExpediente, pasoEvaluacion, pasoRevision] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion });
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });
  // Con un resultado vigente, volver a evaluar pasa a segundo plano.
  const resultadoVigente = Boolean(evaluacion) && !procesando && evaluacion?.estado !== "fallida" && !desactualizada;

  const catalogo = catalogoDe(proyecto);
  const enIdeacion = proyecto.estado === "ideacion";
  const radicado = proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo ? { ...catalogo, radicadoEn: proyecto.radicadoEn } : null;

  // En pantallas anchas Hugo ocupa un panel a la derecha con todo el alto y el
  // detalle se desplaza por su cuenta. En pantallas angostas va debajo.
  return (
    <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
      <div className="scroll-sutil min-w-0 flex-1 lg:overflow-y-auto">
        <AutoRefresco activo={procesando} />
        <FichaProyecto proyecto={proyecto} />

        <div className="mx-auto w-full max-w-5xl pt-8 lg:px-6 lg:pb-8">
          {enIdeacion && <AvisoIdeacion proyectoId={proyecto.id} />}
          {radicado && (
            <div className="mb-8">
              <PlazoRevision {...radicado} />
            </div>
          )}
          {/* Sin espacio entre pasos: la línea que los une debe ser continua. */}
          <div>
            <SeccionPaso
              paso={pasoExpediente}
              descripcion="Los soportes que el agente va a revisar: cartas, certificaciones, estudios y documentos técnicos."
            >
              <ExpedienteProyecto
                proyectoId={proyecto.id}
                documentos={proyecto.documentos.map((documento) => ({
                  id: documento.id,
                  nombre: documento.nombre,
                  mimeType: documento.mimeType,
                  tamanoBytes: documento.tamanoBytes,
                  esReferencia: Boolean(documentoDeReferencia(documento.texto?.sha256)),
                }))}
              />
            </SeccionPaso>

            <SeccionPaso
              paso={pasoEvaluacion}
              descripcion="El agente contrasta el expediente con el catálogo de requisitos de la modalidad."
              accion={
                !procesando && !enIdeacion && (
                  <BotonEvaluar
                    proyectoId={proyecto.id}
                    deshabilitado={!hayDocumentos}
                    secundario={resultadoVigente}
                    etiqueta={evaluacion ? "Volver a evaluar" : "Evaluar completitud"}
                  />
                )
              }
            >
              <div className="space-y-3">
                {desactualizada && (
                  <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    Subiste documentos después de esta evaluación. Vuelve a evaluar para que el resultado los tenga en cuenta.
                  </p>
                )}
                <PanelEvaluacion evaluacion={evaluacion} tieneDocumentos={hayDocumentos} />
              </div>
            </SeccionPaso>

            <SeccionPaso
              paso={pasoRevision}
              descripcion="Con el resultado a la vista, decide si el expediente pasa a formulación."
              ultimo
            >
              <PanelRevision evaluacion={evaluacion} />
            </SeccionPaso>
          </div>
        </div>
      </div>
      <aside className="h-[36rem] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white lg:h-auto lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l xl:w-[30rem] dark:border-white/10 dark:bg-[#0d0e12]">
        <ChatOxia
          key={proyecto.id}
          proyectoId={proyecto.id}
          inicial={{ id: crypto.randomUUID(), mensajes: [] }}
          tieneDocumentos={hayDocumentos}
          modelos={modelos}
        />
      </aside>
    </div>
  );
}

/** En ideación no hay catálogo con qué evaluar: se invita a completar la clasificación para pasar a estructuración. */
function AvisoIdeacion({ proyectoId }: { proyectoId: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-200">
      <p className="flex items-start gap-2">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-violet-600 dark:text-violet-400" />
        El proyecto está en Ideación. Puedes ir subiendo soportes. Para que Hugo evalúe el expediente, pásalo a Estructuración y elige su
        clasificación normativa.
      </p>
      <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ size: "sm" })}>
        Pasar a estructuración
        <ArrowRight />
      </Link>
    </div>
  );
}

export default function ProyectoPage(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando proyecto…</p>}>
      <DetalleProyecto params={props.params} />
    </Suspense>
  );
}
