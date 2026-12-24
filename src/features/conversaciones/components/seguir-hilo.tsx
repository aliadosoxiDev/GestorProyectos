"use client";

import { ArrowDown } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MARCA_BURBUJA_EQUIPO } from "./piezas-hilo";

/**
 * - pregunta: baja con la respuesta hasta que la última pregunta llega arriba, para leerla desde el comienzo.
 * - final: pegado al final del hilo.
 * - libre: la persona subió a leer y no se le mueve nada.
 */
type Modo = "pregunta" | "final" | "libre";

/** Aire que queda sobre la pregunta cuando llega arriba. */
const AIRE = 16;
/** Holgura para distinguir a quien sube de un ajuste del navegador al encogerse el hilo. */
const HOLGURA = 4;
/** Con menos que esto oculto abajo ya se está en el final. Es amplio porque entran líneas mientras la persona baja. */
const OCULTO = 80;

const finalDe = (el: HTMLElement) => Math.max(0, el.scrollHeight - el.clientHeight);

/** Hasta dónde se baja solo en cada modo. */
function destinoDe(el: HTMLElement, modo: Modo): number {
  if (modo === "libre") return el.scrollTop;
  const final = finalDe(el);
  if (modo === "final") return final;
  const pregunta = [...el.querySelectorAll<HTMLElement>(`[${MARCA_BURBUJA_EQUIPO}]`)].at(-1);
  if (!pregunta) return final;
  const arriba = pregunta.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
  return Math.min(final, Math.max(0, arriba - AIRE));
}

/**
 * El scroll de un hilo con Hugo. Observa el alto del contenido y no los datos:
 * el texto en vivo crece dentro de su propio componente, sin que el hilo cambie.
 * `clave` identifica el hilo abierto: al cambiar, se arranca al final.
 */
export function useSeguirHilo(clave: string) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const modo = useRef<Modo>("final");
  const cuadro = useRef(0);
  /** Dónde quedó la última bajada automática: su evento de scroll llega después y no es de la persona. */
  const propio = useRef(-1);
  const [hayMas, setHayMas] = useState(false);

  const medir = useCallback(() => {
    const el = scrollRef.current;
    if (el) setHayMas(finalDe(el) - Math.max(el.scrollTop, destinoDe(el, modo.current)) > OCULTO);
  }, []);

  /** Baja con suavidad hasta el destino, que se recalcula en cada cuadro porque el texto sigue creciendo. Nunca sube. */
  const bajar = useCallback(() => {
    cancelAnimationFrame(cuadro.current);
    const paso = () => {
      const el = scrollRef.current;
      if (!el) return;
      const falta = destinoDe(el, modo.current) - el.scrollTop;
      if (falta < 1) return;
      const sinAnimar = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTop += sinAnimar ? falta : Math.ceil(falta * 0.18);
      propio.current = el.scrollTop;
      if (!sinAnimar) cuadro.current = requestAnimationFrame(paso);
    };
    cuadro.current = requestAnimationFrame(paso);
    medir();
  }, [medir]);

  const seguir = useCallback(
    (nuevo: "pregunta" | "final") => {
      modo.current = nuevo;
      bajar();
    },
    [bajar],
  );

  useLayoutEffect(() => {
    const el = scrollRef.current;
    modo.current = "final";
    if (el) el.scrollTop = el.scrollHeight;
  }, [clave]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let anterior = el.scrollTop;
    const alMover = () => {
      const delta = el.scrollTop - anterior;
      anterior = el.scrollTop;
      if (el.scrollTop === propio.current) return medir();
      const oculto = finalDe(el) - el.scrollTop;
      if (delta < 0 && oculto > HOLGURA) modo.current = "libre";
      // Bajó por su cuenta hasta el final: se vuelve a seguir.
      else if (delta > 0 && oculto <= OCULTO && (modo.current === "libre" || el.scrollTop > destinoDe(el, "pregunta") + 1)) modo.current = "final";
      medir();
    };
    // La rueda avisa antes que el scroll: así la bajada en curso no pelea con quien quiere subir.
    const alRodar = (e: WheelEvent) => {
      if (e.deltaY < 0 && el.scrollTop > 0) modo.current = "libre";
      else if (e.deltaY > 0 && finalDe(el) - el.scrollTop - e.deltaY <= OCULTO) seguir("final");
    };
    // Abrir un detalle del hilo lo hace crecer: no debe arrastrar a quien lo abrió.
    const alPulsar = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("button, summary")) modo.current = "libre";
    };
    el.addEventListener("scroll", alMover, { passive: true });
    el.addEventListener("wheel", alRodar, { passive: true });
    el.addEventListener("click", alPulsar, { capture: true });
    return () => {
      el.removeEventListener("scroll", alMover);
      el.removeEventListener("wheel", alRodar);
      el.removeEventListener("click", alPulsar, { capture: true });
      cancelAnimationFrame(cuadro.current);
    };
  }, [medir, seguir]);

  /** Va en el contenido del hilo, que no existe mientras está vacío. */
  const contenidoRef = useCallback(
    (contenido: HTMLDivElement | null) => {
      if (!contenido) return;
      const observador = new ResizeObserver(bajar);
      observador.observe(contenido);
      if (scrollRef.current) observador.observe(scrollRef.current);
      return () => {
        observador.disconnect();
        setHayMas(false);
      };
    },
    [bajar],
  );

  return { scrollRef, contenidoRef, hayMas, seguir };
}

/** Flota sobre el compositor cuando queda hilo por leer abajo. Va entre el hilo y el compositor. */
export function BotonIrAlFinal({ visible, onClick }: { visible: boolean; onClick: () => void }) {
  if (!visible) return null;
  return (
    <div className="relative z-10 h-0">
      <button
        type="button"
        onClick={onClick}
        aria-label="Ir al final del chat"
        title="Ir al final del chat"
        className="absolute bottom-2 left-1/2 flex size-8 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-[#1a1c22] dark:text-slate-300 dark:hover:bg-[#24262d] dark:hover:text-white"
      >
        <ArrowDown size={15} aria-hidden />
      </button>
    </div>
  );
}
