"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";

import "./carpeta-flotante.css";

/**
 * Carpeta que al pasar el puntero (o al recibir el foco) abre la tapa y deja
 * flotar sus elementos como pastillas. La carpeta y cada pastilla son enlaces.
 * Todo el movimiento es CSS: el componente solo calcula dónde cae cada pastilla.
 */

export type ItemCarpeta = { id: string; etiqueta: string; href: string };

export type ColoresCarpeta = {
  /** Tapa trasera y pestaña. */
  fondo: string;
  /** Tapa delantera. */
  frente: string;
  /** Texto sobre la tapa delantera. */
  tinta: string;
};

type Props = {
  etiqueta: string;
  subetiqueta?: ReactNode;
  /** Elemento opcional sobre la esquina superior derecha de la carpeta (p. ej. estado activo). */
  insignia?: ReactNode;
  /** A dónde lleva la carpeta al hacer clic. */
  href: string;
  items: ItemCarpeta[];
  colores: ColoresCarpeta;
  alto?: number;
  className?: string;
};

const INCLINACION = 4;
/** Lo que se deja libre hasta el borde de la página. */
const MARGEN = 8;
/** Igual al `gap` de las pastillas en el CSS. */
const SEPARACION = 6;

/** Pseudoaleatorio fijo por índice: la misma carpeta se abre siempre igual. */
const azar = (i: number) => {
  const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
};

/** Centra las pastillas sobre la carpeta sin que se salgan del área que las recorta. */
function acomodar(raiz: HTMLElement, panel: HTMLElement) {
  let marco = raiz.parentElement;
  while (marco?.parentElement && getComputedStyle(marco).overflowX === "visible") marco = marco.parentElement;
  if (!marco) return;
  const limite = marco.getBoundingClientRect();
  const carpeta = raiz.getBoundingClientRect();
  // offsetWidth redondea: el píxel de más evita que la última pastilla baje de fila.
  const enFila = [...panel.children].reduce((ancho, pastilla) => ancho + (pastilla as HTMLElement).offsetWidth + 1 + SEPARACION, -SEPARACION);
  const ancho = Math.min(enFila, marco.clientWidth - 2 * MARGEN);
  const maximo = limite.left + marco.clientWidth - MARGEN - ancho;
  const izquierda = Math.max(limite.left + MARGEN, Math.min(maximo, carpeta.left + (carpeta.width - ancho) / 2));
  panel.style.setProperty("--cf-ancho", `${ancho}px`);
  panel.style.setProperty("--cf-izquierda", `${izquierda - carpeta.left}px`);
}

export function CarpetaFlotante({ etiqueta, subetiqueta, insignia, href, items, colores, alto = 140, className = "" }: Props) {
  const [abierta, setAbierta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const enlace = useRef<HTMLAnchorElement>(null);

  const abrir = () => {
    if (raiz.current && panel.current) acomodar(raiz.current, panel.current);
    setAbierta(true);
  };

  return (
    <div
      ref={raiz}
      className={`carpeta-flotante ${className}`}
      data-abierta={abierta ? "" : undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && abrir()}
      onPointerLeave={(e) => e.pointerType === "mouse" && setAbierta(false)}
      onFocus={abrir}
      onBlur={(e) => {
        if (!raiz.current?.contains(e.relatedTarget)) setAbierta(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && abierta) {
          e.stopPropagation();
          // Primero el foco y después cerrar: recibirlo vuelve a abrir la carpeta.
          if (panel.current?.contains(document.activeElement)) enlace.current?.focus();
          setAbierta(false);
        }
      }}
      style={
        {
          "--cf-alto": `${alto}px`,
          "--cf-fondo": colores.fondo,
          "--cf-frente": colores.frente,
          "--cf-tinta": colores.tinta,
          "--cf-n": items.length,
        } as CSSProperties
      }
    >
      <div className="carpeta-flotante__carpeta">
        <span className="carpeta-flotante__fondo" aria-hidden />
        <span className="carpeta-flotante__papel" aria-hidden />
        <span className="carpeta-flotante__frente" aria-hidden>
          <span className="carpeta-flotante__etiqueta">{etiqueta}</span>
          {subetiqueta && <span className="carpeta-flotante__sub">{subetiqueta}</span>}
        </span>
        <Link ref={enlace} href={href} className="carpeta-flotante__enlace">
          <span className="sr-only">
            {etiqueta}
            {subetiqueta && <>, {subetiqueta}</>}
          </span>
        </Link>
        {insignia && <span className="carpeta-flotante__insignia">{insignia}</span>}
      </div>
      {/* Después del enlace: con Tab se llega a la carpeta y luego a lo que asoma. */}
      <div ref={panel} className="carpeta-flotante__items">
        {items.map((item, i) => (
          <Link
            key={item.id}
            href={item.href}
            className="carpeta-flotante__item"
            tabIndex={abierta ? 0 : -1}
            aria-hidden={!abierta}
            title={item.etiqueta}
            style={{ "--i": i, "--r": `${(INCLINACION * (azar(i) * 2 - 1)).toFixed(2)}deg` } as CSSProperties}
          >
            <span className="carpeta-flotante__deriva">{item.etiqueta}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
