"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Loader2,
  MessageCircleQuestion,
  PencilLine,
  PenLine,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import type { Ideacion, PreguntaIdea } from "@/db/schema";
import { AutoRefresco } from "@/components/auto-refresco";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { cn } from "@/lib/utils";
import { cancelarIdea, responderPreguntasIdea, revisarIdea, solicitarIdea } from "../actions";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "../estados";

const CAMPO_PANEL =
  "w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20";

const SUGERENCIAS = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

const PASOS = ["investigando", "ideando", "validando"] as const;
const ETIQUETAS_PASO: Record<(typeof PASOS)[number], string> = {
  investigando: "1. Investigación",
  ideando: "2. Perfil MGA",
  validando: "3. Validación",
};

/**
 * Controles del flujo de Ideación integrados en el panel derecho de Hugo.
 */
export function AgenteIdeacion({
  proyectoId,
  ideacion,
  editable,
  accionFormatos,
}: {
  proyectoId: string;
  ideacion: Ideacion | undefined;
  editable: boolean;
  accionFormatos?: ReactNode;
}) {
  const [abierto, setAbierto] = useState(true);
  const estadoTexto = etiquetaEstado(ideacion);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Agente de ideación</span>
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
        <ContenidoIdeacion
          proyectoId={proyectoId}
          ideacion={ideacion}
          editable={editable}
          accionFormatos={accionFormatos}
        />
      )}
    </div>
  );
}

function etiquetaEstado(ideacion: Ideacion | undefined): string {
  if (!ideacion) return "Sin iniciar";
  if (ideacionVencida(ideacion)) return "Detenida";
  switch (ideacion.estado) {
    case "pendiente":
    case "investigando":
    case "ideando":
    case "validando":
      return "En proceso";
    case "esperando_respuestas":
      return "Espera respuestas";
    case "esperando_revision":
      return "Lista para revisar";
    case "aprobada":
      return "Aprobada";
    case "rechazada":
      return "Ajustes pedidos";
    case "fallida":
      return "Con error";
  }
}

function ContenidoIdeacion({
  proyectoId,
  ideacion,
  editable,
  accionFormatos,
}: {
  proyectoId: string;
  ideacion: Ideacion | undefined;
  editable: boolean;
  accionFormatos?: ReactNode;
}) {
  if (!ideacion) {
    if (!editable) {
      return <p className="text-xs text-slate-500 dark:text-slate-400">Este proyecto no pasó por el agente de ideación.</p>;
    }
    return <LanzadorIdeacion proyectoId={proyectoId} />;
  }

  if (ideacion.estado === "esperando_respuestas" && ideacion.preguntas) {
    return <PreguntasEnPanel ideacionId={ideacion.id} preguntas={ideacion.preguntas} editable={editable} />;
  }

  if (ideacionVencida(ideacion)) {
    return (
      <div className="space-y-2.5">
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle size={14} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Hugo dejó de avanzar hace más de una hora. Vuelve a pedir la idea para reiniciar.</span>
        </p>
        {editable && <LanzadorIdeacion proyectoId={proyectoId} etiquetaBoton="Volver a idear" />}
      </div>
    );
  }

  if (ideacionEnProceso(ideacion.estado)) {
    return <ProgresoIdeacion ideacion={ideacion} editable={editable} />;
  }

  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return (
      <div className="space-y-2.5">
        <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>La ideación falló: {ideacion.error ?? "ocurrió un error inesperado."}</span>
        </p>
        {editable && <LanzadorIdeacion proyectoId={proyectoId} etiquetaBoton="Reintentar ideación" />}
      </div>
    );
  }

  if (ideacion.estado === "esperando_revision" && editable) {
    return <RevisionEnPanel ideacionId={ideacion.id} />;
  }

  if (ideacion.estado === "aprobada") {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/30 dark:text-emerald-200">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            Idea aprobada para estructurar
          </span>
          {editable && accionFormatos}
        </div>
        {editable && <LanzadorIdeacion proyectoId={proyectoId} colapsable etiquetaBoton="Volver a idear" />}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <p className="text-xs text-slate-600 dark:text-slate-300">
        {editable ? "Puedes solicitar una nueva propuesta cuando quieras." : "Etapa cerrada. Solo lectura."}
      </p>
      {editable && <LanzadorIdeacion proyectoId={proyectoId} colapsable etiquetaBoton="Volver a idear" />}
    </div>
  );
}

function LanzadorIdeacion({
  proyectoId,
  colapsable = false,
  etiquetaBoton = "Idear con Hugo",
}: {
  proyectoId: string;
  colapsable?: boolean;
  etiquetaBoton?: string;
}) {
  const [abierto, setAbierto] = useState(!colapsable);
  const [indicaciones, setIndicaciones] = useState("");
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const agregarSugerencia = (sugerencia: string) => {
    setIndicaciones((actual) => {
      const limpio = actual.trim();
      if (!limpio) return sugerencia;
      if (limpio.toLowerCase().includes(sugerencia.toLowerCase())) return actual;
      return `${limpio}. ${sugerencia}`;
    });
  };

  const idear = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarIdea({ proyectoId, indicaciones: indicaciones || null });
        setIndicaciones("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la ideación. Intenta de nuevo.");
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
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {SUGERENCIAS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={pendiente}
            onClick={() => agregarSugerencia(s)}
            className="cursor-pointer rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
          >
            + {s}
          </button>
        ))}
      </div>

      <textarea
        value={indicaciones}
        onChange={(e) => setIndicaciones(e.target.value)}
        placeholder="Indicaciones opcionales para la propuesta MGA"
        rows={2}
        maxLength={3000}
        disabled={pendiente}
        aria-label="Indicaciones opcionales para idear"
        className={CAMPO_PANEL}
      />
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        {colapsable && (
          <button
            type="button"
            onClick={() => setAbierto(false)}
            disabled={pendiente}
            className="cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-white/10"
          >
            Cancelar
          </button>
        )}
        <button
          type="button"
          onClick={idear}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {pendiente ? "Iniciando…" : etiquetaBoton}
        </button>
      </div>
    </div>
  );
}

function ProgresoIdeacion({ ideacion, editable }: { ideacion: Ideacion; editable: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const actual = PASOS.indexOf(ideacion.estado as (typeof PASOS)[number]);
  const etiquetaActual =
    ideacion.estado === "pendiente"
      ? PASOS_EN_PROCESO.pendiente
      : (PASOS_EN_PROCESO[ideacion.estado as (typeof PASOS)[number]] ?? "Hugo está trabajando");
  const progreso = actual >= 0 ? Math.round(((actual + 0.5) / PASOS.length) * 100) : 12;

  const detener = () => {
    setError(null);
    iniciar(async () => {
      try {
        await cancelarIdea({ ideacionId: ideacion.id });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo detener la ideación.");
      }
    });
  };

  return (
    <div className="space-y-2.5">
      <AutoRefresco activo />
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-100">
        <span className="flex items-center gap-2">
          <Loader2 size={13} className="animate-spin text-blue-600 dark:text-blue-400" />
          {etiquetaActual}
        </span>
        {ideacion.rondas > 1 && <span className="text-[11px] text-slate-500 dark:text-slate-400">Ronda {ideacion.rondas}</span>}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500 transition-all duration-700"
          style={{ width: `${progreso}%` }}
        />
      </div>
      <ol className="grid grid-cols-3 gap-1.5">
        {PASOS.map((paso, i) => {
          const hecho = actual > i;
          const activo = actual === i;
          return (
            <li
              key={paso}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px]",
                activo && "bg-blue-50 font-medium text-blue-800 dark:bg-blue-500/15 dark:text-blue-200",
                hecho && "bg-emerald-50/80 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
                !hecho && !activo && "text-slate-400 dark:text-slate-500",
              )}
            >
              {hecho ? (
                <CheckCircle2 size={12} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : activo ? (
                <Loader2 size={12} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
              ) : (
                <Circle size={12} className="shrink-0 text-slate-300 dark:text-slate-600" />
              )}
              <span className="truncate">{ETIQUETAS_PASO[paso]}</span>
            </li>
          );
        })}
      </ol>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      {editable && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={detener}
            disabled={pendiente}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
          >
            {pendiente ? <Loader2 size={11} className="animate-spin" /> : <Square size={10} className="fill-current" />}
            {pendiente ? "Deteniendo…" : "Detener ideación"}
          </button>
        </div>
      )}
    </div>
  );
}

type Eleccion = { opcionId: string } | { otra: string };

function PreguntasEnPanel({
  ideacionId,
  preguntas,
  editable,
}: {
  ideacionId: string;
  preguntas: PreguntaIdea[];
  editable: boolean;
}) {
  const [elecciones, setElecciones] = useState<Record<string, Eleccion>>({});
  const [pendiente, iniciar] = useTransition();
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ocupado = pendiente || enviado || !editable;

  const respondidas = preguntas.filter((p) => {
    const e = elecciones[p.id];
    return e && ("opcionId" in e || e.otra.trim());
  }).length;

  const enviar = (conRespuestas: boolean) => {
    setError(null);
    const respuestas = conRespuestas
      ? Object.entries(elecciones).map(([preguntaId, e]) => ({
          preguntaId,
          opcionId: "opcionId" in e ? e.opcionId : null,
          otra: "otra" in e ? e.otra : null,
        }))
      : [];
    iniciar(async () => {
      try {
        await responderPreguntasIdea({ ideacionId, respuestas });
        setEnviado(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudieron enviar las respuestas.");
      }
    });
  };

  return (
    <div className="space-y-3">
      {enviado && <AutoRefresco activo cadaMs={1500} />}
      <p className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
        <MessageCircleQuestion size={14} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>
          {preguntas.length === 1
            ? "Responde esta pregunta para que Hugo arme el perfil MGA."
            : "Responde estas preguntas para definir el enfoque del perfil MGA."}
        </span>
      </p>

      <ol className="space-y-3">
        {preguntas.map((p, i) => {
          const eleccion = elecciones[p.id];
          const otraAbierta = eleccion !== undefined && "otra" in eleccion;
          return (
            <li key={p.id} className="space-y-1.5 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                <span className="mr-1 tabular-nums text-slate-400">{i + 1}.</span>
                {p.pregunta}
              </p>
              <div role="radiogroup" aria-label={p.pregunta} className="space-y-1">
                {p.opciones.map((o) => {
                  const activa = eleccion !== undefined && "opcionId" in eleccion && eleccion.opcionId === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      disabled={ocupado}
                      onClick={() => setElecciones((prev) => ({ ...prev, [p.id]: { opcionId: o.id } }))}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors",
                        activa
                          ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-100"
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-200",
                      )}
                    >
                      <span className="font-semibold uppercase text-slate-400">{o.id}.</span>
                      <span>{o.texto}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="radio"
                  aria-checked={otraAbierta}
                  disabled={ocupado}
                  onClick={() => !otraAbierta && setElecciones((prev) => ({ ...prev, [p.id]: { otra: "" } }))}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors",
                    otraAbierta
                      ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-100"
                      : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-200",
                  )}
                >
                  <PenLine size={11} className="shrink-0" />
                  <span>Otra respuesta</span>
                </button>
              </div>
              {otraAbierta && (
                <textarea
                  value={eleccion.otra}
                  onChange={(e) => setElecciones((prev) => ({ ...prev, [p.id]: { otra: e.target.value } }))}
                  placeholder="Escribe tu respuesta"
                  rows={2}
                  maxLength={1000}
                  disabled={ocupado}
                  className={CAMPO_PANEL}
                />
              )}
            </li>
          );
        })}
      </ol>

      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}

      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {enviado ? "Respuestas enviadas." : `${respondidas} de ${preguntas.length} respondidas`}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => enviar(false)}
              disabled={ocupado}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
            >
              <Sparkles size={12} />
              Que Hugo decida
            </button>
            <button
              type="button"
              onClick={() => enviar(true)}
              disabled={ocupado || respondidas === 0}
              className="boton-marca inline-flex cursor-pointer items-center gap-1 px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {pendiente || enviado ? <Loader2 size={12} className="animate-spin" /> : <Send size={11} />}
              Enviar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function RevisionEnPanel({ ideacionId }: { ideacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [cajonAbierto, setCajonAbierto] = useState(false);
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [decisionEnviada, setDecisionEnviada] = useState<"aprobada" | "ajustes" | null>(null);
  const [pulsoCampo, setPulsoCampo] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const espacio = useEspacioProyecto();
  const registrarReceptor = espacio?.registrarReceptorAjustes;

  useEffect(() => {
    if (!registrarReceptor) return;
    registrarReceptor((texto) => {
      setCajonAbierto(true);
      setError(null);
      const limpio = texto?.trim();
      if (limpio) {
        setComentario((prev) => {
          const linea = `- ${limpio}`;
          if (!prev.trim()) return linea;
          if (prev.includes(limpio)) return prev;
          return `${prev.trimEnd()}\n${linea}`;
        });
      }
      setPulsoCampo(true);
      setTimeout(() => {
        areaRef.current?.focus();
        setPulsoCampo(false);
      }, 300);
    });
    return () => registrarReceptor(null);
  }, [registrarReceptor]);

  const ocupado = pendiente || decisionEnviada !== null;

  const decidir = (aprobada: boolean) => {
    setError(null);
    if (!aprobada && !comentario.trim()) {
      setCajonAbierto(true);
      setError("Escribe qué debe ajustar Hugo para la nueva versión.");
      setTimeout(() => areaRef.current?.focus(), 60);
      return;
    }
    iniciar(async () => {
      try {
        await revisarIdea(
          aprobada
            ? { ideacionId, aprobada: true, comentario: comentario.trim() || null }
            : { ideacionId, aprobada: false, comentario },
        );
        setDecisionEnviada(aprobada ? "aprobada" : "ajustes");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la revisión.");
      }
    });
  };

  if (decisionEnviada) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-100">
        <AutoRefresco activo cadaMs={1500} />
        <span>
          {decisionEnviada === "aprobada"
            ? "Idea aprobada. Hugo empieza a preparar los formatos ART…"
            : "Ajustes enviados. Hugo prepara una nueva versión…"}
        </span>
        <Loader2 size={13} className="shrink-0 animate-spin text-slate-500" />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Revisa el perfil a la izquierda. Puedes aprobarlo o pedir una nueva versión con ajustes.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {!cajonAbierto && (
            <button
              type="button"
              onClick={() => {
                setCajonAbierto(true);
                setError(null);
                setTimeout(() => areaRef.current?.focus(), 60);
              }}
              disabled={ocupado}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <PencilLine size={12} />
              Pedir ajustes
            </button>
          )}
          <button
            type="button"
            onClick={() => decidir(true)}
            disabled={ocupado}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
          >
            {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
            {comentario.trim() ? "Aprobar con nota" : "Aprobar idea"}
          </button>
        </div>
      </div>

      {cajonAbierto && (
        <div className="space-y-2 border-t border-slate-200/70 pt-2.5 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Ajustes para nueva versión</span>
            <button
              type="button"
              onClick={() => {
                setCajonAbierto(false);
                setError(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <X size={11} />
              Cerrar
            </button>
          </div>
          <textarea
            ref={areaRef}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="Qué debe ajustar Hugo en la siguiente versión"
            rows={3}
            maxLength={3000}
            disabled={ocupado}
            className={cn(CAMPO_PANEL, pulsoCampo && "ring-2 ring-blue-400/70 dark:ring-blue-500/50")}
          />
          {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => decidir(false)}
              disabled={ocupado}
              className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
            >
              {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Send size={11} />}
              Regenerar idea con ajustes
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
