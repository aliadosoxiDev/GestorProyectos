"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";

import "./glide-select.css";

/**
 * Selector con menú animado y una píldora que se desliza sobre la opción
 * activa. Los colores salen de los tokens de shadcn (ver `glide-select.css`).
 *
 * El menú se monta en un portal con posición fija para que no lo recorten
 * contenedores con `overflow: hidden`, como el Stepper. Con listas largas el
 * menú hace scroll y el teclado admite búsqueda por tecleo (sin tildes).
 * Con `searchable` en selección única el disparador es un campo de texto;
 * con `multiple` muestra checkboxes, buscador interno y botones Todos/Ninguno.
 */

const SIZES = {
  sm: { chip: 28, row: 26, font: 12 },
  md: { chip: 32, row: 30, font: 13 },
  lg: { chip: 44, row: 40, font: 14 },
} as const;
const GAP = 1;
const MENU_GAP = 6;
const MENU_MAX = 288;
const MENU_MAX_CABECERA = 340;
const MARGEN = 8;
const TECLEO_MS = 600;
/** Reloj del tecleo, fuera del componente: solo se lee en manejadores de eventos. */
const ahora = () => Date.now();

export type GlideSelectOption = string | { value: string; label: ReactNode; tag?: ReactNode };
type Item = { value: string; label: ReactNode; tag?: ReactNode };
type Fase = "closed" | "open" | "closing";

const norm = (o: GlideSelectOption): Item => (typeof o === "string" ? { value: o, label: o } : o);
const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const textoPlano = (it: Item) => (typeof it.label === "string" ? it.label : it.value);
const textOf = (it: Item) => sinTildes(textoPlano(it));

/** Opciones que contienen `consulta` (sin tildes): primero las que empiezan por ella. */
const filtrar = (items: Item[], consulta: string) => {
  const q = sinTildes(consulta.trim());
  if (!q) return items;
  const inicio: Item[] = [];
  const resto: Item[] = [];
  for (const it of items) {
    const t = textOf(it);
    if (t.startsWith(q)) inicio.push(it);
    else if (t.includes(q)) resto.push(it);
  }
  return [...inicio, ...resto];
};

/** Primera opción que empieza por `texto`, desde `from` (incluida si se sigue tecleando). */
const typeaheadIndex = (items: Item[], from: number, texto: string, incluir: boolean) => {
  const n = items.length;
  for (let k = incluir ? 0 : 1; k <= n; k++) {
    const i = (from + k) % n;
    if (textOf(items[i]).startsWith(texto)) return i;
  }
  return from;
};

type GlideSelectBaseProps = {
  options: readonly GlideSelectOption[];
  placeholder?: string;
  showTags?: boolean;
  size?: keyof typeof SIZES;
  radius?: number;
  /** Ancho del menú. Nunca es menor que el disparador. */
  menuWidth?: number;
  placement?: "bottom" | "top";
  align?: "left" | "right";
  popDuration?: number;
  glideDuration?: number;
  rememberPosition?: boolean;
  disabled?: boolean;
  /** Ocupa todo el ancho disponible, como un campo de formulario. */
  fullWidth?: boolean;
  /** En selección única el disparador filtra al escribir; en múltiple abre un buscador dentro del menú. */
  searchable?: boolean;
  /** Placeholder del buscador dentro del menú en modo múltiple. */
  searchPlaceholder?: string;
  /** Texto cuando el filtro no deja opciones. */
  emptyText?: string;
  /** Id del disparador, para enlazarlo con un `<label htmlFor>`. */
  id?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  className?: string;
};

export type GlideSelectProps =
  | (GlideSelectBaseProps & {
      multiple?: false;
      value?: string;
      defaultValue?: string;
      onChange?: (value: string, item: Item) => void;
    })
  | (GlideSelectBaseProps & {
      multiple: true;
      value?: readonly string[];
      defaultValue?: readonly string[];
      onChange?: (values: string[], items: Item[]) => void;
      /** Texto del disparador cuando hay opciones marcadas. */
      formatSummary?: (selected: readonly Item[], total: number) => ReactNode;
      /** Muestra el contador y los botones Todos y Ninguno en el menú. */
      showBulkActions?: boolean;
      allLabel?: string;
      clearLabel?: string;
    });

export function GlideSelect(props: GlideSelectProps) {
  const {
    options,
    placeholder = "Elige una opción",
    showTags = true,
    size = "md",
    radius = 10,
    menuWidth = 176,
    placement = "bottom",
    align = "left",
    popDuration = 180,
    glideDuration = 220,
    rememberPosition = true,
    disabled = false,
    fullWidth = false,
    searchable = false,
    searchPlaceholder = "Buscar",
    emptyText = "Sin resultados",
    id: idProp,
    ariaLabel,
    ariaInvalid,
    className = "",
  } = props;

  const multiple = props.multiple === true;
  const showBulkActions = props.multiple === true ? (props.showBulkActions ?? true) : false;
  const allLabel = props.multiple === true ? (props.allLabel ?? "Todos") : "Todos";
  const clearLabel = props.multiple === true ? (props.clearLabel ?? "Ninguno") : "Ninguno";
  const formatSummary = props.multiple === true ? props.formatSummary : undefined;

  const todas = options.map(norm);
  const [innerSingle, setInnerSingle] = useState(!props.multiple ? (props.defaultValue ?? "") : "");
  const [innerMany, setInnerMany] = useState<string[]>(() =>
    props.multiple && props.defaultValue ? [...props.defaultValue] : [],
  );

  const currentSingle = !props.multiple ? (props.value ?? innerSingle) : "";
  const currentMany = props.multiple ? (props.value ?? innerMany) : [];
  const selectedSet = new Set(currentMany);
  const elegida = !multiple ? todas.find((it) => it.value === currentSingle) : undefined;
  const elegidas = multiple ? todas.filter((it) => selectedSet.has(it.value)) : [];

  const [phase, setPhase] = useState<Fase>("closed");
  const [consulta, setConsulta] = useState("");
  // Con búsqueda, el menú y los índices se refieren a la lista filtrada.
  const items = searchable && phase !== "closed" ? filtrar(todas, consulta) : todas;
  const selected = !multiple ? items.findIndex((it) => it.value === currentSingle) : -1;
  const [active, setActive] = useState<number | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement & HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const instant = useRef(false);
  const porTeclado = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scrub = useRef<{ id: number } | null>(null);
  const ultimoPuntero = useRef("mouse");
  const tecleo = useRef({ texto: "", hasta: 0 });
  const autoId = useId();
  const id = idProp ?? autoId;
  const S = SIZES[size] ?? SIZES.md;
  const step = S.row + GAP;
  const hasHeader = multiple && (searchable || showBulkActions);
  const singleSearch = searchable && !multiple;

  // Si se deshabilita con el menú abierto, se cierra en el mismo render.
  if (disabled && phase !== "closed") {
    setPhase("closed");
    setActive(null);
    setConsulta("");
  }
  const popOut = Math.round((popDuration * 2) / 3);

  const vars = {
    "--gs-radius": `${radius}px`,
    "--gs-inner-radius": `${Math.max(3, radius - 4)}px`,
    "--gs-chip": `${S.chip}px`,
    "--gs-row": `${S.row}px`,
    "--gs-font": `${S.font}px`,
    "--gs-pop": `${popDuration}ms`,
    "--gs-pop-out": `${popOut}ms`,
    "--gs-glide": `${glideDuration}ms`,
  } as CSSProperties;

  /** Coloca el menú junto al disparador y elige el lado con espacio. */
  const posicionar = () => {
    const el = menuRef.current;
    const trigger = triggerRef.current;
    if (!el || !trigger) return;
    const r = trigger.getBoundingClientRect();
    el.style.maxHeight = "";
    const limite = hasHeader ? MENU_MAX_CABECERA : MENU_MAX;
    const alto = Math.min(el.scrollHeight, limite);
    const abajo = window.innerHeight - r.bottom - MENU_GAP - MARGEN;
    const arriba = r.top - MENU_GAP - MARGEN;
    const lado =
      placement === "bottom" ? (alto > abajo && arriba > abajo ? "top" : "bottom") : alto > arriba && abajo > arriba ? "bottom" : "top";
    const ancho = Math.max(menuWidth, r.width);
    el.style.width = `${ancho}px`;
    el.style.maxHeight = `${Math.max(S.row * 3, Math.min(limite, lado === "bottom" ? abajo : arriba))}px`;
    el.style.left = `${align === "left" ? r.left : r.right - ancho}px`;
    el.style.top = lado === "bottom" ? `${r.bottom + MENU_GAP}px` : "";
    el.style.bottom = lado === "top" ? `${window.innerHeight - r.top + MENU_GAP}px` : "";
    el.style.transformOrigin = `${lado === "bottom" ? "top" : "bottom"} ${align}`;
    el.dataset.side = lado;
  };

  const verActiva = (i: number) => {
    listRef.current?.querySelector(`[data-index="${i}"]`)?.scrollIntoView({ block: "nearest" });
  };

  useLayoutEffect(() => {
    if (phase !== "open") return;
    const el = menuRef.current;
    if (!el) return;
    posicionar();
    if (!multiple && selected >= 0) verActiva(selected);
    el.style.transitionDuration = instant.current ? "0ms" : "";
    el.dataset.state = "closed";
    void el.offsetHeight;
    el.dataset.state = "open";
    const p = pillRef.current;
    if (p) {
      p.style.transition = "none";
      p.style.transform = `translateY(${Math.max(0, !multiple ? selected : 0) * step}px)`;
      p.style.opacity = "0";
      void p.offsetHeight;
      p.style.transition = "";
    }
    if (multiple && searchable) {
      searchRef.current?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // El filtro cambia el alto del menú: se recoloca y vuelve arriba.
  useLayoutEffect(() => {
    if (phase !== "open" || !searchable) return;
    posicionar();
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consulta]);

  useLayoutEffect(() => {
    const p = pillRef.current;
    if (!p || phase !== "open") return;
    if (active === null) {
      p.style.opacity = "0";
      return;
    }
    const jump = instant.current || p.style.opacity !== "1";
    p.style.transitionDuration = jump ? "0ms, 150ms" : "";
    p.style.transform = `translateY(${active * step}px)`;
    p.style.opacity = "1";
    instant.current = false;
    if (porTeclado.current) verActiva(active);
    porTeclado.current = false;
  }, [active, phase, step]);

  const open = (viaKey: boolean) => {
    if (disabled || todas.length === 0) return;
    clearTimeout(closeTimer.current);
    instant.current = true;
    porTeclado.current = viaKey;
    setActive(!multiple && selected >= 0 ? selected : viaKey ? 0 : null);
    setPhase("open");
  };

  const close = (mode: "instant" | "pop") => {
    setActive(null);
    scrub.current = null;
    clearTimeout(closeTimer.current);
    const el = menuRef.current;
    if (mode === "instant" || !el) {
      setConsulta("");
      setPhase("closed");
      return;
    }
    el.style.transitionDuration = "";
    el.dataset.state = "closed";
    setPhase("closing");
    closeTimer.current = setTimeout(() => {
      setConsulta("");
      setPhase("closed");
    }, popOut + 20);
  };

  const pick = (i: number, viaKey: boolean) => {
    const it = items[i];
    if (!it) {
      if (!multiple) close("instant");
      return;
    }
    if (props.multiple) {
      const siguiente = new Set(currentMany);
      if (siguiente.has(it.value)) siguiente.delete(it.value);
      else siguiente.add(it.value);
      // Conserva el orden original de `options` aunque se marquen en otro orden.
      const nextItems = todas.filter((op) => siguiente.has(op.value));
      const nextValues = nextItems.map((op) => op.value);
      if (props.value === undefined) setInnerMany(nextValues);
      props.onChange?.(nextValues, nextItems);
      return;
    }
    if (it.value !== currentSingle) {
      if (props.value === undefined) setInnerSingle(it.value);
      props.onChange?.(it.value, it);
      if (!viaKey && rootRef.current) rootRef.current.dataset.swap = "";
    }
    close("instant");
    triggerRef.current?.focus({ preventScroll: true });
  };

  const selectAll = () => {
    if (!props.multiple || elegidas.length === todas.length) return;
    const nextValues = todas.map((op) => op.value);
    if (props.value === undefined) setInnerMany(nextValues);
    props.onChange?.(nextValues, todas);
  };

  const clearAll = () => {
    if (!props.multiple || elegidas.length === 0) return;
    if (props.value === undefined) setInnerMany([]);
    props.onChange?.([], []);
  };

  const buscar = (texto: string) => {
    setConsulta(texto);
    instant.current = true;
    setActive(filtrar(todas, texto).length > 0 ? 0 : null);
    if (phase !== "open") {
      clearTimeout(closeTimer.current);
      setPhase("open");
    }
  };

  const moverActiva = (destino: number) => {
    const n = items.length;
    if (n === 0) return;
    instant.current = true;
    porTeclado.current = true;
    setActive(Math.min(n - 1, Math.max(0, destino)));
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) => {
    const k = e.key;
    const n = items.length;
    const cur = active ?? Math.max(0, selected);
    if (phase !== "open") {
      if (k === "Enter" || (k === " " && !singleSearch) || k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        open(true);
      }
      return;
    }
    const go = (i: number) => {
      e.preventDefault();
      moverActiva(i);
    };
    const tecleando = ahora() < tecleo.current.hasta;
    if (k === "ArrowDown" || k === "ArrowUp") {
      if (n > 0) go(active === null ? cur : cur + (k === "ArrowDown" ? 1 : -1));
      else e.preventDefault();
    } else if (!singleSearch && (k === "Home" || k === "End")) go(k === "Home" ? 0 : n - 1);
    else if (k === "Enter" || (k === " " && !tecleando && !singleSearch)) {
      e.preventDefault();
      if (n > 0) pick(cur, true);
    } else if (k === "Escape" || k === "Tab") {
      if (k === "Escape") e.preventDefault();
      close("instant");
    } else if (!singleSearch && k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const texto = (tecleando ? tecleo.current.texto : "") + sinTildes(k);
      tecleo.current = { texto, hasta: ahora() + TECLEO_MS };
      go(typeaheadIndex(items, cur, texto, texto.length > 1));
    }
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const k = e.key;
    const n = items.length;
    const cur = active ?? 0;
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (n > 0) moverActiva(active === null ? 0 : cur + (k === "ArrowDown" ? 1 : -1));
    } else if (k === "Enter") {
      e.preventDefault();
      if (n > 0 && active !== null) pick(active, true);
    } else if (k === "Escape") {
      e.preventDefault();
      close("pop");
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (phase === "closed") return undefined;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !menuRef.current?.contains(t)) close("pop");
    };
    // El menú es fijo: se recoloca si la página hace scroll o cambia de tamaño.
    const onMove = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      posicionar();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const rowAt = (y: number) => {
    const list = listRef.current;
    if (!list) return null;
    const i = Math.floor((y - list.getBoundingClientRect().top) / step);
    return i >= 0 && i < items.length ? i : null;
  };
  const onListDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    ultimoPuntero.current = e.pointerType;
    // En pantallas táctiles el dedo hace scroll: se elige con un toque (onClick).
    if (scrub.current || e.pointerType === "touch") return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    scrub.current = { id: e.pointerId };
    instant.current = true;
    setActive(rowAt(e.clientY));
  };
  const onListMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrub.current || scrub.current.id !== e.pointerId) return;
    const i = rowAt(e.clientY);
    if (i !== active) setActive(i);
  };
  const onListUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrub.current || scrub.current.id !== e.pointerId) return;
    const i = e.type === "pointerup" ? rowAt(e.clientY) : null;
    scrub.current = null;
    if (i !== null) pick(i, false);
    else if (!rememberPosition) setActive(null);
  };
  const onListOver = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || scrub.current) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
    if (!row) return;
    const i = Number(row.dataset.index);
    if (i !== active) setActive(i);
  };

  const hasSelection = multiple ? elegidas.length > 0 : Boolean(elegida);
  const triggerLabel = multiple
    ? formatSummary
      ? formatSummary(elegidas, todas.length)
      : elegidas.length === 0
        ? placeholder
        : elegidas.length === 1
          ? elegidas[0].label
          : elegidas.length === todas.length
            ? `Todos (${elegidas.length})`
            : `${elegidas.length} seleccionados`
    : elegida
      ? elegida.label
      : placeholder;

  return (
    <div
      ref={rootRef}
      className={`glide-select${className ? ` ${className}` : ""}`}
      data-size={size}
      data-full={fullWidth ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      style={vars}
      onAnimationEnd={(e) => {
        if (e.animationName === "gs-swap" && rootRef.current) delete rootRef.current.dataset.swap;
      }}
    >
      {singleSearch ? (
        <>
          <input
            ref={triggerRef}
            id={id}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            aria-autocomplete="list"
            aria-expanded={phase === "open"}
            aria-controls={`${id}-list`}
            aria-activedescendant={active !== null ? `${id}-${active}` : undefined}
            aria-label={ariaLabel}
            aria-invalid={ariaInvalid || undefined}
            disabled={disabled}
            className="glide-select__trigger"
            data-search=""
            value={phase === "open" ? consulta : elegida ? textoPlano(elegida) : ""}
            placeholder={phase === "open" && elegida ? textoPlano(elegida) : placeholder}
            onClick={() => {
              if (phase !== "open") open(false);
            }}
            onChange={(e) => buscar(e.target.value)}
            onKeyDown={onTriggerKey}
          />
          <span className="glide-select__chevron" data-search="" aria-hidden="true">
            <ChevronDown size={14} strokeWidth={2.5} />
          </span>
        </>
      ) : (
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={phase === "open"}
          aria-controls={`${id}-list`}
          aria-activedescendant={!multiple && active !== null ? `${id}-${active}` : undefined}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid || undefined}
          disabled={disabled}
          className="glide-select__trigger"
          onMouseDown={(e) => {
            // Evita que mousedown robe el foco al buscador recién montado en el portal.
            if (multiple && searchable && e.button === 0) e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || disabled) return;
            if (!(multiple && searchable)) e.currentTarget.focus({ preventScroll: true });
            if (phase === "open") close("pop");
            else open(false);
          }}
          onClick={(e) => {
            // Clic desde el <label> asociado (sin puntero sobre el botón).
            if (e.detail === 0 && phase === "closed") open(true);
          }}
          onKeyDown={onTriggerKey}
        >
          <span className="glide-select__label" key={multiple ? undefined : currentSingle} data-empty={hasSelection ? undefined : ""}>
            {triggerLabel}
          </span>
          <span className="glide-select__chevron" aria-hidden="true">
            <ChevronDown size={14} strokeWidth={2.5} />
          </span>
        </button>
      )}
      {phase !== "closed"
        ? createPortal(
            <div
              ref={menuRef}
              className="glide-select__menu"
              data-state="open"
              style={vars}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  close("pop");
                  triggerRef.current?.focus({ preventScroll: true });
                }
              }}
            >
              {hasHeader ? (
                <div className="glide-select__header">
                  {searchable ? (
                    <div className="glide-select__search">
                      <Search size={14} className="glide-select__search-icon" aria-hidden="true" />
                      <input
                        ref={searchRef}
                        type="text"
                        value={consulta}
                        onChange={(e) => buscar(e.target.value)}
                        onKeyDown={onSearchKey}
                        placeholder={searchPlaceholder}
                        aria-label={searchPlaceholder}
                        aria-controls={`${id}-list`}
                        aria-activedescendant={active !== null ? `${id}-${active}` : undefined}
                        autoComplete="off"
                        spellCheck={false}
                        className="glide-select__search-input"
                      />
                    </div>
                  ) : null}
                  {showBulkActions ? (
                    <div className="glide-select__toolbar">
                      <span className="glide-select__count">
                        {elegidas.length} de {todas.length}
                      </span>
                      <span className="glide-select__bulk">
                        <button type="button" onClick={selectAll} className="glide-select__bulk-btn" data-tone="primary">
                          {allLabel}
                        </button>
                        <button type="button" onClick={clearAll} className="glide-select__bulk-btn" data-tone="muted">
                          {clearLabel}
                        </button>
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div ref={scrollRef} className="glide-select__scroll scroll-sutil">
                <div
                  ref={listRef}
                  id={`${id}-list`}
                  role="listbox"
                  aria-multiselectable={multiple || undefined}
                  aria-label={ariaLabel}
                  className="glide-select__list"
                  data-multiple={multiple ? "" : undefined}
                  data-live={active !== null ? "" : undefined}
                  onPointerOver={onListOver}
                  onPointerLeave={() => {
                    if (!scrub.current && !rememberPosition) setActive(null);
                  }}
                  onPointerDown={onListDown}
                  onPointerMove={onListMove}
                  onPointerUp={onListUp}
                  onPointerCancel={onListUp}
                  onLostPointerCapture={onListUp}
                  onClick={(e) => {
                    if (ultimoPuntero.current !== "touch") return;
                    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
                    if (row) pick(Number(row.dataset.index), false);
                  }}
                >
                  <span ref={pillRef} className="glide-select__pill" aria-hidden="true" />
                  {items.length === 0 ? <div className="glide-select__empty">{emptyText}</div> : null}
                  {items.map((it, i) => {
                    const isSelected = multiple ? selectedSet.has(it.value) : i === selected;
                    return (
                      <div
                        key={it.value}
                        id={`${id}-${i}`}
                        role="option"
                        aria-selected={isSelected}
                        data-index={i}
                        className="glide-select__option"
                      >
                        {multiple ? (
                          <span className="glide-select__checkbox" data-checked={isSelected ? "" : undefined} aria-hidden="true">
                            {isSelected ? <Check size={12} strokeWidth={2.75} /> : null}
                          </span>
                        ) : null}
                        <span className="glide-select__name">{it.label}</span>
                        {showTags && it.tag ? <span className="glide-select__tag">{it.tag}</span> : null}
                        {!multiple ? (
                          <span className="glide-select__check" data-on={isSelected ? "" : undefined} aria-hidden="true">
                            <Check size={13} strokeWidth={2.5} />
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
