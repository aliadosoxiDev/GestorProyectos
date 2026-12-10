"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Check, CheckCircle2, ChevronDown, Circle, Loader2, PencilLine, RotateCcw, Sparkles } from "lucide-react";
import type { Formulacion } from "@/db/schema";
import { AutoRefresco } from "@/components/auto-refresco";
import { cn } from "@/lib/utils";
import { revisarFormulacion, solicitarFormulacion } from "../actions";
import { formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO, PASOS_FORMULACION } from "../estados";

const CAMPO_PANEL =
  "w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20";

/**
 * Controles del flujo de Formulación integrados en el panel derecho de Hugo.
 */
export function AgenteFormulacion({
  proyectoId,
  formulacion,
  editable,
}: {
  proyectoId: string;
  formulacion: Formulacion | undefined;
  editable: boolean;
}) {
  const [abierto, setAbierto] = useState(true);
  const estadoTexto = etiquetaEstado(formulacion);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Agente formulador</span>
          <span className="truncate rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
            {estadoTexto}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
        >
          <span>{abierto ? "Ocultar" : "Mostrar"}</span>
          <ChevronDown size={12} className={cn("transition-transform duration-150", abierto && "rotate-180")} />
        </button>
      </div>

      {abierto && (
        <ContenidoFormulacion proyectoId={proyectoId} formulacion={formulacion} editable={editable} />
      )}
    </div>
  );
}

function etiquetaEstado(formulacion: Formulacion | undefined): string {
  if (!formulacion) return "Sin redactar";
  if (formulacionVencida(formulacion)) return "Detenida";
  if (formulacionEnProceso(formulacion.estado)) return "En proceso";
  switch (formulacion.estado) {
    case "esperando_revision":
      return "Lista para revisar";
    case "aprobada":
      return "Aprobada";
    case "rechazada":
      return "Ajustes pedidos";
    case "fallida":
      return "Con error";
    default:
      return "Lista";
  }
}

function ContenidoFormulacion({
  proyectoId,
  formulacion,
  editable,
}: {
  proyectoId: string;
  formulacion: Formulacion | undefined;
  editable: boolean;
}) {
  if (!formulacion) {
    if (!editable) {
      return <p className="text-xs text-slate-500 dark:text-slate-400">Hugo no ha redactado el documento técnico de este proyecto.</p>;
    }
    return <LanzadorFormulacion proyectoId={proyectoId} />;
  }

  if (formulacionVencida(formulacion)) {
    return (
      <div className="space-y-2.5">
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle size={13} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Hugo dejó de avanzar hace más de una hora. Vuelve a pedir el documento.</span>
        </p>
        {editable && <LanzadorFormulacion proyectoId={proyectoId} etiquetaBoton="Volver a redactar" />}
      </div>
    );
  }

  if (formulacionEnProceso(formulacion.estado)) {
    const actual = PASOS_FORMULACION.indexOf(formulacion.estado as (typeof PASOS_FORMULACION)[number]);
    return (
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
        <AutoRefresco activo />
        <ol className="space-y-1.5">
          {PASOS_FORMULACION.map((paso, i) => {
            const hecho = actual > i;
            const activo = actual === i;
            return (
              <li key={paso} className="flex items-center gap-2">
                {hecho ? (
                  <CheckCircle2 size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : activo ? (
                  <Loader2 size={13} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
                ) : (
                  <Circle size={13} className="shrink-0 text-slate-300 dark:text-slate-600" />
                )}
                <span className={activo ? "font-medium text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}>
                  {PASOS_EN_PROCESO[paso]}
                </span>
              </li>
            );
          })}
        </ol>
        {formulacion.rondas > 1 && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            El validador devolvió la primera versión. Hugo corrige los capítulos observados.
          </p>
        )}
      </div>
    );
  }

  if (formulacion.estado === "fallida" || !formulacion.documento || !formulacion.validacion || !formulacion.pdfPath) {
    return (
      <div className="space-y-2.5">
        <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle size={13} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>La redacción falló: {formulacion.error ?? "ocurrió un error inesperado."}</span>
        </p>
        {editable && <LanzadorFormulacion proyectoId={proyectoId} etiquetaBoton="Reintentar redacción" />}
      </div>
    );
  }

  if (formulacion.estado === "esperando_revision" && editable) {
    return <RevisionEnPanel formulacionId={formulacion.id} />;
  }

  return (
    <div className="space-y-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
        {formulacion.estado === "aprobada" && <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />}
        {formulacion.estado === "aprobada"
          ? "Documento técnico aprobado."
          : editable
            ? "Puedes solicitar una nueva redacción cuando lo necesites."
            : "Etapa cerrada. Solo lectura."}
      </p>
      {editable && <LanzadorFormulacion proyectoId={proyectoId} colapsable etiquetaBoton="Volver a redactar" />}
    </div>
  );
}

function LanzadorFormulacion({
  proyectoId,
  colapsable = false,
  etiquetaBoton = "Redactar con Hugo",
}: {
  proyectoId: string;
  colapsable?: boolean;
  etiquetaBoton?: string;
}) {
  const [pendiente, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(!colapsable);
  const [indicaciones, setIndicaciones] = useState("");
  const [error, setError] = useState<string | null>(null);

  const formular = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarFormulacion({ proyectoId, indicaciones: indicaciones || null });
        setIndicaciones("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  if (colapsable && !abierto) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <RotateCcw size={12} />
          {etiquetaBoton}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <textarea
        value={indicaciones}
        onChange={(e) => setIndicaciones(e.target.value)}
        placeholder="Indicaciones opcionales, por ejemplo dónde está el presupuesto o énfasis del proyecto"
        rows={2}
        maxLength={3000}
        disabled={pendiente}
        aria-label="Indicaciones para redactar"
        className={CAMPO_PANEL}
      />
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        {colapsable && (
          <button
            type="button"
            onClick={() => setAbierto(false)}
            disabled={pendiente}
            className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60 dark:text-slate-400"
          >
            Cancelar
          </button>
        )}
        <button
          type="button"
          onClick={formular}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          {pendiente ? "Enviando…" : etiquetaBoton}
        </button>
      </div>
    </div>
  );
}

function RevisionEnPanel({ formulacionId }: { formulacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const ocupado = pendiente || enviada;

  const decidir = (aprobada: boolean) => {
    setError(null);
    if (!aprobada && !comentario.trim()) {
      setError("Escribe qué debe ajustar Hugo.");
      return;
    }
    iniciar(async () => {
      try {
        await revisarFormulacion(
          aprobada ? { formulacionId, aprobada, comentario: comentario || null } : { formulacionId, aprobada, comentario },
        );
        setEnviada(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la revisión.");
      }
    });
  };

  return (
    <div className="space-y-2.5">
      <AutoRefresco activo={enviada} cadaMs={1500} />
      <p className="text-xs text-slate-600 dark:text-slate-300">
        Revisa el PDF a la izquierda. Al aprobarlo, el proyecto queda listo para radicar.
      </p>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Qué ajustar para pedir otra versión, o nota opcional al aprobar"
        rows={2}
        maxLength={3000}
        disabled={ocupado}
        aria-label="Comentario de revisión del documento"
        className={CAMPO_PANEL}
      />
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => decidir(false)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <PencilLine size={12} />
          Pedir ajustes
        </button>
        <button
          type="button"
          onClick={() => decidir(true)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
        >
          <Check size={12} />
          Aprobar documento
        </button>
      </div>
    </div>
  );
}
