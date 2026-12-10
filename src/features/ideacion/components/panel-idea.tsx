"use client";

import { AlertCircle, Globe, Loader2, MessageCircleQuestion, ShieldCheck, Sparkles } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import type { Ideacion } from "@/db/schema";
import { BotonAbrirHugo } from "@/features/proyectos/components/espacio-proyecto";
import { cn } from "@/lib/utils";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "../estados";
import { MesaIdeacion } from "./mesa-ideacion";

const TARJETA_VACIA =
  "rounded-2xl border border-dashed border-slate-300/90 bg-white p-5 dark:border-white/15 dark:bg-[#121824]";

/**
 * Vista de lectura del perfil de idea en la columna izquierda.
 * La interacción con Hugo (lanzar, responder preguntas, ajustar o aprobar)
 * vive en el panel derecho de la etapa.
 */
export function PanelIdea({
  ideacion,
  editable,
}: {
  ideacion: Ideacion | undefined;
  editable: boolean;
}) {
  if (!ideacion) {
    if (!editable) {
      return <p className="text-sm text-slate-500 dark:text-slate-400">Este proyecto no pasó por el agente de ideación.</p>;
    }
    return (
      <div className={cn(TARJETA_VACIA, "space-y-3")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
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
          <BotonAbrirHugo etiqueta="Idear desde Hugo" />
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Aquí aparecerá el perfil MGA propuesto (problema, objetivos, alternativa, clasificación normativa y soportes por conseguir).
          Inicia la ideación desde el panel de Hugo a la derecha.
        </p>
      </div>
    );
  }

  if (ideacion.estado === "esperando_respuestas" && ideacion.preguntas) {
    return (
      <div className="space-y-3 rounded-2xl border border-blue-200/80 bg-blue-50/40 p-5 dark:border-blue-500/25 dark:bg-blue-950/15">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            <MessageCircleQuestion size={16} className="shrink-0 text-blue-600 dark:text-blue-400" />
            {ideacion.preguntas.length === 1
              ? "Hugo necesita confirmar 1 punto antes de armar la idea"
              : `Hugo necesita confirmar ${ideacion.preguntas.length} puntos antes de armar la idea`}
          </p>
          {editable && <BotonAbrirHugo etiqueta="Responder en Hugo" />}
        </div>
        <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          {ideacion.preguntas.map((p, i) => (
            <li key={p.id} className="rounded-xl border border-slate-200/70 bg-white px-3.5 py-2.5 dark:border-white/10 dark:bg-[#121824]">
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
          <span>Hugo dejó de avanzar hace más de una hora. Reinicia la ideación desde el panel de Hugo.</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reiniciar en Hugo" />}
      </div>
    );
  }

  if (ideacionEnProceso(ideacion.estado)) {
    const etiqueta =
      ideacion.estado === "pendiente"
        ? PASOS_EN_PROCESO.pendiente
        : (PASOS_EN_PROCESO[ideacion.estado as keyof typeof PASOS_EN_PROCESO] ?? "Hugo está trabajando");
    return (
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]">
        <AutoRefresco activo />
        <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
          <Loader2 size={15} className="animate-spin text-blue-600 dark:text-blue-400" />
          {etiqueta}
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Al terminar la investigación y la validación verás aquí el perfil MGA completo. Puedes seguir el avance en el panel de Hugo.
        </p>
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
        {editable && <BotonAbrirHugo etiqueta="Reintentar en Hugo" />}
      </div>
    );
  }

  const fechaTexto = (ideacion.revisadaEn ?? ideacion.createdAt).toLocaleString("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <MesaIdeacion
      ideacion={{ ...ideacion, perfil: ideacion.perfil, validacion: ideacion.validacion }}
      editable={editable}
      fechaTexto={fechaTexto}
    />
  );
}
