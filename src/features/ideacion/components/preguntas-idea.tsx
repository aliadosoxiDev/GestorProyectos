"use client";

import { useState, useTransition } from "react";
import { Check, Loader2, MessageCircleQuestion, PenLine, Send, Sparkles } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AutoRefresco } from "@/components/auto-refresco";
import { CLASE_COMPOSITOR_HUGO, HaloHugo } from "@/components/hugo-identidad";
import { OrbeOxia } from "@/components/orbe-oxia";
import type { PreguntaIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { responderPreguntasIdea } from "../actions";
import { CAMPO } from "./acciones-idea";

/** Lo que eligió la persona en una pregunta: una opción o su propia respuesta. */
type Eleccion = { opcionId: string } | { otra: string };

/**
 * Hugo tiene dudas que cambian el perfil y espera al equipo: cada pregunta
 * trae opciones y deja escribir otra respuesta. Lo que no se responda lo
 * decide Hugo con la evidencia.
 */
export function PreguntasIdea({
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
  const reducir = useReducedMotion();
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
        setError(err instanceof Error ? err.message : "No se pudieron enviar las respuestas. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="relative isolate">
      <HaloHugo />
      <div className={cn(CLASE_COMPOSITOR_HUGO, "space-y-5 p-5")}>
        {enviado && <AutoRefresco activo cadaMs={1500} />}

        <div className="flex items-start gap-3.5">
          <OrbeOxia className="mt-0.5 size-10" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-2 text-[15px] font-medium text-slate-900 dark:text-slate-100">
              <MessageCircleQuestion size={16} className="shrink-0 text-blue-600 dark:text-blue-400" />
              {preguntas.length === 1 ? "Hugo tiene una pregunta antes de armar la idea" : "Hugo tiene unas preguntas antes de armar la idea"}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Ya investigó el territorio y leyó lo que subiste. Tus respuestas definen el perfil. Lo que no respondas lo decide Hugo con
              la evidencia y lo explica en la justificación.
            </p>
          </div>
        </div>

        <ol className="space-y-4">
          {preguntas.map((p, i) => (
            <Pregunta
              key={p.id}
              numero={i + 1}
              pregunta={p}
              eleccion={elecciones[p.id]}
              deshabilitada={ocupado}
              onElegir={(e) => setElecciones((prev) => ({ ...prev, [p.id]: e }))}
            />
          ))}
        </ol>

        {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}

        {editable && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {enviado
                ? "Respuestas enviadas. Hugo arma el perfil."
                : `${respondidas} de ${preguntas.length} ${preguntas.length === 1 ? "respondida" : "respondidas"}`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => enviar(false)}
                disabled={ocupado}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
              >
                <Sparkles size={14} />
                Que Hugo decida
              </button>
              <motion.button
                type="button"
                onClick={() => enviar(true)}
                disabled={ocupado || respondidas === 0}
                whileTap={reducir ? undefined : { scale: 0.97 }}
                className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-5 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pendiente || enviado ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                Enviar respuestas
              </motion.button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Pregunta({
  numero,
  pregunta,
  eleccion,
  deshabilitada,
  onElegir,
}: {
  numero: number;
  pregunta: PreguntaIdea;
  eleccion: Eleccion | undefined;
  deshabilitada: boolean;
  onElegir: (e: Eleccion) => void;
}) {
  const reducir = useReducedMotion();
  const otraAbierta = eleccion !== undefined && "otra" in eleccion;

  return (
    <li className="space-y-2.5">
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          <span className="mr-1.5 tabular-nums text-slate-400 dark:text-slate-500">{numero}.</span>
          {pregunta.pregunta}
        </p>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{pregunta.porQue}</p>
      </div>

      <div role="radiogroup" aria-label={pregunta.pregunta} className="grid gap-1.5">
        {pregunta.opciones.map((o) => {
          const activa = eleccion !== undefined && "opcionId" in eleccion && eleccion.opcionId === o.id;
          return (
            <Opcion
              key={o.id}
              letra={o.id}
              activa={activa}
              deshabilitada={deshabilitada}
              onClick={() => onElegir({ opcionId: o.id })}
            >
              {o.texto}
            </Opcion>
          );
        })}
        <Opcion
          letra={<PenLine size={12} />}
          activa={otraAbierta}
          deshabilitada={deshabilitada}
          onClick={() => !otraAbierta && onElegir({ otra: "" })}
        >
          Otra respuesta
        </Opcion>
      </div>

      <AnimatePresence initial={false}>
        {otraAbierta && (
          <motion.div
            initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducir ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <textarea
              autoFocus
              value={eleccion.otra}
              onChange={(e) => onElegir({ otra: e.target.value })}
              placeholder="Escribe tu respuesta para Hugo"
              rows={2}
              maxLength={1000}
              disabled={deshabilitada}
              aria-label={`Otra respuesta a: ${pregunta.pregunta}`}
              className={CAMPO}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function Opcion({
  letra,
  activa,
  deshabilitada,
  onClick,
  children,
}: {
  letra: React.ReactNode;
  activa: boolean;
  deshabilitada: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={activa}
      disabled={deshabilitada}
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed",
        activa
          ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-100"
          : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/10",
      )}
    >
      <span
        className={cn(
          "mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold uppercase",
          activa
            ? "border-blue-600 bg-blue-600 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-950"
            : "border-slate-300 text-slate-500 dark:border-white/20 dark:text-slate-400",
        )}
      >
        {activa ? <Check size={11} strokeWidth={3} /> : letra}
      </span>
      <span className="min-w-0">{children}</span>
    </button>
  );
}
