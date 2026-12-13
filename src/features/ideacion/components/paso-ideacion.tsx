"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, Lock } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { OrbeHugo } from "@/components/orbe-hugo";
import type { EstadoPasoIdeacion } from "@/features/ideacion/estados";
import { cn } from "@/lib/utils";

/**
 * Sección numerada para la etapa de ideación, con línea conectora continua
 * y soporte opcional para plegar pasos secundarios (como insumos ya cargados
 * o formatos que aún esperan aprobación).
 */
export function PasoIdeacion({
  id,
  numero,
  titulo,
  descripcion,
  estado,
  detalleEstado,
  trabajando = false,
  accion,
  plegable = false,
  abiertoPorDefecto = true,
  ultimo = false,
  children,
}: {
  id: string;
  numero: number;
  titulo: string;
  descripcion: string;
  estado: EstadoPasoIdeacion;
  detalleEstado: string;
  trabajando?: boolean;
  accion?: ReactNode;
  plegable?: boolean;
  abiertoPorDefecto?: boolean;
  ultimo?: boolean;
  children: ReactNode;
}) {
  const [abierto, setAbierto] = useState(abiertoPorDefecto);
  const [porDefectoPrevio, setPorDefectoPrevio] = useState(abiertoPorDefecto);
  if (porDefectoPrevio !== abiertoPorDefecto) {
    setPorDefectoPrevio(abiertoPorDefecto);
    if (abiertoPorDefecto) setAbierto(true);
  }
  const reducir = useReducedMotion();
  const seccionRef = useRef<HTMLElement>(null);
  const cabeceraRef = useRef<HTMLDivElement>(null);

  // Marca la cabecera cuando queda pegada arriba para mostrar su línea inferior.
  // Pegada es que ya no está en su lugar natural (12px sobre la sección por el -mt-3).
  useEffect(() => {
    const seccion = seccionRef.current;
    const cabecera = cabeceraRef.current;
    if (!seccion || !cabecera) return;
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
    <section ref={seccionRef} id={id} aria-labelledby={`${id}-titulo`} className="flex scroll-mt-6 gap-x-3 sm:gap-x-4">
      <div className="flex flex-col items-center" aria-hidden="true">
        <span
          className={cn(
            "sticky top-[calc(var(--alto-cabecera,0px)+0.75rem)] z-10 grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums transition-colors duration-300",
            estado === "hecho" && "bg-emerald-600 text-white",
            estado === "actual" && "bg-blue-600 text-white ring-4 ring-blue-100 dark:ring-blue-500/25",
            estado === "actual" && trabajando && "animate-pulse",
            estado === "alerta" && "bg-amber-500 text-white ring-4 ring-amber-100 dark:ring-amber-500/25",
            estado === "pendiente" &&
              "border border-slate-300 bg-white text-slate-400 dark:border-white/15 dark:bg-[#121824] dark:text-slate-500",
          )}
        >
          {estado === "hecho" ? <Check size={14} strokeWidth={3} /> : estado === "alerta" ? "!" : estado === "pendiente" ? <Lock size={12} /> : numero}
        </span>
        {!ultimo && (
          <span
            className={cn(
              "my-2 w-0.5 flex-1 rounded-full transition-colors duration-300",
              estado === "hecho" ? "bg-emerald-600" : "bg-slate-200 dark:bg-white/10",
            )}
          />
        )}
      </div>

      {/* El aire hasta el siguiente paso va en un seudoelemento y no en padding: la
          cabecera fija solo se suelta al llegar al borde del contenido, así tapa
          la última tarjeta entera antes de irse y no deja una franja asomando. */}
      <div className={cn("min-w-0 flex-1 space-y-3", !ultimo && "after:block after:h-6 after:content-['']")}>
        {/* Fija bajo la cabecera del proyecto mientras se recorre el contenido del paso.
            Fondo translúcido con desenfoque y, ya pegada, una línea fina que la separa del
            contenido y un margen lateral para que el texto no quede al ras del borde. */}
        <div
          ref={cabeceraRef}
          className="sticky top-(--alto-cabecera,0px) z-10 -mt-3 mb-0 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 bg-slate-50/70 py-3 backdrop-blur-md transition-[padding] duration-200 ease-out data-[fija=true]:px-4 motion-reduce:transition-none backdrop-saturate-150 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-slate-200 after:opacity-0 after:transition-opacity after:duration-200 data-[fija=true]:after:opacity-100 dark:bg-[#0b0f17]/70 dark:after:bg-white/10"
        >
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 id={`${id}-titulo`} className="text-lg leading-tight font-semibold text-slate-900 dark:text-slate-100">
                <span className="sr-only">Paso {numero}. </span>
                {titulo}
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
                  estado === "hecho" && "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                  estado === "actual" && "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
                  estado === "alerta" && "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
                  estado === "pendiente" && "bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400",
                )}
              >
                {trabajando && (
                  <>
                    <OrbeHugo animado={false} className="size-3.5" />
                    <Loader2 size={11} className="shrink-0 animate-spin" />
                  </>
                )}
                <span>{detalleEstado}</span>
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{descripcion}</p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {accion}
            {plegable && (
              <button
                type="button"
                onClick={() => setAbierto((v) => !v)}
                aria-expanded={abierto}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <span>{abierto ? "Ocultar" : "Mostrar"}</span>
                <ChevronDown
                  size={14}
                  className={cn("transition-transform duration-200", abierto && "rotate-180")}
                />
              </button>
            )}
          </div>
        </div>

        {plegable ? (
          <AnimatePresence initial={false}>
            {abierto && (
              <motion.div
                key="contenido"
                initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={{ duration: reducir ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="pt-0.5">{children}</div>
              </motion.div>
            )}
          </AnimatePresence>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
