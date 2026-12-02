"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import "./magic-bento.css";

/**
 * Grilla tipo bento con foco de luz y brillo de borde que siguen al puntero.
 * Los efectos solo escuchan eventos dentro de la propia grilla y se limitan a
 * variables CSS, así que el contenido de cada tarjeta puede venir del servidor.
 */

export type MagicBentoItem = {
  id: string;
  content: ReactNode;
  colSpan?: number;
  className?: string;
  /** Permite sobrescribir variables como `--mb-surface`, `--mb-edge` o `--mb-glow-rgb`. */
  style?: CSSProperties;
};

export type MagicBentoProps = {
  items: MagicBentoItem[];
  columns?: number;
  /** Ancho mínimo de cada celda antes de pasar a menos columnas. */
  minCellWidth?: number;
  rowHeight?: number;
  gap?: number;
  radius?: number;
  spotlightRadius?: number;
  /** Entrada escalonada al montar. Se omite con `prefers-reduced-motion`. */
  intro?: boolean;
  className?: string;
};

const MIN_PAR = 200;

export function MagicBento({
  items,
  columns = 4,
  minCellWidth = 220,
  rowHeight = 150,
  gap = 12,
  radius = 16,
  spotlightRadius = 300,
  intro = false,
  className = "",
}: MagicBentoProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(columns);

  // Columnas según el ancho real del contenedor.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const actualizar = () => {
      const ancho = root.clientWidth;
      if (!ancho) return;
      const celda = (n: number) => (ancho - gap * (n - 1)) / n;
      const siguiente =
        celda(columns) >= minCellWidth ? columns : columns >= 2 && celda(2) >= Math.min(MIN_PAR, minCellWidth) ? 2 : 1;
      setCols(siguiente);
    };
    actualizar();
    const observador = new ResizeObserver(actualizar);
    observador.observe(root);
    return () => observador.disconnect();
  }, [columns, gap, minCellWidth]);

  // Foco de luz: escribe la posición del puntero en cada tarjeta, a lo sumo una vez por cuadro.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    let x = 0;
    let y = 0;

    const pintar = () => {
      raf = 0;
      for (const card of root.querySelectorAll<HTMLElement>(".magic-bento__card")) {
        const rect = card.getBoundingClientRect();
        const lx = x - rect.left;
        const ly = y - rect.top;
        card.style.setProperty("--mb-x", `${lx.toFixed(1)}px`);
        card.style.setProperty("--mb-y", `${ly.toFixed(1)}px`);
        const dentro = lx >= 0 && ly >= 0 && lx <= rect.width && ly <= rect.height;
        if (dentro) card.dataset.activo = "";
        else delete card.dataset.activo;
      }
    };

    const mover = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      x = event.clientX;
      y = event.clientY;
      root.dataset.cerca = "";
      if (!raf) raf = requestAnimationFrame(pintar);
    };

    const salir = () => {
      delete root.dataset.cerca;
      for (const card of root.querySelectorAll<HTMLElement>(".magic-bento__card[data-activo]")) {
        delete card.dataset.activo;
      }
    };

    root.addEventListener("pointermove", mover, { passive: true });
    root.addEventListener("pointerleave", salir);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener("pointermove", mover);
      root.removeEventListener("pointerleave", salir);
    };
  }, []);

  const columnas = Math.max(1, cols);

  return (
    <div
      ref={rootRef}
      className={`magic-bento ${className}`.trim()}
      data-intro={intro ? "" : undefined}
      style={
        {
          "--mb-radius": `${radius}px`,
          "--mb-spot-size": `${spotlightRadius}px`,
          "--mb-border-size": `${Math.round(spotlightRadius * 0.75)}px`,
          gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))`,
          gridAutoRows: `minmax(${rowHeight}px, auto)`,
          gap: `${gap}px`,
        } as CSSProperties
      }
    >
      {items.map((item, indice) => (
        <div
          key={item.id}
          className="magic-bento__cell"
          style={
            {
              "--mb-i": indice,
              gridColumn: `span ${Math.min(columnas, Math.max(1, item.colSpan ?? 1))}`,
            } as CSSProperties
          }
        >
          <div
            className={item.className ? `magic-bento__card ${item.className}` : "magic-bento__card"}
            style={item.style}
          >
            <span className="magic-bento__light" aria-hidden="true" />
            <div className="magic-bento__content">{item.content}</div>
            <span className="magic-bento__rim" aria-hidden="true" />
            <span className="magic-bento__border" aria-hidden="true" />
          </div>
        </div>
      ))}
    </div>
  );
}
