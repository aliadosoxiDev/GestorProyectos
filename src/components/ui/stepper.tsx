"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";

import "./stepper.css";

/**
 * Asistente por pasos con indicador animado. Los colores salen de los tokens
 * de shadcn (ver `stepper.css`), así que sigue el tema claro u oscuro de la app.
 *
 * Solo se renderiza el paso actual: los campos de un formulario repartido en
 * pasos deben guardar su valor en estado, no depender del `FormData`.
 */

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const SPRING =
  "linear(0, 0.0603, 0.2033, 0.3821, 0.5633, 0.7258, 0.8584, 0.9574, 1.0242, 1.0634, 1.0809, 1.0828, 1.0747, 1.0613, 1.046, 1.0313, 1.0186, 1.0085, 1.0012, 0.9965, 0.994, 0.9931, 0.9933, 0.9941, 0.9953, 0.9966, 0.9978, 0.9988, 1)";
const SETTLE = "cubic-bezier(0.22, 1, 0.36, 1)";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const size = (value: number | string) => (typeof value === "number" ? `${value}px` : value);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const ease = () =>
  typeof CSS !== "undefined" && CSS.supports?.("transition-timing-function", "linear(0, 1)")
    ? SPRING
    : "cubic-bezier(0.34, 1.4, 0.64, 1)";

type Status = "complete" | "active" | "upcoming";

export type StepProps = {
  children?: ReactNode;
  /** Etiqueta del indicador. */
  title?: ReactNode;
  /** Segunda línea, solo en la orientación vertical. */
  description?: ReactNode;
  /** Ícono del indicador en lugar del número. */
  icon?: ReactNode;
};

export function Step({ children }: StepProps) {
  return <div className="stepper__step">{children}</div>;
}

export type StepIndicatorProps = { step: number; currentStep: number; onStepClick: (step: number) => void };

export type StepperProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  children: ReactNode;
  /** Paso controlado desde fuera. Úsalo junto con `onStepChange`. */
  step?: number;
  initialStep?: number;
  onStepChange?: (step: number) => void;
  onFinalStepCompleted?: () => void;
  indicator?: "numbers" | "dots" | "bars";
  orientation?: "horizontal" | "vertical";
  transition?: "slide" | "fade" | "none";
  /** Los indicadores solo saltan a pasos ya alcanzados. */
  linear?: boolean;
  disableStepIndicators?: boolean;
  /** Restricción extra sobre a qué pasos se puede saltar desde los indicadores. */
  canSelectStep?: (step: number) => boolean;
  renderStepIndicator?: (props: StepIndicatorProps) => ReactNode;
  showFooter?: boolean;
  backButtonText?: ReactNode;
  nextButtonText?: ReactNode;
  completeButtonText?: ReactNode;
  backButtonProps?: ButtonHTMLAttributes<HTMLButtonElement>;
  nextButtonProps?: ButtonHTMLAttributes<HTMLButtonElement>;
  completedContent?: ReactNode;
  frame?: boolean;
  radius?: number;
  width?: number | string;
  stepContainerClassName?: string;
  contentClassName?: string;
  footerClassName?: string;
};

function AnimatedCheck() {
  const ref = useRef<HTMLSpanElement>(null);

  useIsomorphicLayoutEffect(() => {
    const path = ref.current?.querySelector("path");
    if (!path || typeof path.animate !== "function" || reducedMotion()) return;
    path.style.strokeDasharray = "24";
    path.animate([{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], { duration: 360, easing: SETTLE });
  }, []);

  return (
    <span ref={ref} className="stepper__check">
      <Check size={14} strokeWidth={3} />
    </span>
  );
}

export function Stepper({
  children,
  step,
  initialStep = 1,
  onStepChange,
  onFinalStepCompleted,
  indicator = "numbers",
  orientation = "horizontal",
  transition = "slide",
  linear = false,
  disableStepIndicators = false,
  canSelectStep,
  renderStepIndicator,
  showFooter = true,
  backButtonText = "Atrás",
  nextButtonText = "Continuar",
  completeButtonText = "Completar",
  backButtonProps = {},
  nextButtonProps = {},
  completedContent,
  frame = true,
  radius = 24,
  width = 440,
  className = "",
  stepContainerClassName = "",
  contentClassName = "",
  footerClassName = "",
  style,
  ...rest
}: StepperProps) {
  const steps = Children.toArray(children).filter(isValidElement) as ReactElement<StepProps>[];
  const total = steps.length;
  const controlled = typeof step === "number";
  const [internal, setInternal] = useState(initialStep);
  const current = clamp(Math.round(controlled ? step : internal), 1, total + 1);
  const completed = current > total;
  const vertical = orientation === "vertical";
  const kind = vertical ? "numbers" : indicator;
  const labelled = steps.some((entry) => entry.props.title);

  const [compact, setCompact] = useState(false);
  const [tight, setTight] = useState(false);
  const rail = vertical && !compact;
  const [reached, setReached] = useState(current);
  if (current > reached) setReached(current);

  const [view, setView] = useState({ step: current, previous: null as number | null, direction: 1, id: 0 });
  if (view.step !== current) {
    setView({ step: current, previous: view.step, direction: current > view.step ? 1 : -1, id: view.id + 1 });
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const gliderRef = useRef<HTMLSpanElement>(null);
  const markerRefs = useRef<(HTMLElement | null)[]>([]);
  const titleRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const leavingRef = useRef<HTMLDivElement>(null);
  const heightRef = useRef(0);
  const labelWidths = useRef<number[]>([]);
  const tightRef = useRef(false);
  const placedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    tightRef.current = tight;
  }, [tight]);

  const go = (target: number) => {
    const next = clamp(target, 1, total + 1);
    if (next === current) return;
    if (!controlled) setInternal(next);
    if (next > total) onFinalStepCompleted?.();
    else onStepChange?.(next);
  };

  const reachable = (number: number) =>
    !disableStepIndicators &&
    number !== current &&
    (!linear || number <= Math.min(reached, total)) &&
    (canSelectStep?.(number) ?? true);

  const statusOf = (number: number): Status =>
    completed || number < current ? "complete" : number === current ? "active" : "upcoming";

  const ariaLabel = (entry: ReactElement<StepProps>, number: number) =>
    typeof entry.props.title === "string" ? `Paso ${number}: ${entry.props.title}` : `Paso ${number}`;

  // Pliega el riel vertical en contenedores angostos y oculta las etiquetas
  // horizontales cuando no caben.
  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const folded = vertical && root.clientWidth < 520;
      setCompact(folded);
      const track = trackRef.current;
      if (!track || !labelled || (vertical && !folded)) {
        setTight(false);
        return;
      }
      const segments = markerRefs.current.slice(0, total);
      if (!tightRef.current) {
        segments.forEach((segment, index) => {
          const title = titleRefs.current[index];
          labelWidths.current[index] = title && segment?.contains(title) ? title.scrollWidth + 8 : 0;
        });
      }
      const badges = segments.reduce(
        (sum, segment) => sum + (segment?.firstElementChild?.getBoundingClientRect().width ?? 22) + 20,
        0,
      );
      const labels = labelWidths.current.slice(0, total).reduce((sum, value) => sum + (value || 0), 0);
      const room = track.clientWidth - 8 - 4 * Math.max(0, total - 1);
      setTight(badges + labels > room + 0.5);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [vertical, labelled, frame, total, kind]);

  useIsomorphicLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    heightRef.current = viewport.offsetHeight;
    const observer = new ResizeObserver(() => {
      heightRef.current = viewport.offsetHeight;
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  // Transición entre pasos: anima la altura, entra el panel nuevo y sale el anterior.
  useIsomorphicLayoutEffect(() => {
    if (view.id === 0) return;
    const viewport = viewportRef.current;
    const pane = paneRef.current;
    const leaving = leavingRef.current;
    const id = view.id;
    const reduced = reducedMotion();
    const mode = transition === "none" ? "none" : reduced ? "fade" : transition;
    const finish = () => setView((state) => (state.id === id ? { ...state, previous: null } : state));
    if (leaving && pane && leaving.contains(document.activeElement)) pane.focus({ preventScroll: true });
    if (!viewport || typeof viewport.animate !== "function" || mode === "none") {
      finish();
      return;
    }
    for (const element of [viewport, pane, leaving]) element?.getAnimations().forEach((a) => a.cancel());
    const from = heightRef.current;
    const to = viewport.offsetHeight;
    const spring = ease();
    if (Math.abs(from - to) > 0.5) {
      viewport.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: reduced ? 200 : 560,
        easing: reduced ? SETTLE : spring,
      });
    }
    const axis = vertical ? "Y" : "X";
    const shift = mode === "slide" ? 36 : 0;
    if (pane) {
      if (shift) {
        pane.animate([{ transform: `translate${axis}(${view.direction * shift}px)` }, { transform: "none" }], {
          duration: 560,
          easing: spring,
        });
      }
      pane.animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], {
        duration: 420,
        easing: "ease-out",
      });
    }
    if (leaving) {
      leaving.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 140,
        easing: "cubic-bezier(0.2, 0, 0.4, 1)",
        fill: "forwards",
      });
      const exit = leaving.animate(
        [{ transform: "none" }, { transform: `translate${axis}(${-view.direction * shift}px)` }],
        { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" },
      );
      exit.onfinish = finish;
    } else finish();
  }, [view.id]);

  // Desliza la pastilla del indicador hasta el paso actual.
  useIsomorphicLayoutEffect(() => {
    const track = trackRef.current;
    const glider = gliderRef.current;
    if (!track || !glider) return;
    const place = (animate: boolean) => {
      const segment = markerRefs.current[Math.min(current, total) - 1];
      if (!segment) return;
      const spring = ease();
      glider.style.transition = animate
        ? `transform 560ms ${spring}, width 560ms ${spring}, height 560ms ${spring}, opacity 200ms ease`
        : "opacity 200ms ease";
      glider.style.transform = `translate3d(${segment.offsetLeft}px, ${segment.offsetTop}px, 0)`;
      glider.style.width = `${segment.offsetWidth}px`;
      glider.style.height = `${segment.offsetHeight}px`;
      glider.style.opacity = completed ? "0" : "1";
    };
    place(placedRef.current && !reducedMotion());
    placedRef.current = true;
    const observer = new ResizeObserver(() => place(false));
    observer.observe(track);
    return () => observer.disconnect();
  }, [current, total, completed, kind, labelled, vertical, compact, tight]);

  const paneContent = (number: number) => (number > total ? (completedContent ?? null) : steps[number - 1]);

  const badge = (entry: ReactElement<StepProps>, number: number, status: Status) => (
    <span className="stepper__badge" data-status={status}>
      {status === "complete" ? (
        <AnimatedCheck />
      ) : entry.props.icon ? (
        <span className="stepper__glyph">{entry.props.icon}</span>
      ) : (
        number
      )}
    </span>
  );

  const header = () => {
    if (kind === "dots") {
      return (
        <div className="stepper__dots">
          {steps.map((entry, index) => {
            const number = index + 1;
            const status = statusOf(number);
            return (
              <button
                key={number}
                type="button"
                className="stepper__dot"
                data-status={status}
                aria-label={ariaLabel(entry, number)}
                aria-current={number === current ? "step" : undefined}
                disabled={!reachable(number)}
                onClick={() => go(number)}
              >
                <span className="stepper__dot-mark" data-status={status} />
              </button>
            );
          })}
        </div>
      );
    }
    if (kind === "bars") {
      return (
        <div className="stepper__bars">
          {steps.map((entry, index) => {
            const number = index + 1;
            return (
              <button
                key={number}
                type="button"
                className="stepper__bar"
                data-status={statusOf(number)}
                aria-label={ariaLabel(entry, number)}
                aria-current={number === current ? "step" : undefined}
                disabled={!reachable(number)}
                onClick={() => go(number)}
              >
                <span className="stepper__bar-track">
                  <span className="stepper__bar-fill" data-filled={completed || number <= current ? "" : undefined} />
                </span>
              </button>
            );
          })}
        </div>
      );
    }
    return (
      <div ref={trackRef} className="stepper__track" data-layout={rail ? "rail" : "row"}>
        <span ref={gliderRef} className="stepper__glider" aria-hidden="true" />
        {steps.map((entry, index) => {
          const number = index + 1;
          const status = statusOf(number);
          const title = entry.props.title;
          const text = title && !(tight && !rail) && (
            <span className="stepper__text">
              <span
                ref={(element) => {
                  titleRefs.current[index] = element;
                }}
                className="stepper__title"
                data-status={status}
              >
                {title}
              </span>
              {rail && entry.props.description && (
                <span className="stepper__description">{entry.props.description}</span>
              )}
            </span>
          );
          const ref = (element: HTMLElement | null) => {
            markerRefs.current[index] = element;
          };
          if (renderStepIndicator) {
            return (
              <div key={number} ref={ref} className="stepper__segment" data-status={status}>
                {renderStepIndicator({ step: number, currentStep: current, onStepClick: go })}
                {text}
              </div>
            );
          }
          return (
            <button
              key={number}
              ref={ref}
              type="button"
              className="stepper__segment"
              data-status={status}
              aria-label={ariaLabel(entry, number)}
              aria-current={number === current ? "step" : undefined}
              disabled={!reachable(number)}
              onClick={() => go(number)}
            >
              {badge(entry, number, status)}
              {text}
            </button>
          );
        })}
      </div>
    );
  };

  const isLast = current === total;
  const { className: backClass = "", onClick: onBackClick, ...backRest } = backButtonProps;
  const { className: nextClass = "", onClick: onNextClick, ...nextRest } = nextButtonProps;

  return (
    <div
      {...rest}
      ref={rootRef}
      className={`stepper stepper--${rail ? "vertical" : "horizontal"}${frame ? " stepper--framed" : ""} ${className}`
        .replace(/\s+/g, " ")
        .trim()}
      data-completed={completed ? "" : undefined}
      style={
        {
          "--stepper-radius": `${Math.max(0, radius)}px`,
          "--stepper-spring": SPRING,
          "--stepper-width": size(width),
          ...style,
        } as CSSProperties
      }
    >
      <div className={`stepper__header stepper__header--${kind} ${stepContainerClassName}`.trim()}>{header()}</div>
      <div className="stepper__body">
        <div ref={viewportRef} className={`stepper__viewport ${contentClassName}`.trim()} aria-live="polite">
          {view.previous !== null && (
            <div key={view.id - 1} ref={leavingRef} className="stepper__pane stepper__pane--leaving" aria-hidden="true">
              {paneContent(view.previous)}
            </div>
          )}
          <div key={view.id} ref={paneRef} className="stepper__pane" tabIndex={-1}>
            {paneContent(view.step)}
          </div>
        </div>
        {showFooter && (
          <div
            className="stepper__footer-wrap"
            data-hidden={completed ? "" : undefined}
            aria-hidden={completed ? true : undefined}
          >
            <div className="stepper__footer-clip">
              <div className={`stepper__footer ${footerClassName}`.trim()}>
                <button
                  type="button"
                  {...backRest}
                  className={`stepper__button stepper__button--back ${backClass}`.trim()}
                  data-hidden={current <= 1 ? "" : undefined}
                  tabIndex={completed ? -1 : backRest.tabIndex}
                  onClick={(event) => {
                    onBackClick?.(event);
                    if (!event.defaultPrevented) go(current - 1);
                  }}
                >
                  <ArrowLeft size={16} strokeWidth={2} />
                  <span>{backButtonText}</span>
                </button>
                <button
                  type="button"
                  {...nextRest}
                  className={`stepper__button stepper__button--next ${nextClass}`.trim()}
                  tabIndex={completed ? -1 : nextRest.tabIndex}
                  onClick={(event) => {
                    onNextClick?.(event);
                    if (!event.defaultPrevented) go(current + 1);
                  }}
                >
                  <span>{isLast ? completeButtonText : nextButtonText}</span>
                  {isLast ? <Check size={16} strokeWidth={2} /> : <ArrowRight size={16} strokeWidth={2} />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {frame && <span className="stepper__rim" aria-hidden="true" />}
    </div>
  );
}
