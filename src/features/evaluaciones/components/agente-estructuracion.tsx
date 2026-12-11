"use client";

import { useState, useTransition } from "react";
import { Check, CheckCircle2, Loader2, RotateCcw, Sparkles, X, XCircle } from "lucide-react";
import {
  AvisoAgente,
  BOTON_AGENTE,
  CAMPO_AGENTE,
  ErrorAgente,
  PasosAgente,
  TarjetaAgente,
} from "@/components/agente-hugo";
import { AutoRefresco } from "@/components/auto-refresco";
import { revisarEvaluacion, solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { estadoAgenteEstructuracion, evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { cumplimientoDe } from "@/features/evaluaciones/pasos";
import type { EvaluacionDetalle } from "@/features/evaluaciones/types";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";

/**
 * Controles del flujo de Estructuración integrados en el panel derecho de Hugo.
 */
export function AgenteEstructuracion({
  proyectoId,
  evaluacion,
  tieneDocumentos,
  desactualizada,
  editable,
}: {
  proyectoId: string;
  evaluacion: EvaluacionDetalle | undefined;
  tieneDocumentos: boolean;
  desactualizada: boolean;
  editable: boolean;
}) {
  const { estado, tono, requiereAccion } = estadoAgenteEstructuracion(evaluacion, tieneDocumentos, desactualizada, editable);
  return (
    <TarjetaAgente
      titulo="Agente evaluador"
      descripcion="Contrasta los soportes del expediente contra el catálogo de requisitos y registra la aprobación para pasar a formulación."
      estado={estado}
      tono={tono}
      requiereAccion={requiereAccion}
    >
      <ContenidoEstructuracion
        proyectoId={proyectoId}
        evaluacion={evaluacion}
        tieneDocumentos={tieneDocumentos}
        desactualizada={desactualizada}
        editable={editable}
      />
    </TarjetaAgente>
  );
}

function ContenidoEstructuracion({
  proyectoId,
  evaluacion,
  tieneDocumentos,
  desactualizada,
  editable,
}: {
  proyectoId: string;
  evaluacion: EvaluacionDetalle | undefined;
  tieneDocumentos: boolean;
  desactualizada: boolean;
  editable: boolean;
}) {
  if (evaluacion && evaluacionEnProceso(evaluacion.estado)) {
    return (
      <>
        <AutoRefresco activo />
        <PasosAgente
          pasos={["En cola", "Contrastando el expediente con los requisitos"]}
          actual={evaluacion.estado === "en_curso" ? 1 : 0}
          pie="La vista se actualiza sola al terminar."
        />
      </>
    );
  }

  if (!tieneDocumentos) {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-300">
        Sube al menos un soporte al expediente para evaluar completitud contra el catálogo de requisitos.
      </p>
    );
  }

  const vigente = Boolean(evaluacion) && evaluacion?.estado !== "fallida" && !desactualizada;

  if (evaluacion?.estado === "esperando_revision" && editable) {
    return (
      <div className="space-y-3">
        <RevisionEstructuracion evaluacion={evaluacion} />
        <div className="border-t border-slate-200/70 pt-2 dark:border-white/10">
          <AccionEvaluar
            proyectoId={proyectoId}
            secundario
            etiqueta="Volver a evaluar"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {evaluacion?.estado === "fallida" && (
        <AvisoAgente tono="error">{evaluacion.error ?? "La evaluación anterior falló."}</AvisoAgente>
      )}
      {evaluacion?.estado === "aprobada" && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={14} />
          Evaluación aprobada. El proyecto pasó a formulación.
        </p>
      )}
      {evaluacion?.estado === "rechazada" && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          <XCircle size={14} />
          Evaluación rechazada. Completa el expediente y vuelve a evaluar.
        </p>
      )}
      {desactualizada && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          Hay documentos nuevos después de la última evaluación. Conviene volver a evaluar.
        </p>
      )}
      {!evaluacion && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Contrasta todos los documentos cargados contra el catálogo de requisitos de la modalidad.
        </p>
      )}
      <AccionEvaluar
        proyectoId={proyectoId}
        secundario={vigente}
        etiqueta={evaluacion ? "Volver a evaluar" : "Evaluar completitud"}
      />
    </div>
  );
}

function AccionEvaluar({
  proyectoId,
  secundario,
  etiqueta,
}: {
  proyectoId: string;
  secundario: boolean;
  etiqueta: string;
}) {
  const [pendiente, iniciar] = useTransition();
  const [sinCambios, setSinCambios] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const evaluar = (forzar: boolean) => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await solicitarEvaluacion(proyectoId, { forzar });
        setSinCambios(resultado.estado === "sin_cambios" ? resultado.evaluadaEn : null);
      } catch {
        setError("No se pudo iniciar la evaluación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => evaluar(false)}
          disabled={pendiente}
          className={secundario ? BOTON_AGENTE.secundario : BOTON_AGENTE.primario}
        >
          {secundario ? <RotateCcw size={12} /> : <Sparkles size={12} />}
          {pendiente ? "Enviando…" : etiqueta}
        </button>
      </div>
      {sinCambios && (
        <div
          role="status"
          className="space-y-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
        >
          <p>
            Nada cambió desde la evaluación del{" "}
            {sinCambios.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}. El resultado vigente ya refleja este expediente.
          </p>
          <div className="flex gap-x-3">
            <button
              type="button"
              onClick={() => evaluar(true)}
              disabled={pendiente}
              className="cursor-pointer font-medium text-slate-900 underline-offset-2 hover:underline dark:text-slate-100"
            >
              Evaluar de todos modos
            </button>
            <button
              type="button"
              onClick={() => setSinCambios(null)}
              className="cursor-pointer text-slate-500 hover:text-slate-700 dark:text-slate-400"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}

function RevisionEstructuracion({ evaluacion }: { evaluacion: EvaluacionDetalle }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<"aprobar" | "rechazar" | null>(null);
  const ocupado = pendiente || enviada !== null;

  const { cumplen, evaluables } = cumplimientoDe(evaluacion.resultados);
  const riesgos = evaluacion.riesgos.length;

  const decidir = (aprobada: boolean) => {
    setError(null);
    iniciar(async () => {
      try {
        await revisarEvaluacion({ evaluacionId: evaluacion.id, aprobada, comentario: comentario || null });
        setEnviada(aprobada ? "aprobar" : "rechazar");
      } catch {
        setError("No se pudo registrar la revisión. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="space-y-2.5">
      <AutoRefresco activo={enviada !== null} cadaMs={1500} />
      <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
        {cumplen} de {evaluables} requisitos cumplen
        {riesgos > 0 ? ` y hay ${riesgos} ${riesgos === 1 ? "riesgo detectado" : "riesgos detectados"}.` : "."}
      </p>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Comentario opcional para el equipo"
        rows={2}
        disabled={ocupado}
        aria-label="Comentario para el equipo"
        className={CAMPO_AGENTE}
      />
      {error && <ErrorAgente>{error}</ErrorAgente>}
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => decidir(false)}
          disabled={ocupado}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
        >
          <X size={12} />
          {enviada === "rechazar" ? "Registrando…" : "Rechazar"}
        </button>
        <button
          type="button"
          onClick={() => decidir(true)}
          disabled={ocupado}
          className={BOTON_AGENTE.aprobar}
        >
          <Check size={12} />
          {enviada === "aprobar" ? "Registrando…" : "Aprobar"}
        </button>
      </div>
    </div>
  );
}

/** Disparo directo de la evaluación desde la columna central de la etapa. */
export function BotonEvaluarHugo({ proyectoId }: { proyectoId: string }) {
  const espacio = useEspacioProyecto();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const evaluar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarEvaluacion(proyectoId, { forzar: false });
        espacio?.abrirPanelHugo("agente");
      } catch {
        setError("No se pudo iniciar la evaluación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={evaluar}
        disabled={pendiente}
        className="boton-marca inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
        {pendiente ? "Iniciando…" : "Evaluar completitud"}
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
