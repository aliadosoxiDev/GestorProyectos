"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Cabecera de una sección que queda fija bajo la cabecera del proyecto
 * mientras se recorre su contenido. Fondo opaco, para que no la manche lo
 * que pasa por debajo. Ya pegada, muestra una línea fina que la separa del
 * contenido y un margen lateral para que el texto no quede al ras del borde.
 * Debe ir dentro de un `<section>`, en el que deja su alto como
 * `--alto-seccion` para lo que se pegue debajo.
 */
export function CabeceraFija({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // Marca la cabecera cuando queda pegada arriba para mostrar su línea inferior.
  // Pegada es que ya bajó del borde superior de la sección.
  useEffect(() => {
    const cabecera = ref.current;
    const seccion = cabecera?.closest("section");
    if (!cabecera || !seccion) return;
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const fija = cabecera.getBoundingClientRect().top > seccion.getBoundingClientRect().top + 1;
      cabecera.dataset.fija = String(fija);
    };
    const programar = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    const observador = new ResizeObserver(() => seccion.style.setProperty("--alto-seccion", `${cabecera.offsetHeight}px`));
    observador.observe(cabecera);
    medir();
    document.addEventListener("scroll", programar, { capture: true, passive: true });
    window.addEventListener("resize", programar);
    return () => {
      observador.disconnect();
      document.removeEventListener("scroll", programar, { capture: true });
      window.removeEventListener("resize", programar);
      cancelAnimationFrame(cuadro);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "sticky top-(--tope-secciones,0px) z-10 mb-0 bg-slate-50 py-3 transition-[padding] duration-200 ease-out data-[fija=true]:px-4 motion-reduce:transition-none after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-slate-200 after:opacity-0 after:transition-opacity after:duration-200 data-[fija=true]:after:opacity-100 dark:bg-[#0b0f17] dark:after:bg-white/10",
        className,
      )}
    >
      {children}
    </div>
  );
}
