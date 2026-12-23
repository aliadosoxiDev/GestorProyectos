"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Nombre del proyecto en dos líneas. Los nombres oficiales listan municipios y
 * componentes: completos empujan las carpetas fuera de la pantalla, así que el
 * resto se despliega a pedido.
 */
export function TituloPlegable({ nombre }: { nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const [recortado, setRecortado] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const el = tituloRef.current;
    if (!el || abierto) return;
    const comprobar = () => setRecortado(el.scrollHeight > el.clientHeight + 2);
    comprobar();
    const observador = new ResizeObserver(comprobar);
    observador.observe(el);
    return () => observador.disconnect();
  }, [nombre, abierto]);

  return (
    <>
      <h1
        ref={tituloRef}
        title={recortado && !abierto ? nombre : undefined}
        className={`min-w-0 text-[19px] leading-[1.35] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white ${abierto ? "" : "line-clamp-2"}`}
      >
        {nombre}
      </h1>
      {(recortado || abierto) && (
        <button
          type="button"
          aria-expanded={abierto}
          onClick={() => setAbierto((v) => !v)}
          className="mt-1 cursor-pointer text-xs font-medium text-blue-600 transition-colors hover:text-blue-700 focus-visible:underline focus-visible:outline-none dark:text-blue-400 dark:hover:text-blue-300"
        >
          {abierto ? "Recoger nombre" : "Ver nombre completo"}
        </button>
      )}
    </>
  );
}
