"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Check, ChevronDown, Sparkles, X } from "lucide-react";

import "./thought-line.css";

/**
 * Indicador de "pensando" para todos los flujos de Hugo en la app. Mientras
 * `working` está activo la etiqueta brilla y corre un cronómetro; al terminar
 * se asienta en `doneLabel` con el tiempo final. Si recibe `steps`, muestra
 * la traza de pasos plegable bajo la etiqueta.
 *
 * Las animaciones usan la Web Animations API y respetan
 * `prefers-reduced-motion`.
 */

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const GLYPH_DONE = 0.55;
const EMPTY_STEPS: string[] = [];

/** Décimas de segundo a texto corto: `2.3s` o `1m 4.0s`. */
const fmt = (ds: number) =>
  ds < 600 ? `${(ds / 10).toFixed(1)}s` : `${Math.floor(ds / 600)}m ${((ds % 600) / 10).toFixed(1)}s`;
/** Lo mismo para lectores de pantalla. */
const spoken = (ds: number) =>
  ds < 600
    ? `${(ds / 10).toFixed(1)} segundos`
    : `${Math.floor(ds / 600)} minutos ${((ds % 600) / 10).toFixed(1)} segundos`;

const QUERY_MOVIMIENTO = "(prefers-reduced-motion: reduce)";
function useMovimientoReducido() {
  return useSyncExternalStore(
    (avisar) => {
      const mq = window.matchMedia(QUERY_MOVIMIENTO);
      mq.addEventListener("change", avisar);
      return () => mq.removeEventListener("change", avisar);
    },
    () => window.matchMedia(QUERY_MOVIMIENTO).matches,
    () => false,
  );
}

/** Anima la opacidad hasta `valor` desde la actual y la deja ahí. */
const opacarA = (el: HTMLElement, valor: number, segundos: number) =>
  el.animate([{ opacity: valor }], { duration: segundos * 1000, easing: EASE_OUT, fill: "forwards" });

/** Detiene una animación conservando el valor en que iba. */
function detener(a: Animation) {
  try {
    a.commitStyles();
  } catch {
    // El elemento ya no está en el documento: no hay estilo que conservar.
  }
  a.cancel();
}

export type ThoughtLineProps = {
  label?: string;
  /** Texto al terminar. Por defecto, "Pensó durante" con cronómetro o "Listo" sin él. */
  doneLabel?: string;
  renderLabel?: (texto: string, trabajando: boolean) => ReactNode;
  glyph?: "sparkle" | "dot" | "none" | ReactNode;
  steps?: string[];
  /** Lo que se despliega bajo cada paso, en el mismo orden (p. ej. el código que corrió). */
  details?: readonly ReactNode[];
  /** Qué pasos fallaron, en el mismo orden: llevan una equis en vez del chulo. */
  failed?: readonly boolean[];
  collapsible?: boolean;
  collapseOnSettle?: boolean;
  /** Si la traza arranca desplegada. Por defecto sí. */
  defaultOpen?: boolean;
  color?: string;
  glyphColor?: string;
  fontSize?: number;
  breathPeriod?: number;
  breathDepth?: number;
  shimmer?: boolean;
  shimmerDuration?: number;
  settleDuration?: number;
  settleBlur?: number;
  working?: boolean;
  /** Segundos tras los que se asienta solo. 0 para no hacerlo. */
  settleAfter?: number;
  /** Segundos transcurridos, si los controla quien lo usa. */
  elapsed?: number;
  showTimer?: boolean;
  /** Corta la etiqueta larga con puntos suspensivos en vez de bajarla de línea. El texto completo sale al pasar el cursor. */
  unaLinea?: boolean;
  onSettle?: (segundos: number) => void;
  className?: string;
  style?: CSSProperties;
};

export function ThoughtLine({
  label = "Pensando…",
  doneLabel = "",
  renderLabel,
  glyph = "sparkle",
  steps = EMPTY_STEPS,
  details,
  failed,
  collapsible = true,
  collapseOnSettle = true,
  defaultOpen = true,
  color = "currentColor",
  glyphColor = "",
  fontSize = 16,
  breathPeriod = 1.6,
  breathDepth = 0.45,
  shimmer = true,
  shimmerDuration = 1.8,
  settleDuration = 350,
  settleBlur = 2,
  working = true,
  settleAfter = 0,
  elapsed,
  showTimer = true,
  unaLinea = false,
  onSettle,
  className = "",
  style,
}: ThoughtLineProps) {
  const reduce = useMovimientoReducido();
  const [autoSettled, setAutoSettled] = useState(false);
  const [open, setOpen] = useState(defaultOpen);
  const isWorking = working && !autoSettled;
  const doneText = doneLabel || (showTimer ? "Pensó durante" : "Listo");
  const hasTrace = steps.length > 0;
  const depth = reduce ? Math.min(breathDepth, 0.2) : breathDepth;
  const period = reduce ? breathPeriod * 1.5 : breathPeriod;
  const trough = 1 - depth;
  const sheen = shimmer && !reduce;

  const glyphRef = useRef<HTMLSpanElement>(null);
  const breathRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const stackRef = useRef<HTMLSpanElement>(null);
  const workRef = useRef<HTMLSpanElement>(null);
  const doneRef = useRef<HTMLSpanElement>(null);
  const dsRef = useRef(0);
  const prevWorking = useRef(isWorking);
  const latest = useRef({ onSettle });
  useLayoutEffect(() => {
    latest.current = { onSettle };
  });
  /** Región que anuncia el estado a lectores de pantalla; se escribe sin re-renderizar. */
  const srRef = useRef<HTMLSpanElement>(null);

  // Volver a trabajar anula el asentamiento automático anterior.
  const [workingPrevio, setWorkingPrevio] = useState(working);
  if (workingPrevio !== working) {
    setWorkingPrevio(working);
    if (working) setAutoSettled(false);
  }
  // Abierto mientras trabaja; al asentarse se pliega si así se pidió.
  const [isWorkingPrevio, setIsWorkingPrevio] = useState(isWorking);
  if (isWorkingPrevio !== isWorking) {
    setIsWorkingPrevio(isWorking);
    if (isWorking) setOpen(true);
    else if (collapseOnSettle) setOpen(false);
  }

  useEffect(() => {
    const glyphEl = glyphRef.current;
    const breathEl = breathRef.current;
    if (!breathEl) return undefined;
    const s = settleDuration / 1000;
    const loop = (el: HTMLElement, delay: number) =>
      el.animate([{ opacity: trough }, { opacity: 1 }, { opacity: trough }], {
        duration: period * 1000,
        easing: EASE_IN_OUT,
        iterations: Infinity,
        delay: delay * 1000,
        fill: "both",
      });
    let cancelled = false;
    const running: Animation[] = [];
    if (isWorking) {
      if (depth > 0) {
        if (sheen) running.push(opacarA(breathEl, 1, 0.2));
        if (glyphEl) {
          const lead = opacarA(glyphEl, trough, 0.2);
          running.push(lead);
          lead.finished.then(
            () => {
              if (cancelled) return;
              running.push(loop(glyphEl, 0));
              if (!sheen) running.push(loop(breathEl, 0.14));
            },
            () => {},
          );
        } else if (!sheen) {
          running.push(loop(breathEl, 0.14));
        }
      } else {
        if (glyphEl) running.push(opacarA(glyphEl, 1, 0.2));
        running.push(opacarA(breathEl, 1, 0.2));
      }
    } else {
      if (glyphEl) running.push(opacarA(glyphEl, GLYPH_DONE, s));
      running.push(opacarA(breathEl, 1, s));
    }
    return () => {
      cancelled = true;
      running.forEach(detener);
    };
  }, [isWorking, period, depth, trough, settleDuration, glyph, sheen]);

  useLayoutEffect(() => {
    const paint = (ds: number) => {
      dsRef.current = ds;
      if (timerRef.current) timerRef.current.textContent = fmt(ds);
    };
    if (elapsed != null) {
      paint(Math.round(elapsed * 10));
      return undefined;
    }
    if (!isWorking) return undefined;
    const startedAt = performance.now();
    paint(0);
    const id = setInterval(() => {
      const ds = Math.floor((performance.now() - startedAt) / 100);
      paint(ds);
      if (settleAfter > 0 && ds >= Math.round(settleAfter * 10)) setAutoSettled(true);
    }, 100);
    return () => clearInterval(id);
  }, [isWorking, elapsed, settleAfter]);

  // El cronómetro se desliza para quedar pegado a la etiqueta visible.
  useLayoutEffect(() => {
    const t = timerRef.current;
    const stack = stackRef.current;
    if (!t || !stack) return undefined;
    const place = (glide: boolean) => {
      const active = isWorking ? workRef.current : doneRef.current;
      if (!active) return;
      const shift = active.offsetWidth - stack.offsetWidth;
      if (!glide) t.style.transition = "none";
      t.style.transform = `translateX(${shift}px)`;
      if (!glide) {
        void t.offsetWidth;
        t.style.transition = "";
      }
    };
    place(prevWorking.current !== isWorking);
    prevWorking.current = isWorking;
    const ro = new ResizeObserver(() => place(false));
    if (workRef.current) ro.observe(workRef.current);
    if (doneRef.current) ro.observe(doneRef.current);
    return () => ro.disconnect();
  }, [isWorking, label, doneText, fontSize, showTimer]);

  useEffect(() => {
    const sr = srRef.current;
    if (isWorking) {
      if (sr) sr.textContent = label;
      return;
    }
    if (sr) sr.textContent = showTimer ? `${doneText} ${spoken(dsRef.current)}` : doneText;
    latest.current.onSettle?.(dsRef.current / 10);
    // Solo al cambiar de estado: la etiqueta puede cambiar sin anunciarse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorking]);

  const toggle = hasTrace && collapsible;
  const head = (
    <>
      {glyph !== "none" ? (
        <span ref={glyphRef} className="thought-line__glyph" aria-hidden="true">
          {glyph === "sparkle" ? (
            <Sparkles size="100%" strokeWidth={2} />
          ) : glyph === "dot" ? (
            <span className="thought-line__dot" />
          ) : (
            glyph
          )}
        </span>
      ) : null}
      <span ref={stackRef} className="thought-line__label" aria-hidden="true">
        <span ref={workRef} className="thought-line__text" data-active={isWorking ? "" : undefined}>
          <span ref={breathRef} className="thought-line__breath" data-shimmer={sheen ? "" : undefined}>
            {renderLabel ? renderLabel(label, true) : label}
          </span>
        </span>
        <span
          ref={doneRef}
          className="thought-line__text thought-line__text--done"
          data-active={isWorking ? undefined : ""}
        >
          {renderLabel ? renderLabel(doneText, false) : doneText}
        </span>
      </span>
      {showTimer ? (
        <span ref={timerRef} className="thought-line__timer" data-done={isWorking ? undefined : ""} aria-hidden="true">
          0.0s
        </span>
      ) : null}
      {collapsible ? (
        <span className="thought-line__chevron" data-on={hasTrace ? "" : undefined} aria-hidden="true">
          <ChevronDown size="1em" strokeWidth={2.2} />
        </span>
      ) : null}
      <span ref={srRef} className="thought-line__sr" role="status" />
    </>
  );

  return (
    <div
      className={`thought-line${className ? ` ${className}` : ""}`}
      data-working={isWorking ? "" : undefined}
      data-open={open && hasTrace ? "" : undefined}
      data-una-linea={unaLinea ? "" : undefined}
      title={unaLinea && isWorking ? label : undefined}
      style={
        {
          "--tl-font": `${fontSize}px`,
          "--tl-color": color,
          "--tl-glyph": glyphColor || color,
          "--tl-settle": `${settleDuration}ms`,
          "--tl-blur": `${settleBlur}px`,
          "--tl-shimmer": `${shimmerDuration}s`,
          ...style,
        } as CSSProperties
      }
    >
      {collapsible ? (
        <button
          type="button"
          className="thought-line__head"
          data-toggle={toggle ? "" : undefined}
          aria-expanded={toggle ? open : undefined}
          tabIndex={toggle ? 0 : -1}
          onClick={() => {
            if (toggle) setOpen((v) => !v);
          }}
        >
          {head}
        </button>
      ) : (
        <div className="thought-line__head">{head}</div>
      )}
      {hasTrace ? (
        <div className="thought-line__trace" data-open={open ? "" : undefined} aria-hidden={!open} inert={!open}>
          <div className="thought-line__fold">
            <div className="thought-line__steps">
              {steps.map((text, i) => {
                const done = !isWorking || i < steps.length - 1;
                const detail = details?.[i];
                return (
                  <div key={`${i}-${text}`} className="thought-line__step" data-done={done ? "" : undefined}>
                    <span className="thought-line__mark" aria-hidden="true">
                      {failed?.[i] ? <X size="1em" strokeWidth={2.5} /> : done ? <Check size="1em" strokeWidth={2.5} /> : <i className="thought-line__pulse" />}
                    </span>
                    {detail ? (
                      <details className="thought-line__detail">
                        <summary className="thought-line__step-text">
                          <span>{text}</span>
                          <ChevronDown size="1em" strokeWidth={2.2} aria-hidden="true" />
                        </summary>
                        {detail}
                      </details>
                    ) : (
                      <span className="thought-line__step-text">{text}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
