import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, CheckCircle2, Lightbulb } from "lucide-react";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import type { FormatoLlenado, Ideacion as IdeacionRegistro } from "@/db/schema";
import { datosFormatos, formatosDelProyecto } from "@/features/formatos/catalogo";
import { PanelFormatos } from "@/features/formatos/components/panel-formatos";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { originalesSubidos } from "@/features/formatos/server/originales";
import { formatosEnProceso } from "@/features/formatos/estados";
import { PanelIdea } from "@/features/ideacion/components/panel-idea";
import { PasoIdeacion, type EstadoPasoIdeacion } from "@/features/ideacion/components/paso-ideacion";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "@/features/ideacion/estados";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente-proyecto";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/etapas";
import { documentosExpediente } from "@/features/proyectos/server/documentos-expediente";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Ideación" };

function estadoPasoIdea(ideacion: IdeacionRegistro | undefined): { estado: EstadoPasoIdeacion; detalle: string } {
  if (!ideacion) return { estado: "actual", detalle: "Lista para idear" };
  if (ideacion.estado === "esperando_respuestas") return { estado: "actual", detalle: "Hugo tiene preguntas" };
  if (ideacionVencida(ideacion)) return { estado: "alerta", detalle: "Sin avance, intenta de nuevo" };
  if (ideacionEnProceso(ideacion.estado)) {
    return { estado: "actual", detalle: PASOS_EN_PROCESO[ideacion.estado as keyof typeof PASOS_EN_PROCESO] ?? "Trabajando" };
  }
  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return { estado: "alerta", detalle: "Falló, intenta de nuevo" };
  }
  if (ideacion.estado === "esperando_revision") return { estado: "actual", detalle: "Espera tu revisión" };
  if (ideacion.estado === "rechazada") return { estado: "alerta", detalle: "Ajustes solicitados" };
  return { estado: "hecho", detalle: "Aprobada" };
}

function estadoPasoFormatos(
  aprobada: boolean,
  formatos: Pick<FormatoLlenado, "estado" | "pendientes" | "updatedAt">[],
): { estado: EstadoPasoIdeacion; detalle: string } {
  if (!aprobada) return { estado: "pendiente", detalle: "Al aprobar la idea" };
  if (formatos.length === 0) return { estado: "actual", detalle: "Pendiente de generar" };
  if (formatosEnProceso(formatos)) return { estado: "actual", detalle: "Hugo está llenando" };
  const listos = formatos.filter((f) => f.estado === "listo").length;
  const completos = formatos.filter((f) => f.estado === "listo" && f.pendientes.length === 0).length;
  if (listos === formatos.length) {
    return {
      estado: "hecho",
      detalle: completos === formatos.length ? `${completos} completos` : `${listos} en el expediente`,
    };
  }
  return { estado: "alerta", detalle: "Revisa los formatos" };
}

/** Ideación: insumos iniciales, propuesta de idea con Hugo y formatos del expediente. */
async function Ideacion({ params }: { params: PageProps<"/proyectos/[id]/ideacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, ideacion, aprobada, formatos, subidos] = await Promise.all([
    obtenerProyecto(id),
    obtenerUltimaIdeacion(id),
    obtenerIdeaAprobada(id),
    listarFormatos(id),
    originalesSubidos(),
  ]);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("ideacion", proyecto.estado)) redirect(rutaProyecto(proyecto));

  const enIdeacion = proyecto.estado === "ideacion";
  const docs = documentosExpediente(proyecto);
  const hayAprobada = Boolean(aprobada);
  const diferidos = aprobada?.perfil ? formatosDelProyecto(datosFormatos(proyecto, aprobada.perfil), aprobada.perfil, new Set(subidos.keys())).diferidos : [];

  const pasoIdea = estadoPasoIdea(ideacion);
  const pasoFormatos = estadoPasoFormatos(hayAprobada, formatos);
  const detalleExpediente =
    docs.length === 0 ? "Opcional para empezar" : docs.length === 1 ? "1 documento cargado" : `${docs.length} documentos cargados`;

  return (
    <div className="space-y-8">
      {enIdeacion && <AvisoIdeacion proyectoId={proyecto.id} listaParaEstructurar={hayAprobada} />}

      <div>
        <PasoIdeacion
          id="expediente"
          numero={1}
          titulo="Contexto e insumos"
          descripcion="Sube cartas, estudios o notas previas si ya los tienes. Hugo los lee antes de proponer la idea."
          estado={docs.length > 0 || Boolean(ideacion) ? "hecho" : "actual"}
          detalleEstado={detalleExpediente}
          plegable
          abiertoPorDefecto={!ideacion}
        >
          <ExpedienteProyecto proyectoId={proyecto.id} documentos={docs} />
        </PasoIdeacion>

        <PasoIdeacion
          id="idea"
          numero={2}
          titulo="Idea del proyecto"
          descripcion="Perfil MGA propuesto por Hugo, validado por un segundo agente y listo para tu revisión."
          estado={pasoIdea.estado}
          detalleEstado={pasoIdea.detalle}
        >
          <PanelIdea proyectoId={proyecto.id} ideacion={ideacion} editable={enIdeacion} />
        </PasoIdeacion>

        <PasoIdeacion
          id="formatos"
          numero={3}
          titulo="Formatos del expediente"
          descripcion="Plantilla MGA, matriz de riesgos, carta y certificados que Hugo prepara a partir de la idea aprobada."
          estado={pasoFormatos.estado}
          detalleEstado={pasoFormatos.detalle}
          plegable={!hayAprobada}
          abiertoPorDefecto={hayAprobada}
          ultimo
        >
          <PanelFormatos proyectoId={proyecto.id} formatos={formatos} diferidos={diferidos} ideaAprobada={hayAprobada} />
        </PasoIdeacion>
      </div>
    </div>
  );
}

/** Invita a pasar a Estructuración según si la idea ya quedó aprobada o sigue en preparación. */
function AvisoIdeacion({ proyectoId, listaParaEstructurar }: { proyectoId: string; listaParaEstructurar: boolean }) {
  if (listaParaEstructurar) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-100">
        <p className="flex items-start gap-2.5">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            La idea está aprobada. Cuando quieras evaluar el expediente en Estructuración, su clasificación normativa quedará precargada.
          </span>
        </p>
        <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ size: "sm" })}>
          Pasar a estructuración
          <ArrowRight />
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
      <p className="flex items-center gap-2">
        <Lightbulb size={15} className="shrink-0 text-violet-600 dark:text-violet-400" />
        <span>Construye la idea con Hugo antes de evaluar requisitos en Estructuración.</span>
      </p>
      <Link href={`/proyectos/${proyectoId}/estructurar`} className={buttonVariants({ variant: "outline", size: "sm" })}>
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
