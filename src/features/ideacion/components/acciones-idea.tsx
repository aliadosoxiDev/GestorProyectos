"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Loader2, MessageSquarePlus, PencilLine, RotateCcw, Send, Sparkles, Square, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AutoRefresco } from "@/components/auto-refresco";
import { CLASE_COMPOSITOR_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo-identidad";
import { cn } from "@/lib/utils";
import { cancelarIdea, revisarIdea, solicitarIdea } from "../actions";

export const CAMPO =
  "w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20";

/** Sugerencias neutrales: no deben inclinar a Hugo hacia una modalidad. */
const SUGERENCIAS = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

export type BorradorAjuste = { texto: string; seq: number };

/** Detiene una ideación en curso para poder lanzar otra sin esperar. */
export function CancelarIdea({ ideacionId }: { ideacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const detener = () => {
    setError(null);
    iniciar(async () => {
      try {
        await cancelarIdea({ ideacionId });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo detener la ideación. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <button
        type="button"
        onClick={detener}
        disabled={pendiente}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
      >
        {pendiente ? <Loader2 size={12} className="animate-spin" /> : <Square size={11} className="fill-current" />}
        {pendiente ? "Deteniendo…" : "Detener ideación"}
      </button>
    </div>
  );
}

/** Lanza la ideación, con sugerencias rápidas e indicaciones opcionales para Hugo. */
export function SolicitarIdea({ proyectoId, secundario = false }: { proyectoId: string; secundario?: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(!secundario);
  const [indicaciones, setIndicaciones] = useState("");
  const [error, setError] = useState<string | null>(null);
  const reducir = useReducedMotion();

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

  const agregarSugerencia = (sugerencia: string) => {
    setIndicaciones((actual) => {
      const limpio = actual.trim();
      if (!limpio) return sugerencia;
      if (limpio.toLowerCase().includes(sugerencia.toLowerCase())) return actual;
      return `${limpio}. ${sugerencia}`;
    });
  };

  if (secundario && !abierto) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <RotateCcw size={14} />
          Volver a idear
        </button>
      </div>
    );
  }

  const formulario = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">Sugerencias:</span>
        {SUGERENCIAS.map((s) => (
          <motion.button
            key={s}
            type="button"
            disabled={pendiente}
            whileTap={reducir ? undefined : { scale: 0.96 }}
            onClick={() => agregarSugerencia(s)}
            className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
          >
            + {s}
          </motion.button>
        ))}
      </div>

      <label className="block space-y-1.5">
        <span className="sr-only">Indicaciones para Hugo (opcional)</span>
        <textarea
          value={indicaciones}
          onChange={(e) => setIndicaciones(e.target.value)}
          placeholder="Indicaciones opcionales para Hugo, por ejemplo enfoque territorial, línea preferida o restricciones del contribuyente"
          rows={2}
          maxLength={3000}
          disabled={pendiente}
          className={CAMPO}
        />
      </label>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        {secundario && (
          <button
            type="button"
            onClick={() => setAbierto(false)}
            disabled={pendiente}
            className="cursor-pointer rounded-full px-3.5 py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            Cancelar
          </button>
        )}
        <motion.button
          type="button"
          onClick={idear}
          disabled={pendiente}
          whileTap={reducir ? undefined : { scale: 0.97 }}
          className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-5 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {pendiente ? "Iniciando…" : "Idear con Hugo"}
        </motion.button>
      </div>
    </div>
  );

  // En el panel inicial la superficie de Hugo la pone el contenedor. Al volver a idear, la trae consigo.
  if (!secundario) return formulario;

  return (
    <motion.div
      initial={reducir ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducir ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="relative isolate"
    >
      <HaloHugo />
      <div className={cn(CLASE_COMPOSITOR_HUGO, "space-y-4 p-5")}>
        <div className="space-y-1.5">
          <MarcaHugo />
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Hugo arma una idea nueva desde cero. Vuelve a investigar el territorio y lee el expediente actual.
          </p>
        </div>
        {formulario}
      </div>
    </motion.div>
  );
}

/**
 * Barra pegajosa de decisión: permite aprobar en un clic o abrir el cajón
 * de ajustes (alimentado también desde las observaciones del validador).
 */
export function RevisionIdea({
  ideacionId,
  borradorAjuste,
}: {
  ideacionId: string;
  borradorAjuste?: BorradorAjuste | null;
}) {
  const [pendiente, iniciar] = useTransition();
  const [cajonAbierto, setCajonAbierto] = useState(false);
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [decisionEnviada, setDecisionEnviada] = useState<"aprobada" | "ajustes" | null>(null);
  const [pulsoCampo, setPulsoCampo] = useState(false);

  const areaRef = useRef<HTMLTextAreaElement>(null);
  const ultimaSeq = useRef(0);
  const reducir = useReducedMotion();
  const ocupado = pendiente || decisionEnviada !== null;

  useEffect(() => {
    if (!borradorAjuste || borradorAjuste.seq === ultimaSeq.current) return;
    ultimaSeq.current = borradorAjuste.seq;
    setCajonAbierto(true);
    setError(null);
    setComentario((prev) => {
      const linea = `- ${borradorAjuste.texto.trim()}`;
      if (!prev.trim()) return linea;
      if (prev.includes(borradorAjuste.texto.trim())) return prev;
      return `${prev.trimEnd()}\n${linea}`;
    });
    setPulsoCampo(true);
    const id = setTimeout(() => {
      areaRef.current?.focus();
      setPulsoCampo(false);
    }, 650);
    return () => clearTimeout(id);
  }, [borradorAjuste]);

  const decidir = (aprobada: boolean) => {
    setError(null);
    if (!aprobada && !comentario.trim()) {
      setCajonAbierto(true);
      setError("Escribe qué debe ajustar Hugo en la nueva versión.");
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
        setError(err instanceof Error ? err.message : "No se pudo registrar la revisión. Intenta de nuevo.");
      }
    });
  };

  if (decisionEnviada) {
    return (
      <motion.div
        initial={reducir ? { opacity: 1 } : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-lg backdrop-blur-md",
          decisionEnviada === "aprobada"
            ? "border-emerald-200 bg-emerald-50/95 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/90 dark:text-emerald-100"
            : "border-blue-200 bg-blue-50/95 text-blue-900 dark:border-blue-500/30 dark:bg-blue-950/90 dark:text-blue-100",
        )}
      >
        <AutoRefresco activo cadaMs={1500} />
        <span className="flex items-center gap-2 text-sm font-medium">
          <Check size={16} className="shrink-0" />
          {decisionEnviada === "aprobada"
            ? "Idea aprobada. Hugo empieza a preparar los formatos ART…"
            : "Ajustes enviados. Hugo prepara una nueva versión…"}
        </span>
        <Loader2 size={15} className="shrink-0 animate-spin opacity-70" />
      </motion.div>
    );
  }

  return (
    <div className="sticky bottom-3 z-20 rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-[0_10px_30px_rgb(15_23_42/0.09)] backdrop-blur-md dark:border-white/15 dark:bg-[#121824]/95 dark:shadow-[0_12px_32px_rgb(0_0_0/0.45)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {cajonAbierto ? "Indica los ajustes para Hugo" : "¿La idea está lista para estructurar?"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {cajonAbierto
              ? "Hugo generará una nueva versión partiendo de esta propuesta."
              : "Al aprobarla, se precarga la clasificación y Hugo llena los formatos ART."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!cajonAbierto && (
            <button
              type="button"
              onClick={() => {
                setCajonAbierto(true);
                setTimeout(() => areaRef.current?.focus(), 60);
              }}
              disabled={ocupado}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <PencilLine size={14} />
              Pedir ajustes
            </button>
          )}
          <motion.button
            type="button"
            onClick={() => decidir(true)}
            disabled={ocupado}
            whileTap={reducir ? undefined : { scale: 0.97 }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {comentario.trim() ? "Aprobar con nota" : "Aprobar idea"}
          </motion.button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {cajonAbierto && (
          <motion.div
            key="cajon-revision"
            initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducir ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <MessageSquarePlus size={13} />
                  Comentario o lista de ajustes
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCajonAbierto(false);
                    setError(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
                >
                  <X size={12} />
                  Cerrar
                </button>
              </div>
              <textarea
                ref={areaRef}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                placeholder="Qué debe ajustar Hugo para la siguiente versión, o una nota opcional si decides aprobar"
                rows={3}
                maxLength={3000}
                disabled={ocupado}
                className={cn(CAMPO, pulsoCampo && "ring-2 ring-blue-400/70 dark:ring-blue-500/50")}
              />
              {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <motion.button
                  type="button"
                  onClick={() => decidir(false)}
                  disabled={ocupado}
                  whileTap={reducir ? undefined : { scale: 0.97 }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                  Enviar ajustes a Hugo
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
