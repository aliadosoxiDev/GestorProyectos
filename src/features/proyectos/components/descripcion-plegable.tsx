"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Muestra la necesidad del proyecto en ideación limitada a tres líneas para que
 * la cabecera extendida no desplace el contenido de la etapa. Si el texto supera
 * ese espacio, ofrece desplegarlo o volver a recogerlo.
 */
export function DescripcionPlegable({ texto }: { texto: string }) {
  const [abierta, setAbierta] = useState(false);
  const [recortada, setRecortada] = useState(false);
  const parrafoRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = parrafoRef.current;
    if (!el || abierta) return;
    const comprobar = () => {
      setRecortada(el.scrollHeight > el.clientHeight + 2);
    };
    comprobar();
    const observador = new ResizeObserver(comprobar);
    observador.observe(el);
    return () => observador.disconnect();
  }, [texto, abierta]);

  return (
    <div className="max-w-3xl text-[13px] leading-5 text-slate-600 dark:text-slate-300">
      <p ref={parrafoRef} className={abierta ? undefined : "line-clamp-3"}>
        <span className="font-medium text-slate-400 dark:text-slate-500">Necesidad: </span>
        {texto}
      </p>
      {(recortada || abierta) && (
        <button
          type="button"
          onClick={() => setAbierta((v) => !v)}
          className="mt-1 cursor-pointer text-xs font-medium text-blue-600 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:underline dark:text-blue-400 dark:hover:text-blue-300"
        >
          {abierta ? "Ver menos" : "Ver más"}
        </button>
      )}
    </div>
  );
}
