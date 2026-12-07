import { AlertCircle, CheckCircle2, Circle, Globe, Loader2, PencilLine, ShieldAlert, ShieldCheck } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import { MarkdownIA } from "@/components/markdown-ia";
import type { Ideacion, SeveridadObservacion, ValidacionIdea } from "@/db/schema";
import { ideacionEnProceso, PASOS_EN_PROCESO } from "../estados";
import { ASPECTOS_VALIDACION, type AspectoValidacion } from "../schemas";
import { MAX_RONDAS } from "../validacion";
import { RevisionIdea, SolicitarIdea } from "./acciones-idea";
import { VistaPerfilIdea } from "./perfil-idea";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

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
      <div className={`${TARJETA} space-y-4`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Hugo investiga el territorio en internet, lee lo que hayas subido y propone el perfil del proyecto con su problema,
          objetivos, alternativa y clasificación normativa. Un segundo agente lo valida antes de que lo revises.
        </p>
        <SolicitarIdea proyectoId={proyectoId} />
      </div>
    );
  }

  if (ideacionEnProceso(ideacion.estado)) return <EnProceso ideacion={ideacion} />;

  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <p className="text-sm text-red-800 dark:text-red-200">
            La ideación falló: {ideacion.error ?? "ocurrió un error inesperado."}
          </p>
        </div>
        {editable && <SolicitarIdea proyectoId={proyectoId} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Encabezado ideacion={ideacion} />
      <Dictamen validacion={ideacion.validacion} rondas={ideacion.rondas} />

      <div className={TARJETA}>
        <VistaPerfilIdea perfil={ideacion.perfil} />
      </div>

      {ideacion.investigacion && (
        <details className={`${TARJETA} group`}>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            <Globe size={15} className="text-slate-400" />
            Lo que Hugo encontró en internet
            {ideacion.busquedasWeb > 0 && (
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{ideacion.busquedasWeb} búsquedas</span>
            )}
          </summary>
          <MarkdownIA mode="static" className="mt-4 text-sm">
            {ideacion.investigacion}
          </MarkdownIA>
        </details>
      )}

      {ideacion.documentosOmitidos.length > 0 && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          No cupieron en la llamada y Hugo no los leyó: {ideacion.documentosOmitidos.join(", ")}.
        </p>
      )}

      {ideacion.estado === "esperando_revision" && editable && (
        <div className={`${TARJETA} space-y-3 border-blue-200 dark:border-blue-500/30`}>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Revisa la idea. Al aprobarla, su clasificación queda precargada cuando pases el proyecto a Estructuración. Si pides
            ajustes, Hugo prepara otra versión con tu comentario.
          </p>
          <RevisionIdea ideacionId={ideacion.id} />
        </div>
      )}

      {ideacion.estado !== "esperando_revision" && editable && (
        <div className="flex justify-end">
          <SolicitarIdea proyectoId={proyectoId} secundario />
        </div>
      )}
    </div>
  );
}

function Encabezado({ ideacion }: { ideacion: Ideacion }) {
  const fecha = (ideacion.revisadaEn ?? ideacion.createdAt).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  if (ideacion.estado === "aprobada") {
    return (
      <Aviso icono={<CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />}>
        Idea aprobada el {fecha}.{ideacion.comentarioRevision ? ` Comentario: ${ideacion.comentarioRevision}` : ""}
      </Aviso>
    );
  }
  if (ideacion.estado === "rechazada") {
    return (
      <Aviso icono={<PencilLine size={16} className="text-amber-600 dark:text-amber-400" />}>
        Se pidieron ajustes el {fecha}: {ideacion.comentarioRevision}
      </Aviso>
    );
  }
  return null;
}

function Aviso({ icono, children }: { icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
      <span className="mt-0.5 shrink-0">{icono}</span>
      <span>{children}</span>
    </p>
  );
}

const PASOS = ["investigando", "ideando", "validando"] as const;

function EnProceso({ ideacion }: { ideacion: Ideacion }) {
  const actual = PASOS.indexOf(ideacion.estado as (typeof PASOS)[number]);
  return (
    <div className={`${TARJETA} space-y-3`}>
      <AutoRefresco activo />
      <ol className="space-y-2">
        {PASOS.map((paso, i) => {
          const hecho = actual > i;
          const activo = actual === i;
          return (
            <li key={paso} className="flex items-center gap-2 text-sm">
              {hecho ? (
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
              ) : activo ? (
                <Loader2 size={16} className="animate-spin text-blue-600 dark:text-blue-400" />
              ) : (
                <Circle size={16} className="text-slate-300 dark:text-slate-600" />
              )}
              <span className={activo ? "font-medium text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}>
                {PASOS_EN_PROCESO[paso]}
              </span>
            </li>
          );
        })}
      </ol>
      {ideacion.rondas > 1 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          El validador devolvió la primera versión. Hugo la corrige con sus observaciones.
        </p>
      )}
      {ideacion.estado === "pendiente" && <p className="text-xs text-slate-500 dark:text-slate-400">En cola.</p>}
    </div>
  );
}

const ESTILO_SEVERIDAD: Record<SeveridadObservacion, string> = {
  alta: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  media: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  baja: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300",
};

/** El dictamen del validador sobre la versión que llegó a revisión. */
function Dictamen({ validacion, rondas }: { validacion: ValidacionIdea; rondas: number }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <div className="flex items-start gap-2">
        {validacion.pasa ? (
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
        )}
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {validacion.pasa
              ? "El validador aprobó la idea."
              : `El validador no aprobó la idea después de ${rondas} de ${MAX_RONDAS} versiones. Revisa sus observaciones antes de decidir.`}
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">{validacion.resumen}</p>
        </div>
      </div>
      {validacion.observaciones.length > 0 && (
        <ul className="space-y-2">
          {validacion.observaciones.map((o, i) => (
            <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-white/5">
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTILO_SEVERIDAD[o.severidad]}`}>{o.severidad}</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {ASPECTOS_VALIDACION[o.aspecto as AspectoValidacion] ?? o.aspecto}
                </span>
              </div>
              <p className="text-slate-800 dark:text-slate-200">{o.detalle}</p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">{o.sugerencia}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
