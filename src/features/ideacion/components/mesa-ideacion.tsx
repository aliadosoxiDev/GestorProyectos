"use client";

import { useState } from "react";
import { Check, CheckCircle2, ChevronDown, MessageCircleQuestion, PencilLine, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Ideacion, PerfilIdea, RespuestaIdea, SeveridadObservacion, ValidacionIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ASPECTOS_VALIDACION, type AspectoValidacion } from "../schemas";
import { MAX_RONDAS } from "../validacion";
import { RevisionIdea, SolicitarIdea, type BorradorAjuste } from "./acciones-idea";
import { VistaPerfilIdea } from "./perfil-idea";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

const ESTILO_SEVERIDAD: Record<SeveridadObservacion, string> = {
  alta: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  media: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  baja: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300",
};

type IdeacionConPerfil = Ideacion & {
  perfil: PerfilIdea;
  validacion: ValidacionIdea;
};

/**
 * Espacio interactivo para revisar una idea terminada: conecta el dictamen
 * del validador y los datos por confirmar con la barra de decisión.
 */
export function MesaIdeacion({
  proyectoId,
  ideacion,
  editable,
  fechaTexto,
}: {
  proyectoId: string;
  ideacion: IdeacionConPerfil;
  editable: boolean;
  fechaTexto: string;
}) {
  const [borrador, setBorrador] = useState<BorradorAjuste | null>(null);
  const enRevision = ideacion.estado === "esperando_revision" && editable;

  const agregarAlAjuste = (texto: string) => {
    setBorrador((prev) => ({ texto, seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <div className="space-y-4">
      <Encabezado ideacion={ideacion} fechaTexto={fechaTexto} />

      {ideacion.respuestas.length > 0 && <Decisiones respuestas={ideacion.respuestas} />}

      <Dictamen
        validacion={ideacion.validacion}
        rondas={ideacion.rondas}
        puedeAjustar={enRevision}
        onAgregarAjuste={agregarAlAjuste}
      />

      <div className={TARJETA}>
        <VistaPerfilIdea
          perfil={ideacion.perfil}
          investigacion={ideacion.investigacion}
          busquedasWeb={ideacion.busquedasWeb}
          documentosOmitidos={ideacion.documentosOmitidos}
          onPedirAjusteDeDato={enRevision ? agregarAlAjuste : undefined}
        />
      </div>

      {enRevision && <RevisionIdea ideacionId={ideacion.id} borradorAjuste={borrador} />}

      {ideacion.estado !== "esperando_revision" && editable && (
        <div className="flex justify-end">
          <SolicitarIdea proyectoId={proyectoId} secundario />
        </div>
      )}
    </div>
  );
}

function Encabezado({ ideacion, fechaTexto }: { ideacion: IdeacionConPerfil; fechaTexto: string }) {
  if (ideacion.estado === "aprobada") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/30 dark:text-emerald-200">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          Idea aprobada el {fechaTexto}.{ideacion.comentarioRevision ? ` Comentario: ${ideacion.comentarioRevision}` : ""}
        </span>
      </div>
    );
  }
  if (ideacion.estado === "rechazada") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200">
        <PencilLine size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          Se pidieron ajustes el {fechaTexto}: {ideacion.comentarioRevision}
        </span>
      </div>
    );
  }
  return null;
}

/** Lo que decidió el equipo ante las preguntas de Hugo, que fija la idea. */
function Decisiones({ respuestas }: { respuestas: RespuestaIdea[] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        <MessageCircleQuestion size={13} className="text-blue-600 dark:text-blue-400" />
        Decisiones del equipo ante las preguntas de Hugo
      </p>
      <dl className="mt-2 space-y-2 text-sm">
        {respuestas.map((r, i) => (
          <div key={i}>
            <dt className="text-slate-500 dark:text-slate-400">{r.pregunta}</dt>
            <dd className="text-slate-900 dark:text-slate-100">{r.respuesta}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** El dictamen del validador, colapsable cuando pasa y con inyección rápida a ajustes. */
function Dictamen({
  validacion,
  rondas,
  puedeAjustar,
  onAgregarAjuste,
}: {
  validacion: ValidacionIdea;
  rondas: number;
  puedeAjustar: boolean;
  onAgregarAjuste: (texto: string) => void;
}) {
  const tieneObservaciones = validacion.observaciones.length > 0;
  const [abierto, setAbierto] = useState(!validacion.pasa);
  const [agregadas, setAgregadas] = useState<Record<number, boolean>>({});
  const reducir = useReducedMotion();

  const conteoPorSeveridad = (sev: SeveridadObservacion) => validacion.observaciones.filter((o) => o.severidad === sev).length;
  const altas = conteoPorSeveridad("alta");
  const medias = conteoPorSeveridad("media");
  const bajas = conteoPorSeveridad("baja");

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 shadow-sm transition-colors",
        validacion.pasa
          ? "border-emerald-200/80 bg-white dark:border-emerald-500/25 dark:bg-[#121824]"
          : "border-rose-200/90 bg-rose-50/35 dark:border-rose-500/30 dark:bg-rose-950/15",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {validacion.pasa ? (
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {validacion.pasa
                  ? "El validador aprobó la idea."
                  : `El validador no aprobó la idea tras ${rondas} de ${MAX_RONDAS} versiones.`}
              </p>
              {tieneObservaciones && (
                <div className="flex flex-wrap items-center gap-1">
                  {altas > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.alta)}>
                      {altas} {altas === 1 ? "alta" : "altas"}
                    </span>
                  )}
                  {medias > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.media)}>
                      {medias} {medias === 1 ? "media" : "medias"}
                    </span>
                  )}
                  {bajas > 0 && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", ESTILO_SEVERIDAD.baja)}>
                      {bajas} {bajas === 1 ? "baja" : "bajas"}
                    </span>
                  )}
                </div>
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{validacion.resumen}</p>
          </div>
        </div>

        {tieneObservaciones && (
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <span>{abierto ? "Ocultar detalle" : `Ver ${validacion.observaciones.length} observaciones`}</span>
            <ChevronDown size={14} className={cn("transition-transform duration-200", abierto && "rotate-180")} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {abierto && tieneObservaciones && (
          <motion.ul
            key="observaciones"
            initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducir ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 space-y-2 overflow-hidden border-t border-slate-200/70 pt-3 dark:border-white/10"
          >
            {validacion.observaciones.map((o, i) => {
              const aspecto = ASPECTOS_VALIDACION[o.aspecto as AspectoValidacion] ?? o.aspecto;
              const yaAgregada = Boolean(agregadas[i]);
              return (
                <li
                  key={i}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-white/[0.04]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", ESTILO_SEVERIDAD[o.severidad])}>
                        {o.severidad}
                      </span>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{aspecto}</span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200">{o.detalle}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{o.sugerencia}</p>
                  </div>

                  {puedeAjustar && (
                    <button
                      type="button"
                      onClick={() => {
                        onAgregarAjuste(`Sobre ${aspecto}: ${o.sugerencia}`);
                        setAgregadas((prev) => ({ ...prev, [i]: true }));
                      }}
                      className={cn(
                        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                        yaAgregada
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300",
                      )}
                    >
                      {yaAgregada ? <Check size={12} /> : <Plus size={12} />}
                      {yaAgregada ? "En ajustes" : "Incluir en ajustes"}
                    </button>
                  )}
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
