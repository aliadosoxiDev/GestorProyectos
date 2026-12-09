import { AlertCircle, CheckCircle2, Circle, Globe, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import { CLASE_COMPOSITOR_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo-identidad";
import { OrbeOxia } from "@/components/orbe-oxia";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { Ideacion } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "../estados";
import { CancelarIdea, SolicitarIdea } from "./acciones-idea";
import { MesaIdeacion } from "./mesa-ideacion";
import { PreguntasIdea } from "./preguntas-idea";

/**
 * La idea del proyecto: lanzarla, seguir a los agentes mientras trabajan y
 * revisar lo que propusieron. `editable` es false fuera de ideación: la idea
 * queda solo para consulta.
 */
export function PanelIdea({
  proyectoId,
  ideacion,
  editable,
}: {
  proyectoId: string;
  ideacion: Ideacion | undefined;
  editable: boolean;
}) {
  if (!ideacion) {
    if (!editable) return <p className="text-sm text-slate-500 dark:text-slate-400">Este proyecto no pasó por el agente de ideación.</p>;
    return (
      <div className="relative isolate">
        <HaloHugo />
        <div className={cn(CLASE_COMPOSITOR_HUGO, "space-y-4 p-5")}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MarcaHugo />
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-white/5">
                <Globe size={11} />
                Investiga territorio
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-white/5">
                <Sparkles size={11} />
                Arma perfil MGA
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-white/5">
                <ShieldCheck size={11} />
                Valida coherencia
              </span>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Hugo investiga el territorio en internet, lee lo que hayas subido al expediente y propone el perfil MGA con problema,
            objetivos, alternativa y clasificación normativa. Si algo cambia la idea de fondo, te pregunta antes. Un segundo agente
            la valida antes de que la revises.
          </p>

          <SolicitarIdea proyectoId={proyectoId} />
        </div>
      </div>
    );
  }

  if (ideacion.estado === "esperando_respuestas" && ideacion.preguntas) {
    return <PreguntasIdea ideacionId={ideacion.id} preguntas={ideacion.preguntas} editable={editable} />;
  }

  if (ideacionVencida(ideacion)) {
    return (
      <AlertaReintento
        proyectoId={proyectoId}
        editable={editable}
        tono="alerta"
        mensaje="Hugo dejó de avanzar hace más de una hora. Vuelve a pedir la idea y se descarta esta corrida."
      />
    );
  }

  if (ideacionEnProceso(ideacion.estado)) return <EnProceso ideacion={ideacion} editable={editable} />;

  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return (
      <AlertaReintento
        proyectoId={proyectoId}
        editable={editable}
        tono="error"
        mensaje={`La ideación falló: ${ideacion.error ?? "ocurrió un error inesperado."}`}
      />
    );
  }

  const fechaTexto = (ideacion.revisadaEn ?? ideacion.createdAt).toLocaleString("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <MesaIdeacion
      proyectoId={proyectoId}
      ideacion={{ ...ideacion, perfil: ideacion.perfil, validacion: ideacion.validacion }}
      editable={editable}
      fechaTexto={fechaTexto}
    />
  );
}

const ESTILOS_ALERTA = {
  alerta: {
    caja: "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-950/40",
    icono: "text-amber-600 dark:text-amber-400",
    texto: "text-amber-900 dark:text-amber-200",
  },
  error: {
    caja: "border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-950/40",
    icono: "text-red-600 dark:text-red-400",
    texto: "text-red-800 dark:text-red-200",
  },
} as const;

function AlertaReintento({
  proyectoId,
  editable,
  tono,
  mensaje,
}: {
  proyectoId: string;
  editable: boolean;
  tono: keyof typeof ESTILOS_ALERTA;
  mensaje: string;
}) {
  const estilo = ESTILOS_ALERTA[tono];
  return (
    <div className="space-y-4">
      <div className={cn("flex items-start gap-3 rounded-2xl border p-4", estilo.caja)}>
        <AlertCircle size={16} className={cn("mt-0.5 shrink-0", estilo.icono)} />
        <p className={cn("text-sm", estilo.texto)}>{mensaje}</p>
      </div>
      {editable && (
        <div className="relative isolate">
          <HaloHugo />
          <div className={cn(CLASE_COMPOSITOR_HUGO, "space-y-4 p-5")}>
            <MarcaHugo />
            <SolicitarIdea proyectoId={proyectoId} />
          </div>
        </div>
      )}
    </div>
  );
}

const PASOS = ["investigando", "ideando", "validando"] as const;
const ETIQUETAS_CORTAS: Record<(typeof PASOS)[number], string> = {
  investigando: "1. Investigación",
  ideando: "2. Perfil MGA",
  validando: "3. Validación",
};

function EnProceso({ ideacion, editable }: { ideacion: Ideacion; editable: boolean }) {
  const actual = PASOS.indexOf(ideacion.estado as (typeof PASOS)[number]);
  const etiquetaActual =
    ideacion.estado === "pendiente"
      ? PASOS_EN_PROCESO.pendiente
      : PASOS_EN_PROCESO[ideacion.estado as (typeof PASOS)[number]] ?? "Hugo está trabajando";

  const pasosTrazados =
    actual >= 0 ? PASOS.slice(0, actual + 1).map((paso) => PASOS_EN_PROCESO[paso]) : ["Preparando la solicitud"];
  const progreso = actual >= 0 ? Math.round(((actual + 0.5) / PASOS.length) * 100) : 10;

  return (
    <div className="relative isolate">
      <HaloHugo />
      <div className={cn(CLASE_COMPOSITOR_HUGO, "space-y-4 p-5")}>
        <AutoRefresco activo />

        <div className="flex items-start gap-3.5">
          <OrbeOxia className="mt-0.5 size-10" />
          <div className="min-w-0 flex-1 space-y-1">
            <ThoughtLine
              working
              label={etiquetaActual}
              steps={pasosTrazados}
              collapsible={false}
              fontSize={15}
              glyph="none"
            />
            {ideacion.rondas > 1 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                El validador devolvió la primera versión. Hugo la corrige con sus observaciones.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-white/10">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500 transition-all duration-700"
              style={{ width: `${progreso}%` }}
            />
          </div>
          <ol className="grid gap-2 sm:grid-cols-3">
            {PASOS.map((paso, i) => {
              const hecho = actual > i;
              const activo = actual === i;
              return (
                <li
                  key={paso}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs transition-colors",
                    activo && "bg-blue-50 font-medium text-blue-800 dark:bg-blue-500/15 dark:text-blue-200",
                    hecho && "bg-emerald-50/70 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
                    !hecho && !activo && "text-slate-400 dark:text-slate-500",
                  )}
                >
                  {hecho ? (
                    <CheckCircle2 size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : activo ? (
                    <Loader2 size={14} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Circle size={14} className="shrink-0 text-slate-300 dark:text-slate-600" />
                  )}
                  <span className="truncate">{ETIQUETAS_CORTAS[paso]}</span>
                </li>
              );
            })}
          </ol>
          {editable && (
            <div className="flex justify-end pt-1">
              <CancelarIdea ideacionId={ideacion.id} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
