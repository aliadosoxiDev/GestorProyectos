"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Circle, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { CLASE_TARJETA_HUGO, HaloHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";
import { cn } from "@/lib/utils";

/**
 * Piezas comunes de los agentes de etapa (ideador, evaluador, formulador) que
 * viven arriba del chat en el panel derecho de Hugo.
 */

/** Campo de texto de los agentes dentro del panel. */
export const CAMPO_AGENTE =
  "w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-60 dark:border-white/15 dark:bg-[#0e131e] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:ring-blue-500/20";

/** Botones de los agentes: la acción principal, la secundaria, aprobar y la discreta. */
export const BOTON_AGENTE = {
  primario:
    "boton-marca inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60",
  secundario:
    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10",
  aprobar:
    "inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60",
  discreto:
    "cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-white/10",
} as const;

/** Lo que el panel de Hugo le cuenta a los agentes: si ya hay una conversación en curso o si vive en pestaña propia. */
const ContextoPanelHugo = createContext<{ conversando: boolean; enPestana: boolean }>({
  conversando: false,
  enPestana: false,
});

export function PanelHugoProvider({
  conversando,
  enPestana = false,
  children,
}: {
  conversando: boolean;
  enPestana?: boolean;
  children: ReactNode;
}) {
  return <ContextoPanelHugo.Provider value={{ conversando, enPestana }}>{children}</ContextoPanelHugo.Provider>;
}

export type TonoAgente = "neutro" | "trabajando" | "accion" | "exito" | "alerta" | "error";

const PUNTO_TONO: Record<TonoAgente, string> = {
  neutro: "bg-slate-400 dark:bg-slate-500",
  trabajando: "bg-blue-500",
  accion: "bg-blue-600 dark:bg-blue-400",
  exito: "bg-emerald-500",
  alerta: "bg-amber-500",
  error: "bg-rose-500",
};

/**
 * Tarjeta de un agente en el panel de Hugo. En modo pestaña propia permanece
 * siempre desplegada con su descripción. En modo apilado se repliega mientras se
 * conversa salvo que requiera acción del equipo.
 */
export function TarjetaAgente({
  titulo,
  descripcion,
  estado,
  tono,
  requiereAccion,
  children,
}: {
  titulo: string;
  descripcion?: string;
  estado: string;
  tono: TonoAgente;
  /** El agente espera una decisión o un dato del equipo. */
  requiereAccion: boolean;
  children: ReactNode;
}) {
  const { conversando, enPestana } = useContext(ContextoPanelHugo);
  const automatico = requiereAccion || !conversando;
  const [manual, setManual] = useState<{ abierto: boolean; base: boolean } | null>(null);
  const abierto = enPestana ? true : manual && manual.base === automatico ? manual.abierto : automatico;

  const insigniaEstado = (
    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200/80 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
      {tono === "trabajando" ? (
        <Loader2 size={10} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
      ) : (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", PUNTO_TONO[tono], tono === "accion" && "animate-pulse")} />
      )}
      <span className="truncate">{estado}</span>
    </span>
  );

  // Pestaña propia: misma firma que el inicio de Consultas (halo, orbe y título
  // centrado) y el trabajo del agente en una superficie elevada como el compositor.
  if (enPestana) {
    return (
      <div className="space-y-4">
        <div className="relative isolate px-2 pt-4 pb-1 text-center">
          <HaloHugo className="opacity-55 dark:opacity-90" />
          <OrbeHugo className="mx-auto size-11 shadow-[0_8px_24px_rgb(106_74_176/0.25)]" />
          <h3 className="mt-3 text-xl font-medium tracking-tight text-slate-900 dark:text-slate-100">{titulo}</h3>
          {descripcion && (
            <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {descripcion}
            </p>
          )}
          <div className="mt-3 flex justify-center">{insigniaEstado}</div>
        </div>
        <div className={cn(CLASE_TARJETA_HUGO, "p-4")}>{children}</div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={() => setManual({ abierto: !abierto, base: automatico })}
        aria-expanded={abierto}
        className="-mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-200/50 dark:hover:bg-white/5"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{titulo}</span>
          {insigniaEstado}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {abierto ? "Ocultar" : "Mostrar"}
          <ChevronDown size={12} className={cn("transition-transform duration-150", abierto && "rotate-180")} />
        </span>
      </button>
      {abierto && children}
    </div>
  );
}

/** Aviso de un agente: corrida detenida o fallida. */
export function AvisoAgente({ tono, children }: { tono: "alerta" | "error"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
        tono === "alerta"
          ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
          : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200",
      )}
    >
      <AlertCircle
        size={14}
        className={cn("mt-0.5 shrink-0", tono === "alerta" ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400")}
      />
      <span>{children}</span>
    </p>
  );
}

/** Error de una acción del agente. */
export function ErrorAgente({ children }: { children: ReactNode }) {
  return <p className="text-xs text-rose-700 dark:text-rose-300">{children}</p>;
}

/** Pasos de una corrida: los hechos, el que está en curso y los que faltan. */
export function PasosAgente({ pasos, actual, pie }: { pasos: readonly string[]; actual: number; pie?: ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.03]">
      <ol className="space-y-1.5">
        {pasos.map((paso, i) => {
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
                {paso}
              </span>
            </li>
          );
        })}
      </ol>
      {pie && <div className="text-[11px] text-slate-500 dark:text-slate-400">{pie}</div>}
    </div>
  );
}

/**
 * Inicia una corrida del agente con indicaciones opcionales. `colapsable` lo
 * deja como un botón discreto hasta que se quiera volver a correr.
 */
export function LanzadorAgente({
  onLanzar,
  etiquetaBoton,
  placeholder,
  ariaLabel,
  errorPorDefecto,
  sugerencias = [],
  colapsable = false,
  registrarReceptor,
}: {
  onLanzar: (indicaciones: string | null) => Promise<unknown>;
  etiquetaBoton: string;
  placeholder: string;
  ariaLabel: string;
  errorPorDefecto: string;
  /** Frases que se agregan a las indicaciones con un clic. */
  sugerencias?: readonly string[];
  colapsable?: boolean;
  /** Conecta el campo con sugerencias o ajustes enviados desde el chat o el artefacto. */
  registrarReceptor?: (receptor: ((texto?: string) => void) | null) => void;
}) {
  const [abierto, setAbierto] = useState(!colapsable);
  const [indicaciones, setIndicaciones] = useState("");
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pulso, setPulso] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!registrarReceptor) return;
    registrarReceptor((texto) => {
      setAbierto(true);
      setError(null);
      const limpio = texto?.trim();
      if (limpio) {
        setIndicaciones((actual) => {
          const base = actual.trim();
          if (!base) return limpio;
          if (base.includes(limpio)) return actual;
          return `${base}\n${limpio}`;
        });
      }
      setPulso(true);
      setTimeout(() => {
        areaRef.current?.focus();
        setPulso(false);
      }, 300);
    });
    return () => registrarReceptor(null);
  }, [registrarReceptor]);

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
        await onLanzar(indicaciones.trim() || null);
        setIndicaciones("");
      } catch (err) {
        setError(err instanceof Error ? err.message : errorPorDefecto);
      }
    });
  };

  if (colapsable && !abierto) {
    return (
      <div className="flex justify-end">
        <button type="button" onClick={() => setAbierto(true)} className={BOTON_AGENTE.secundario}>
          <RotateCcw size={12} />
          {etiquetaBoton}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {sugerencias.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sugerencias.map((s) => (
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
      )}
      <textarea
        ref={areaRef}
        value={indicaciones}
        onChange={(e) => setIndicaciones(e.target.value)}
        placeholder={placeholder}
        rows={3}
        maxLength={3000}
        disabled={pendiente}
        aria-label={ariaLabel}
        className={cn(CAMPO_AGENTE, pulso && "ring-2 ring-blue-400/70 dark:ring-blue-500/50")}
      />
      {error && <ErrorAgente>{error}</ErrorAgente>}
      <div className="flex items-center justify-end gap-2">
        {colapsable && (
          <button type="button" onClick={() => setAbierto(false)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
            Cancelar
          </button>
        )}
        <button type="button" onClick={lanzar} disabled={pendiente} className={BOTON_AGENTE.primario}>
          {pendiente ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {pendiente ? "Iniciando…" : etiquetaBoton}
        </button>
      </div>
    </div>
  );
}
