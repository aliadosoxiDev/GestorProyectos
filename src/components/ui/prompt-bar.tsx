"use client";

import {
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Check, ChevronDown, CircleHelp, File, Mic, Plus, Sparkles, X, type LucideIcon } from "lucide-react";
import Image from "next/image";

import { dictadoDisponible, dictar, ErrorDictado } from "./dictado";
import "./prompt-bar.css";

/**
 * Barra de entrada para todos los chatbots de la app. Escribir `/` abre la
 * lista de comandos y `@` la de `mentions` o, sin ellas, la de fuentes. Modelos, esfuerzo, adjuntos y dictado
 * son opcionales: cada uno aparece solo si se le pasan datos o un callback.
 *
 * Con `dictation` el micrófono transcribe en el navegador: el texto aparece
 * mientras se habla y queda en el campo al pulsar de nuevo o al callar.
 *
 * El botón de enviar se transforma en detener mientras `busy` está activo.
 *
 * Con `value` el texto lo controla quien la usa: al enviar no se borra solo,
 * así puede conservarlo si el envío falla.
 */

export type PromptBarFuente = {
  key: string;
  name: string;
  description?: string;
  icon: LucideIcon | ReactNode;
  /** Al elegirla se llama a `onAttach` en lugar de insertar `@nombre`. */
  attach?: boolean;
  /** Al elegirla se abre la lista de `mentions`, como al escribir `@`. */
  mention?: boolean;
  /** Al elegirla se abre la lista de `commands`, como al escribir `/`. */
  command?: boolean;
};

/** Un archivo sobre el campo, listo para enviarse. Los guarda quien usa la barra. */
export type PromptBarAdjunto = { key: string; name: string; icon?: LucideIcon | ReactNode; title?: string };

export type PromptBarComando = {
  key: string;
  /** Lo que se muestra en la lista, con la barra inicial: `/resumen`. */
  name: string;
  description?: string;
  /** Texto que reemplaza al comando al elegirlo. Sin él se inserta `name`. */
  text?: string;
};

/** `logo`: URL del logo del proveedor (SVG o PNG en `public/`), se pinta a 14 px. */
export type PromptBarModelo = { key: string; name: string; tag?: string; logo?: string };

function LogoModelo({ src }: { src: string }) {
  return <Image className="prompt-bar__logo" src={src} alt="" width={14} height={14} aria-hidden="true" />;
}

export type PromptBarEnvio = { model?: PromptBarModelo; effort: string };

export type PromptBarProps = {
  placeholder?: string;
  sources?: PromptBarFuente[];
  commands?: PromptBarComando[];
  models?: PromptBarModelo[];
  defaultModel?: string;
  onModelChange?: (modelo: PromptBarModelo) => void;
  efforts?: string[];
  defaultEffort?: string;
  onEffortChange?: (effort: string) => void;
  busy?: boolean;
  onSend?: (texto: string, envio: PromptBarEnvio) => void;
  onStop?: () => void;
  /** Texto controlado. Sin él, la barra guarda su propio borrador. */
  value?: string;
  onValueChange?: (texto: string) => void;
  /** Bloquea la escritura y el envío. */
  disabled?: boolean;
  /** Permite enviar con el campo vacío. */
  allowEmpty?: boolean;
  /** Texto del botón de enviar en lugar de la flecha, para una acción concreta como "Idear". */
  sendLabel?: string;
  /** En false, Enter hace salto de línea y solo el botón envía. */
  enterSends?: boolean;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  /** Lo que se puede señalar con `@`. Sin esto, `@` muestra las fuentes. */
  mentions?: PromptBarFuente[];
  /** Los archivos que van con el mensaje. Como `value`, no se borran solos al enviar. */
  attachments?: PromptBarAdjunto[];
  onRemoveAttachment?: (key: string) => void;
  /** Recibe la fuente que se eligió en el menú. */
  onAttach?: (source: string) => void;
  /** Archivos pegados en el campo, como una captura de pantalla. */
  onPasteFiles?: (files: File[]) => void;
  /** Muestra el micrófono si el navegador sabe transcribir. */
  dictation?: boolean;
  /** Idioma del dictado, BCP 47. */
  dictationLang?: string;
  maxLength?: number;
  ariaLabel?: string;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  /** Ancho máximo: número en píxeles o cualquier longitud CSS. */
  width?: number | string;
  radius?: number;
  maxRows?: number;
  morphDuration?: number;
  squash?: number;
  tilt?: number;
  pressScale?: number;
  className?: string;
};

type Token = { kind: "at" | "slash"; query: string; start: number };
type Menu = "at" | "slash" | "model" | "effort";
type Fila = PromptBarFuente | PromptBarComando | PromptBarModelo;

const ARROW_UP = [12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11];
const SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
const LINE = 22;
const EDGE = 11;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pathAt = (a: number[], b: number[], t: number) => {
  let d = "";
  for (let i = 0; i < a.length; i += 2) {
    d += `${i ? "L" : "M"}${mix(a[i], b[i], t).toFixed(2)} ${mix(a[i + 1], b[i + 1], t).toFixed(2)}`;
  }
  return `${d}Z`;
};

/** Aproxima la curva cubic-bezier(0.77, 0, 0.175, 1) del diseño original. */
const easeInOut = (k: number) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2);

/** Filas de `mentions` que se muestran a la vez: con cientos, se escribe para filtrar. */
const MAX_MENCIONES = 40;

/** Sin tildes ni mayúsculas, para buscar por nombre. */
const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Los comandos cuyo nombre empieza así y después los que lo dicen en su descripción. */
function buscarComandos(comandos: readonly PromptBarComando[], busqueda: string): PromptBarComando[] {
  const q = plano(busqueda);
  const porNombre = comandos.filter((c) => plano(c.name.replace(/^\//, "")).startsWith(q));
  return q ? [...porNombre, ...comandos.filter((c) => !porNombre.includes(c) && plano(c.description ?? "").includes(q))] : porNombre;
}

const parseToken = (draft: string): Token | null => {
  const m = /(^|\s)([@/])([\p{L}\p{N}_.-]*)$/u.exec(draft);
  if (!m) return null;
  return { kind: m[2] === "@" ? "at" : "slash", query: m[3].toLowerCase(), start: m.index + m[1].length };
};

const renderIcon = (icon: LucideIcon | ReactNode, size: number) => {
  if (isValidElement(icon)) return icon;
  const Icono = icon as LucideIcon;
  return <Icono size={size} strokeWidth={1.8} />;
};

/** Solo en el cliente se sabe si el navegador transcribe. */
const sinSuscripcion = () => () => {};
function useDictadoDisponible() {
  return useSyncExternalStore(sinSuscripcion, dictadoDisponible, () => false);
}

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

function SendGlyph({
  busy,
  morphDuration,
  squash,
  tilt,
}: {
  busy: boolean;
  morphDuration: number;
  squash: number;
  tilt: number;
}) {
  const reduce = useMovimientoReducido();
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const t = useRef(busy ? 1 : 0);
  // El trazo se anima fuera de React: este valor solo sirve para el primer render.
  const [inicial] = useState(() => pathAt(ARROW_UP, SQUARE, busy ? 1 : 0));

  useEffect(() => {
    const target = busy ? 1 : 0;
    const dir = busy ? 1 : -1;
    const from = t.current;
    if (from === target) return undefined;

    const paint = (v: number) => {
      t.current = v;
      pathRef.current?.setAttribute("d", pathAt(ARROW_UP, SQUARE, v));
      const goo = reduce ? 0 : Math.sin(v * Math.PI);
      const sx = 1 - squash * goo;
      if (svgRef.current) {
        svgRef.current.style.transform = goo ? `rotate(${dir * tilt * goo}deg) scale(${sx}, ${1 / sx})` : "";
      }
    };

    if (reduce) {
      paint(target);
      return undefined;
    }
    const duracion = morphDuration * Math.abs(target - from);
    const inicio = performance.now();
    let raf = 0;
    const paso = (ahora: number) => {
      const k = Math.min(1, (ahora - inicio) / Math.max(1, duracion));
      paint(mix(from, target, easeInOut(k)));
      if (k < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [busy, morphDuration, reduce, squash, tilt]);

  return (
    <svg
      ref={svgRef}
      className="prompt-bar__glyph"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path ref={pathRef} d={inicial} />
    </svg>
  );
}

export function PromptBar({
  placeholder = "Escribe tu mensaje",
  sources = [],
  commands = [],
  models = [],
  defaultModel = "",
  onModelChange,
  efforts = [],
  defaultEffort = "",
  onEffortChange,
  busy = false,
  onSend,
  onStop,
  value,
  onValueChange,
  disabled = false,
  allowEmpty = false,
  sendLabel,
  enterSends = true,
  inputRef: inputRefExterno,
  mentions,
  attachments = [],
  onRemoveAttachment,
  onAttach,
  onPasteFiles,
  dictation = false,
  dictationLang = "es-CO",
  maxLength,
  ariaLabel = "Mensaje",
  background = "#27272a",
  color = "#f5f5f5",
  menuBackground = "#323236",
  sparkColor = "#e5533a",
  sparkBoost = 1,
  width = 400,
  radius = 16,
  maxRows = 5,
  morphDuration = 240,
  squash = 0.12,
  tilt = 8,
  pressScale = 0.96,
  className = "",
}: PromptBarProps) {
  const reduce = useMovimientoReducido();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRefPropio = useRef<HTMLTextAreaElement>(null);
  const inputRef = inputRefExterno ?? inputRefPropio;
  const glowRef = useRef<HTMLSpanElement>(null);
  const sparkRef = useRef<HTMLCanvasElement>(null);
  const typing = useRef({ energy: 0, strokes: 0 });
  const boost = useRef(sparkBoost);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastOpen = useRef<Menu | null>(null);
  const dictado = useRef<{ seq: number; detener: AbortController | null }>({ seq: 0, detener: null });
  const puedeDictar = useDictadoDisponible() && dictation;

  const [borrador, setBorrador] = useState("");
  const controlado = value !== undefined;
  const draft = controlado ? value : borrador;
  // El último texto, para actualizarlo desde callbacks asíncronos (dictado).
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const setDraft = (siguiente: string | ((d: string) => string)) => {
    const texto = typeof siguiente === "function" ? siguiente(draftRef.current) : siguiente;
    draftRef.current = texto;
    if (!controlado) setBorrador(texto);
    onValueChange?.(texto);
  };
  const [modelKey, setModelKey] = useState(defaultModel);
  const [plusOpen, setPlusOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [effortIndex, setEffortIndex] = useState(() => {
    const i = efforts.indexOf(defaultEffort);
    return i >= 0 ? i : Math.max(0, Math.floor((efforts.length - 1) / 2));
  });
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [listening, setListening] = useState(false);
  const [avisoVoz, setAvisoVoz] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);

  const model = models.find((m) => m.key === modelKey) ?? models[0];
  const token = dismissed ? null : parseToken(draft);
  // Sin fuentes ni comandos, escribir `@` o `/` no abre ningún menú.
  const tokenKind = token && (token.kind === "at" ? (mentions ?? sources).length : commands.length) > 0 ? token.kind : null;
  const open: Menu | null = plusOpen ? "at" : (tokenKind ?? (modelOpen ? "model" : effortOpen ? "effort" : null));
  const query = plusOpen ? "" : (token?.query ?? "");
  const list: Fila[] =
    open === "at"
      ? plusOpen || !mentions
        ? sources.filter((s) => s.name.toLowerCase().includes(query))
        : mentions.filter((s) => plano(s.name).includes(plano(query))).slice(0, MAX_MENCIONES)
      : open === "slash"
        ? buscarComandos(commands, query)
        : open === "model"
          ? models
          : [];
  /** Cambia solo cuando cambian las filas visibles, para recolocar el resaltado. */
  const filas = list.map((f) => f.key).join(" ");
  const cursor = Math.min(active, Math.max(0, list.length - 1));
  const canSend = !disabled && (allowEmpty || draft.trim().length > 0 || attachments.length > 0);
  const armed = busy || canSend;
  const level = efforts[effortIndex] ?? "";
  const maxed = efforts.length > 1 && effortIndex === efforts.length - 1;

  useEffect(() => {
    boost.current = sparkBoost;
  }, [sparkBoost]);

  const focusInput = () => inputRef.current?.focus({ preventScroll: true });
  const closeMenus = () => {
    setPlusOpen(false);
    setModelOpen(false);
    setEffortOpen(false);
  };
  /**
   * Abre o cierra un menú desde su botón. El foco va primero: enfocar el campo
   * cierra los menús, y si fuera después se llevaría el que se acaba de abrir.
   */
  const alternarMenu = (menu: "at" | "model" | "effort") => {
    focusInput();
    setPlusOpen(menu === "at" && !plusOpen);
    setModelOpen(menu === "model" && !modelOpen);
    setEffortOpen(menu === "effort" && !effortOpen);
  };

  // El resaltado se desliza a la fila activa, salvo al abrir el menú.
  useLayoutEffect(() => {
    const glow = glowRef.current;
    if (!glow || !open) return;
    const row = rowRefs.current[cursor];
    if (!row) {
      glow.style.opacity = "0";
      return;
    }
    const fresh = lastOpen.current !== open;
    lastOpen.current = open;
    if (fresh) glow.style.transition = "none";
    glow.style.top = `${row.offsetTop}px`;
    glow.style.height = `${row.offsetHeight}px`;
    glow.style.opacity = "1";
    if (fresh) {
      void glow.offsetHeight;
      glow.style.transition = "";
    }
  }, [open, cursor, filas]);
  useEffect(() => {
    if (!open) lastOpen.current = null;
  }, [open]);

  useEffect(() => {
    if (!plusOpen && !modelOpen && !effortOpen) return undefined;
    const onDown = (e: globalThis.PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setPlusOpen(false);
      setModelOpen(false);
      setEffortOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [plusOpen, modelOpen, effortOpen]);

  // El área de texto crece con el contenido hasta `maxRows` líneas. Si la barra
  // se monta oculta (p. ej. en una pestaña inactiva), `scrollHeight` vale 0, por
  // eso el alto nunca baja de una línea.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    const max = LINE * maxRows;
    el.style.height = `${Math.max(LINE, Math.min(el.scrollHeight, max))}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [draft, maxRows, inputRef]);

  // Al desmontar se descarta cualquier dictado en curso.
  useEffect(() => {
    const d = dictado.current;
    return () => {
      d.seq += 1;
      d.detener?.abort();
    };
  }, []);

  // Chispas en el fondo cuando el esfuerzo está al máximo. Escribir las acelera.
  useEffect(() => {
    const canvas = sparkRef.current;
    if (!maxed || reduce || !canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    typing.current.strokes = 0;
    let raf = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let due = 0;
    let speed = 1;
    let pulse = 0;
    let twinkleClock = 0;
    let swayClock = 0;
    const parts: {
      x: number;
      y: number;
      r: number;
      vy: number;
      sway: number;
      phase: number;
      life: number;
      span: number;
    }[] = [];
    let resizePending = false;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (burst: boolean) => {
      parts.push({
        x: Math.random() * w,
        y: burst ? h * (0.2 + Math.random() * 0.8) : h + 3,
        r: 0.9 + Math.random() * 1.1,
        vy: -(7 + Math.random() * 9),
        sway: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
        life: burst ? Math.random() * 1.2 : 0,
        span: 2.4 + Math.random() * 2.4,
      });
    };
    const tick = (now: number) => {
      if (resizePending) {
        resizePending = false;
        resize();
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const typed = typing.current;
      const gain = boost.current;
      typed.energy *= Math.exp(-dt / 0.85);
      pulse *= Math.exp(-dt / 0.16);
      if (typed.strokes > 0) {
        typed.strokes = 0;
        if (gain > 0) pulse = 1;
      }
      const energy = typed.energy * gain;
      speed += (1 + energy * 3.2 - speed) * (1 - Math.exp(-dt / 0.14));
      // Integrar las fases con `dt` evita saltos bruscos cuando cambia `energy` al teclear.
      twinkleClock += (dt / 0.16) * (1 + energy * 0.9);
      swayClock += (dt / 0.9) * (1 + energy * 0.8);
      due += dt * (1 + energy * 0.7);
      while (due > 0.14) {
        due -= 0.14;
        if (parts.length < 36) spawn(false);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = sparkColor;
      ctx.shadowColor = sparkColor;
      ctx.shadowBlur = 6 + energy * 10 + pulse * 6;
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.life += dt;
        if (p.life > p.span) {
          parts.splice(i, 1);
          continue;
        }
        const k = p.life / p.span;
        const twinkle = 0.68 + 0.32 * Math.sin(twinkleClock + p.phase);
        p.y += p.vy * dt * speed;
        if (p.y < -4) {
          p.y = h + 3;
          p.x = Math.random() * w;
        }
        const edge = Math.min(1, Math.max(0, p.y / 14), Math.max(0, (h - p.y) / 14));
        ctx.globalAlpha = Math.min(1, Math.sin(k * Math.PI) * (0.9 + energy * 0.25) * twinkle) * edge;
        ctx.beginPath();
        ctx.arc(
          p.x + Math.sin(swayClock + p.phase) * p.sway,
          p.y,
          p.r * twinkle * (1 + energy * 0.35 + pulse * 0.15),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    resize();
    for (let i = 0; i < 26; i += 1) spawn(true);
    const ro = new ResizeObserver(() => {
      resizePending = true;
    });
    ro.observe(canvas);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      ctx.clearRect(0, 0, w, h);
    };
  }, [maxed, reduce, sparkColor]);

  const setEffort = (i: number) => {
    const next = Math.max(0, Math.min(efforts.length - 1, i));
    if (next === effortIndex) return;
    setEffortIndex(next);
    onEffortChange?.(efforts[next]);
  };
  const effortFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k = (e.clientX - rect.left - EDGE) / Math.max(1, rect.width - 2 * EDGE);
    setEffort(Math.round(k * (efforts.length - 1)));
  };
  const onEffortKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (step) {
      e.preventDefault();
      setEffort(effortIndex + step);
    } else if (e.key === "Home") {
      e.preventDefault();
      setEffort(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setEffort(efforts.length - 1);
    } else if (e.key === "Escape") {
      setEffortOpen(false);
      focusInput();
    }
  };
  const stepAt = (i: number) => `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${i / Math.max(1, efforts.length - 1)})`;
  const fillAt = (i: number) => (i === efforts.length - 1 ? "100%" : `calc(${stepAt(i)} + 7px)`);

  const pick = (row: Fila) => {
    if (open === "model") {
      setModelKey(row.key);
      onModelChange?.(row as PromptBarModelo);
      setModelOpen(false);
      focusInput();
      return;
    }
    const head = token ? draft.slice(0, token.start) : draft;
    if ("attach" in row && row.attach) {
      setDraft(head);
      onAttach?.(row.key);
    } else if (("mention" in row && row.mention) || ("command" in row && row.command)) {
      setDraft(`${head}${head && !/\s$/.test(head) ? " " : ""}${"command" in row && row.command ? "/" : "@"}`);
      setActive(0);
    } else if (open === "at") {
      setDraft(`${head}@${row.name} `);
    } else if ("text" in row && row.text) {
      setDraft(`${head}${row.text}`);
    } else {
      setDraft(`${head}${row.name} `);
    }
    setPlusOpen(false);
    setDismissed(false);
    focusInput();
  };

  /** Detiene el dictado y deja en el campo lo transcrito hasta ahora. */
  const stopListen = () => dictado.current.detener?.abort();
  /** Corta el dictado sin tocar el campo, cuando otro lo cambia (teclear, enviar). */
  const cancelListen = () => {
    const d = dictado.current;
    if (!d.detener) return;
    d.seq += 1;
    d.detener.abort();
    d.detener = null;
    setListening(false);
  };

  const send = () => {
    if (!canSend || busy) return;
    cancelListen();
    onSend?.(draft.trim(), { model, effort: level });
    if (!controlado) setDraft("");
    setDismissed(false);
    closeMenus();
    focusInput();
  };

  const toggleListen = () => {
    if (listening) {
      stopListen();
      return;
    }
    const d = dictado.current;
    const seq = ++d.seq;
    const detener = new AbortController();
    d.detener = detener;
    // Lo dictado se suma a lo que ya estaba escrito.
    const base = draftRef.current.trimEnd();
    const unir = (texto: string) => {
      const junto = base && texto ? `${base} ${texto}` : base || texto;
      return maxLength ? junto.slice(0, maxLength) : junto;
    };
    setAvisoVoz(null);
    setListening(true);
    dictar({
      idioma: dictationLang,
      signal: detener.signal,
      onParcial: (texto) => {
        if (seq === d.seq) setDraft(unir(texto));
      },
    }).then(
      (texto) => {
        if (seq !== d.seq) return;
        d.detener = null;
        setListening(false);
        setDraft(unir(texto));
        focusInput();
      },
      (error: unknown) => {
        if (seq !== d.seq) return;
        d.detener = null;
        setListening(false);
        setDraft(base);
        setAvisoVoz(error instanceof ErrorDictado ? error.message : "No se pudo dictar");
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && list.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const siguiente = (cursor + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length;
        setActive(siguiente);
        rowRefs.current[siguiente]?.scrollIntoView({ block: "nearest" });
        return;
      }
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        pick(list[cursor]);
        return;
      }
    }
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setDismissed(true);
        closeMenus();
      }
      return;
    }
    if (enterSends && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !armed) return;
    setPressed(true);
  };
  const up = () => setPressed(false);

  const etiquetaMenu =
    open === "at" ? "Fuentes" : open === "slash" ? "Comandos" : open === "model" ? "Modelos" : "Esfuerzo";

  return (
    <div
      ref={rootRef}
      className={`prompt-bar${className ? ` ${className}` : ""}`}
      data-busy={busy ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      data-max={maxed ? "" : undefined}
      style={
        {
          "--pb-bg": background,
          "--pb-ink": color,
          "--pb-menu": menuBackground,
          "--pb-w": typeof width === "number" ? `${width}px` : width,
          "--pb-radius": `${radius}px`,
          "--pb-spark": sparkColor,
          "--pb-press": pressScale,
        } as CSSProperties
      }
    >
      {open ? (
        <div
          className="prompt-bar__menu"
          role={open === "effort" ? "dialog" : "listbox"}
          aria-label={etiquetaMenu}
          data-kind={open}
          data-list={open === "at" && !plusOpen && mentions ? "mentions" : open === "slash" ? "commands" : undefined}
        >
          {open === "effort" ? (
            <>
              <div className="prompt-bar__effort-head">
                <span className="prompt-bar__effort-title">Esfuerzo</span>
                <span className="prompt-bar__effort-level">{level}</span>
                <span className="prompt-bar__effort-help" title="Con más esfuerzo piensa más antes de responder">
                  <CircleHelp size={14} strokeWidth={1.8} />
                </span>
              </div>
              <div className="prompt-bar__effort-ends">
                <span>Más rápido</span>
                <span>Más preciso</span>
              </div>
              <div
                className="prompt-bar__effort-track"
                role="slider"
                tabIndex={0}
                aria-label="Esfuerzo"
                aria-valuemin={0}
                aria-valuemax={efforts.length - 1}
                aria-valuenow={effortIndex}
                aria-valuetext={level}
                style={
                  { "--pb-effort-x": stepAt(effortIndex), "--pb-effort-fill": fillAt(effortIndex) } as CSSProperties
                }
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {}
                  e.currentTarget.focus({ preventScroll: true });
                  effortFromPointer(e);
                }}
                onPointerMove={(e) => {
                  if (e.buttons & 1) effortFromPointer(e);
                }}
                onKeyDown={onEffortKey}
              >
                <span className="prompt-bar__effort-fill" />
                {efforts.map((label, i) => (
                  <i key={label} className="prompt-bar__effort-dot" style={{ left: stepAt(i) }} />
                ))}
                <span className="prompt-bar__effort-thumb" />
              </div>
            </>
          ) : (
            <>
              <span ref={glowRef} className="prompt-bar__glow" aria-hidden="true" />
              {list.map((row, i) => (
                <button
                  key={row.key}
                  ref={(el) => {
                    rowRefs.current[i] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={i === cursor}
                  title={open === "model" ? row.name : undefined}
                  className="prompt-bar__row"
                  onMouseDown={(e) => e.preventDefault()}
                  // Solo si el ratón se mueve: una lista que se abre o se filtra debajo de él no debe cambiar lo que elige Enter.
                  onPointerMove={(e) => {
                    if (i !== cursor && (e.movementX !== 0 || e.movementY !== 0)) setActive(i);
                  }}
                  onClick={() => pick(row)}
                >
                  {open === "at" && "icon" in row ? (
                    <span className="prompt-bar__row-icon">{renderIcon(row.icon, 15)}</span>
                  ) : null}
                  {open === "model" && "logo" in row && row.logo ? (
                    <span className="prompt-bar__row-icon">
                      <LogoModelo src={row.logo} />
                    </span>
                  ) : null}
                  <span className="prompt-bar__row-name">{row.name}</span>
                  {"description" in row && row.description ? (
                    <span className="prompt-bar__row-desc">{row.description}</span>
                  ) : null}
                  {open === "model" ? (
                    <>
                      {"tag" in row && row.tag ? <span className="prompt-bar__row-tag">{row.tag}</span> : null}
                      <span className="prompt-bar__row-check" data-on={row.key === model?.key ? "" : undefined}>
                        <Check size={13} strokeWidth={2.5} />
                      </span>
                    </>
                  ) : null}
                </button>
              ))}
              {list.length === 0 ? <div className="prompt-bar__empty">Sin resultados para “{query}”</div> : null}
            </>
          )}
        </div>
      ) : null}

      <div
        className="prompt-bar__field"
        role="presentation"
        data-max={maxed ? "" : undefined}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || e.target === inputRef.current) closeMenus();
        }}
        onClick={focusInput}
      >
        <canvas ref={sparkRef} className="prompt-bar__sparks" aria-hidden="true" />
        {attachments.length > 0 ? (
          <div className="prompt-bar__chips">
            {attachments.map((file) => (
              <span key={file.key} className="prompt-bar__chip" title={file.title ?? file.name}>
                {renderIcon(file.icon ?? File, 12)}
                <span className="prompt-bar__chip-name">{file.name}</span>
                <button
                  type="button"
                  className="prompt-bar__chip-x"
                  aria-label={`Quitar ${file.name}`}
                  onClick={() => onRemoveAttachment?.(file.key)}
                >
                  <X size={10} strokeWidth={2.5} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="prompt-bar__input"
          rows={1}
          value={draft}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={listening ? "Escuchando…" : (avisoVoz ?? placeholder)}
          aria-label={ariaLabel}
          onChange={(e) => {
            // Escribir a mano cierra el dictado para no pisar lo tecleado.
            cancelListen();
            setAvisoVoz(null);
            setDraft(e.target.value);
            typing.current.energy = Math.min(1.5, typing.current.energy + 0.24);
            typing.current.strokes = Math.min(4, typing.current.strokes + 1);
            setDismissed(false);
            closeMenus();
            setActive(0);
          }}
          onPaste={(e) => {
            // Unas celdas de Excel también traen una imagen: con texto, se pega el texto.
            const files = Array.from(e.clipboardData.files);
            if (!onPasteFiles || files.length === 0 || e.clipboardData.getData("text/plain")) return;
            e.preventDefault();
            onPasteFiles(files);
          }}
          onFocus={closeMenus}
          onKeyDown={onKeyDown}
        />

        <div className="prompt-bar__bar">
          {sources.length > 0 ? (
            <button
              type="button"
              className="prompt-bar__tool"
              aria-label="Agregar archivos y fuentes"
              aria-expanded={plusOpen}
              data-on={plusOpen ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setActive(0);
                alternarMenu("at");
              }}
            >
              <Plus size={16} strokeWidth={2} />
            </button>
          ) : null}
          {model ? (
            <button
              type="button"
              className="prompt-bar__pick"
              data-kind="model"
              title={model.name}
              aria-label="Elegir modelo"
              aria-expanded={modelOpen}
              data-on={modelOpen ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setActive(Math.max(0, models.indexOf(model)));
                alternarMenu("model");
              }}
            >
              {model.logo ? <LogoModelo src={model.logo} /> : null}
              <span className="prompt-bar__pick-label">{model.name}</span>
              <ChevronDown className="prompt-bar__pick-chevron" size={12} strokeWidth={2.4} />
            </button>
          ) : null}
          {efforts.length > 0 ? (
            <button
              type="button"
              className="prompt-bar__pick"
              aria-label="Elegir esfuerzo"
              aria-expanded={effortOpen}
              data-on={effortOpen ? "" : undefined}
              data-max={maxed ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => alternarMenu("effort")}
            >
              <Sparkles size={13} strokeWidth={2} />
              <span>{level}</span>
            </button>
          ) : null}
          <span className="prompt-bar__spacer" />
          {puedeDictar ? (
            <button
              type="button"
              className="prompt-bar__tool"
              aria-label={listening ? "Detener dictado" : "Dictar"}
              aria-pressed={listening}
              data-on={listening ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleListen}
            >
              {listening ? (
                <span className="prompt-bar__eq" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <Mic size={15} strokeWidth={2} />
              )}
            </button>
          ) : null}
          <button
            type="button"
            className="prompt-bar__send"
            disabled={!armed}
            aria-label={busy ? "Detener" : (sendLabel ?? "Enviar")}
            data-armed={armed ? "" : undefined}
            data-label={sendLabel && !busy ? "" : undefined}
            data-pressed={pressed ? "" : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={down}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={up}
            onClick={() => {
              if (busy) onStop?.();
              else send();
            }}
          >
            {sendLabel && !busy ? (
              sendLabel
            ) : (
              <SendGlyph busy={busy} morphDuration={morphDuration} squash={squash} tilt={tilt} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
