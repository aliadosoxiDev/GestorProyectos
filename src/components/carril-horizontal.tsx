"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Píxeles de desborde que se ignoran. */
const TOLERANCIA = 24;

/**
 * Contenedor horizontal sin barra de desplazamiento visible. Si el contenido no cabe,
 * desvanece los bordes y muestra flechas para avanzar o retroceder.
 */
export function CarrilHorizontal({ children, etiqueta, className = "" }: { children: ReactNode; etiqueta: string; className?: string }) {
  const carril = useRef<HTMLDivElement>(null);
  const [bordes, setBordes] = useState({ izquierdo: 0, derecho: 0 });

  useEffect(() => {
    const nodo = carril.current;
    if (!nodo) return;
    const actualizar = () => {
      // Un desborde de pocos píxeles (redondeos del zoom, bordes) no justifica flechas ni desvanecido.
      const restante = nodo.scrollWidth - nodo.clientWidth - nodo.scrollLeft;
      const izquierdo = nodo.scrollLeft > TOLERANCIA ? Math.min(1, nodo.scrollLeft / 64) : 0;
      const derecho = restante > TOLERANCIA ? Math.min(1, restante / 64) : 0;
      setBordes((previo) => (previo.izquierdo === izquierdo && previo.derecho === derecho ? previo : { izquierdo, derecho }));
    };
    actualizar();
    nodo.addEventListener("scroll", actualizar, { passive: true });
    const observador = new ResizeObserver(actualizar);
    observador.observe(nodo);
    if (nodo.firstElementChild) observador.observe(nodo.firstElementChild);
    return () => {
      nodo.removeEventListener("scroll", actualizar);
      observador.disconnect();
    };
  }, []);

  function desplazar(direccion: 1 | -1) {
    const nodo = carril.current;
    if (!nodo) return;
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nodo.scrollBy({ left: direccion * nodo.clientWidth * 0.8, behavior: reducir ? "instant" : "smooth" });
  }

  const mascara = `linear-gradient(to right, rgba(0,0,0,${1 - bordes.izquierdo}) 0, #000 4rem, #000 calc(100% - 4rem), rgba(0,0,0,${1 - bordes.derecho}) 100%)`;
  const estilo: CSSProperties = { maskImage: mascara, WebkitMaskImage: mascara };

  return (
    <div className={`relative flex min-h-0 min-w-0 ${className}`}>
      <div
        ref={carril}
        role="region"
        aria-label={etiqueta}
        style={estilo}
        // `relative`: los descendientes absolutos se recortan aquí y no desbordan la página.
        className="relative flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {bordes.izquierdo > 0 && <Flecha direccion={-1} onClick={() => desplazar(-1)} />}
      {bordes.derecho > 0 && <Flecha direccion={1} onClick={() => desplazar(1)} />}
    </div>
  );
}

function Flecha({ direccion, onClick }: { direccion: 1 | -1; onClick: () => void }) {
  const texto = direccion === 1 ? "Ver más columnas" : "Ver columnas anteriores";
  const Icono = direccion === 1 ? ChevronRight : ChevronLeft;
  return (
    <button
      type="button"
      aria-label={texto}
      title={texto}
      onClick={onClick}
      className={`absolute top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:border-white/15 dark:bg-[#171f2e] dark:text-slate-300 dark:hover:bg-[#1e293b] dark:hover:text-white ${
        direccion === 1 ? "right-1" : "left-1"
      }`}
    >
      <Icono className="size-5" aria-hidden />
    </button>
  );
}
