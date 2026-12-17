"use client";

import { useState, useTransition } from "react";
import { AlertCircle, ChevronDown, Globe, Loader2, MessageCircleQuestion, ShieldCheck, Sparkles } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { CLASE_TARJETA_HUGO, HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import type { Ideacion, MensajeHilo } from "@/db/schema";
import { BotonAbrirHugo, useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { cn } from "@/lib/utils";
import { solicitarIdea } from "../actions";
import type { ReferenciaCitable } from "../domain/citas";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "../domain/estados";
import { MesaIdeacion } from "./mesa-ideacion";

const SUGERENCIAS_INICIO = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

/**
 * Vista de lectura del perfil de idea en la columna izquierda, con lanzamiento
 * directo de la ideación bajo la línea visual de Hugo.
 */
export function PanelIdea({
  proyectoId,
  ideacion,
  mensajes,
  editable,
  documentos = [],
  biblioteca = [],
}: {
  proyectoId: string;
  ideacion: Ideacion | undefined;
  /** Lo que se habló sobre la idea en todos los hilos, en orden. */
  mensajes: MensajeHilo[];
  editable: boolean;
  documentos?: DocumentoVisor[];
  biblioteca?: ReferenciaCitable[];
}) {
  if (!ideacion) {
    if (!editable) {
      return <p className="text-sm text-slate-500 dark:text-slate-400">Este proyecto no pasó por el agente de ideación.</p>;
    }
    return <LanzadorIdeaCentro proyectoId={proyectoId} />;
  }

  if (ideacion.estado === "esperando_respuestas" && ideacion.preguntas) {
    return (
      <div className={cn(CLASE_TARJETA_HUGO, "space-y-3 p-5")}>
        <HaloHugo className="opacity-35 dark:opacity-75" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <OrbeHugo className="size-6 shrink-0" />
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <MessageCircleQuestion size={16} className="shrink-0 text-blue-600 dark:text-blue-400" />
              {ideacion.preguntas.length === 1
                ? "Hugo necesita confirmar 1 punto antes de armar la idea"
                : `Hugo necesita confirmar ${ideacion.preguntas.length} puntos antes de armar la idea`}
            </p>
          </div>
          {editable && <BotonAbrirHugo etiqueta="Responder al Agente ideador" variante="marca" />}
        </div>
        <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          {ideacion.preguntas.map((p, i) => (
            <li key={p.id} className="rounded-xl border border-slate-200/70 bg-white/90 px-3.5 py-2.5 dark:border-white/10 dark:bg-[#121824]">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                <span className="mr-1.5 tabular-nums text-slate-400">{i + 1}.</span>
                {p.pregunta}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{p.porQue}</p>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (ideacionVencida(ideacion)) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-950/40">
        <p className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Hugo dejó de avanzar hace más de una hora. Reinicia la ideación para intentarlo de nuevo.</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reiniciar en Agente ideador" conOrbe />}
      </div>
    );
  }

  if (ideacionEnProceso(ideacion.estado)) {
    const etiqueta =
      ideacion.estado === "pendiente"
        ? PASOS_EN_PROCESO.pendiente
        : (PASOS_EN_PROCESO[ideacion.estado as keyof typeof PASOS_EN_PROCESO] ?? "Hugo está trabajando");
    return (
      <div className={cn(CLASE_TARJETA_HUGO, "space-y-2 p-5")}>
        <AutoRefresco activo />
        <HaloHugo className="opacity-35 dark:opacity-75" />
        <div className="flex items-start gap-3">
          <OrbeHugo className="mt-0.5 size-6 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <Loader2 size={14} className="animate-spin text-blue-600 dark:text-blue-400" />
              {etiqueta}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Al terminar la investigación y la validación verás aquí el perfil MGA completo. También puedes seguir cada paso en el panel de Agente ideador.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (ideacion.estado === "fallida" || !ideacion.perfil || !ideacion.validacion) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
        <p className="flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>La ideación falló: {ideacion.error ?? "ocurrió un error inesperado."}</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reintentar en Agente ideador" conOrbe />}
      </div>
    );
  }

  return (
    <MesaIdeacion
      ideacion={{ ...ideacion, perfil: ideacion.perfil, validacion: ideacion.validacion }}
      mensajes={mensajes}
      editable={editable}
      documentos={documentos}
      biblioteca={biblioteca}
    />
  );
}

/** Tarjeta inicial de Ideación con identidad visual de Hugo y disparo directo sin depender de la barra lateral. */
function LanzadorIdeaCentro({ proyectoId }: { proyectoId: string }) {
  const espacio = useEspacioProyecto();
  const [mostrarIndicaciones, setMostrarIndicaciones] = useState(false);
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

  const lanzar = () => {
    setError(null);
    iniciar(async () => {
      try {
        // La primera idea se lanza en el hilo principal.
        await solicitarIdea({ proyectoId, indicaciones: indicaciones.trim() || null, hiloId: null });
        espacio?.abrirPanelHugo("agente");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la ideación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className={cn(CLASE_TARJETA_HUGO, "space-y-4 p-5")}>
      <HaloHugo className="opacity-35 dark:opacity-75" />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <OrbeHugo className="mt-0.5 size-7 shrink-0" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Agente ideador de Hugo</p>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                Listo para empezar
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Aquí aparecerá el perfil MGA propuesto (problema, objetivos, alternativa, clasificación normativa y soportes por conseguir).
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 ring-1 ring-slate-200/80 dark:bg-white/5 dark:ring-white/10">
                <Globe size={11} />
                Investiga territorio
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 ring-1 ring-slate-200/80 dark:bg-white/5 dark:ring-white/10">
                <Sparkles size={11} />
                Arma perfil MGA
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 ring-1 ring-slate-200/80 dark:bg-white/5 dark:ring-white/10">
                <ShieldCheck size={11} />
                Valida coherencia
              </span>
            </div>
          </div>
        </div>
      </div>

      {mostrarIndicaciones && (
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white/85 p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap gap-1.5">
            {SUGERENCIAS_INICIO.map((s) => (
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
            className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20"
          />
        </div>
      )}

      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => setMostrarIndicaciones((v) => !v)}
          disabled={pendiente}
          aria-expanded={mostrarIndicaciones}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <span>{mostrarIndicaciones ? "Ocultar indicaciones" : "Agregar indicaciones opcionales"}</span>
          <ChevronDown size={13} className={cn("transition-transform duration-150", mostrarIndicaciones && "rotate-180")} />
        </button>

        <button
          type="button"
          onClick={lanzar}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {pendiente ? "Iniciando…" : "Idear con Hugo"}
        </button>
      </div>
    </div>
  );
}
