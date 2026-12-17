"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Cabecera de una sección que queda fija bajo la cabecera del proyecto
 * mientras se recorre su contenido. Fondo translúcido con desenfoque y, ya
 * pegada, una línea fina que la separa del contenido y un margen lateral para
 * que el texto no quede al ras del borde. Debe ir dentro de un `<section>`.
 */
export function CabeceraFija({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // Marca la cabecera cuando queda pegada arriba para mostrar su línea inferior.
  // Pegada es que ya no está en su lugar natural (12px sobre la sección por el -mt-3).
  useEffect(() => {
    const cabecera = ref.current;
    const seccion = cabecera?.closest("section");
    if (!cabecera || !seccion) return;
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const fija = cabecera.getBoundingClientRect().top > seccion.getBoundingClientRect().top - 12 + 1;
      cabecera.dataset.fija = String(fija);
    };
    const programar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    medir();
    document.addEventListener("scroll", programar, { capture: true, passive: true });
    window.addEventListener("resize", programar);
    return () => {
      document.removeEventListener("scroll", programar, { capture: true });
      window.removeEventListener("resize", programar);
      cancelAnimationFrame(cuadro);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "sticky top-(--alto-cabecera,0px) z-10 -mt-3 mb-0 bg-slate-50/70 py-3 backdrop-blur-md backdrop-saturate-150 transition-[padding] duration-200 ease-out data-[fija=true]:px-4 motion-reduce:transition-none after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-slate-200 after:opacity-0 after:transition-opacity after:duration-200 data-[fija=true]:after:opacity-100 dark:bg-[#0b0f17]/70 dark:after:bg-white/10",
        className,
      )}
    >
      {children}
    </div>
  );
}
