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
  ancho?: number;
  alto?: number;
  /** Mitad del ancho que pueden ocupar las pastillas al abrirse. */
  dispersion?: number;
  className?: string;
};

const RELLENO = 28;
const CARACTER = 6.6;
const ANCHO_MAX_PASTILLA = 180;
const SEPARACION = 10;
const FILA = 42;
const ELEVACION = 22;
const INCLINACION = 6;
/** Más filas taparían lo que haya encima de la carpeta. Lo que no cabe no se muestra. */
const MAX_FILAS = 2;

/** Pseudoaleatorio fijo por índice: la misma carpeta se abre siempre igual. */
const azar = (i: number) => {
  const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
};

/** Reparte las pastillas en filas que crecen hacia arriba desde la boca de la carpeta. */
function acomodar(items: ItemCarpeta[], dispersion: number) {
  const filas: { indices: { i: number; ancho: number }[]; ancho: number }[] = [];
  let fila: { i: number; ancho: number }[] = [];
  let ancho = 0;
  items.forEach((item, i) => {
    const a = Math.min(ANCHO_MAX_PASTILLA, RELLENO + item.etiqueta.length * CARACTER);
    if (fila.length && ancho + SEPARACION + a > dispersion * 2) {
      filas.push({ indices: fila, ancho });
      fila = [];
      ancho = 0;
    }
    fila.push({ i, ancho: a });
    ancho += (fila.length > 1 ? SEPARACION : 0) + a;
  });
  if (fila.length) filas.push({ indices: fila, ancho });

  const posiciones: { x: number; y: number; r: number }[] = [];
  filas.slice(0, MAX_FILAS).forEach((f, nf) => {
    let x = -f.ancho / 2;
    const corrimiento = (nf % 2 ? 1 : -1) * Math.min(12, dispersion * 0.08);
    f.indices.forEach(({ i, ancho: a }) => {
      const j = azar(i);
      posiciones[i] = {
        x: x + a / 2 + corrimiento + (j - 0.5) * 6,
        y: -ELEVACION - nf * FILA - j * 5,
        r: INCLINACION * (j * 2 - 1),
      };
      x += a + SEPARACION;
    });
  });
  return { posiciones, filas: Math.min(filas.length, MAX_FILAS) };
}

export function CarpetaFlotante({
  etiqueta,
  subetiqueta,
  insignia,
  href,
  items,
  colores,
  ancho = 200,
  alto = 140,
  dispersion = 130,
  className = "",
}: Props) {
  const [abierta, setAbierta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const { posiciones, filas } = acomodar(items, dispersion);
  // Las posiciones van en orden, así que lo que no cupo es siempre lo último.
  const visibles = items.slice(0, posiciones.length);

  return (
    <div
      ref={raiz}
      className={`carpeta-flotante ${className}`}
      data-abierta={abierta ? "" : undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && setAbierta(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setAbierta(false)}
      onFocus={() => setAbierta(true)}
      onBlur={(e) => {
        if (!raiz.current?.contains(e.relatedTarget)) setAbierta(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && abierta) {
          e.stopPropagation();
          setAbierta(false);
        }
      }}
      style={
        {
          "--cf-ancho": `${ancho}px`,
          "--cf-alto": `${alto}px`,
          "--cf-fondo": colores.fondo,
          "--cf-frente": colores.frente,
          "--cf-tinta": colores.tinta,
          "--cf-dispersion": `${dispersion}px`,
          // Hasta el borde de la última fila y no más: la zona captura el puntero aunque no se vea.
          "--cf-zona": `${ELEVACION + Math.max(0, filas - 1) * FILA + 12}px`,
          "--cf-n": visibles.length,
        } as CSSProperties
      }
    >
      <div className="carpeta-flotante__items">
        {visibles.map((item, i) => {
          const p = posiciones[i];
          return (
            <Link
              key={item.id}
              href={item.href}
              className="carpeta-flotante__item"
              tabIndex={abierta ? 0 : -1}
              aria-hidden={!abierta}
              title={item.etiqueta}
              style={
                {
                  "--i": i,
                  "--x": `${p.x.toFixed(1)}px`,
                  "--y": `${p.y.toFixed(1)}px`,
                  "--r": `${p.r.toFixed(2)}deg`,
                } as CSSProperties
              }
            >
              <span className="carpeta-flotante__deriva">{item.etiqueta}</span>
            </Link>
          );
        })}
      </div>
      <div className="carpeta-flotante__carpeta">
        <span className="carpeta-flotante__fondo" aria-hidden />
        <span className="carpeta-flotante__papel" aria-hidden />
        <span className="carpeta-flotante__frente" aria-hidden>
          <span className="carpeta-flotante__etiqueta">{etiqueta}</span>
          {subetiqueta && <span className="carpeta-flotante__sub">{subetiqueta}</span>}
        </span>
        {insignia && <span className="carpeta-flotante__insignia">{insignia}</span>}
        <Link href={href} className="carpeta-flotante__enlace">
          <span className="sr-only">
            {etiqueta}
            {subetiqueta && <>, {subetiqueta}</>}
          </span>
        </Link>
      </div>
    </div>
  );
}
