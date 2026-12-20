"use client";

import { useEffect, type RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import type { EstadoCampo } from "@/lib/reproduccion-edicion";

/** Cómo se pinta el campo según el momento de la edición. Todos con la misma caja para que el color transite. */
export const ESTILO_CAMPO_VIVO: Record<EstadoCampo, string> = {
  pendiente: "bg-transparent",
  destino: "bg-blue-50/80 dark:bg-blue-500/10",
  seleccion: "bg-blue-200/70 dark:bg-blue-500/35",
  escribiendo: "bg-blue-50/80 dark:bg-blue-500/10",
  hecho: "bg-blue-50/80 dark:bg-blue-500/10",
  cierre: "bg-transparent",
};

/** Resorte del vuelo: suave al viajar entre campos y sin rebote al seguir la escritura. */
const RESORTE = { stiffness: 95, damping: 19, mass: 0.9 };
const MARGEN_MIN = 48;
const MARGEN_MAX = 96;

/** El contenedor desplazable más cercano al ancla, o `window` si el documento es quien desplaza. */
function contenedorDesplazable(el: HTMLElement): HTMLElement | Window | null {
  let nodo = el.parentElement;
  while (nodo && nodo !== document.body && nodo !== document.documentElement) {
    const { overflowY } = getComputedStyle(nodo);
    if ((overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && nodo.scrollHeight > nodo.clientHeight + 1) {
      return nodo;
    }
    nodo = nodo.parentElement;
  }
  return document.documentElement.scrollHeight > window.innerHeight + 1 ? window : null;
}

/**
 * El orbe de Hugo como cursor: entra por el borde del panel cercano al chat,
 * vuela hasta el campo que va a editar y sigue la escritura.
 */
export function OrbeViajero({
  contenedor,
  visible,
  desde = "derecha",
}: {
  contenedor: RefObject<HTMLElement | null>;
  visible: boolean;
  desde?: "derecha" | "izquierda";
}) {
  const reducir = useReducedMotion();
  const x = useSpring(0, RESORTE);
  const y = useSpring(0, RESORTE);

  useEffect(() => {
    const caja = contenedor.current;
    if (!visible || !caja) return;
    const inicio = caja.getBoundingClientRect();
    x.jump(desde === "izquierda" ? 8 : Math.max(0, inicio.width - 8));
    y.jump(Math.min(Math.max(window.innerHeight / 2 - inicio.top, 0), inicio.height));

    let anclaPrevia: HTMLElement | null = null;
    let ultimaPosContenido: number | null = null;

    let id = requestAnimationFrame(function seguir() {
      const ancla = caja.querySelector<HTMLElement>("[data-ancla-hugo]");
      if (ancla) {
        const a = ancla.getBoundingClientRect();
        const c = caja.getBoundingClientRect();
        const medidaValida = a.width > 0 || a.height > 0 || a.top !== 0 || a.left !== 0;
        if (c.width > 0 && c.height > 0 && medidaValida) {
          x.set(a.left - c.left + 6);
          y.set(a.top - c.top + a.height / 2);

          // Mantener el cursor de Hugo visible mientras cambia de campo o alarga el texto.
          const desplazable = contenedorDesplazable(ancla);
          if (desplazable) {
            const esElemento = desplazable instanceof HTMLElement;
            const vistaTop = esElemento ? desplazable.getBoundingClientRect().top : 0;
            const vistaBottom = esElemento ? desplazable.getBoundingClientRect().bottom : window.innerHeight;
            const vistaAlto = vistaBottom - vistaTop;
            const scrollTop = esElemento ? desplazable.scrollTop : window.scrollY;
            const maxScroll = esElemento
              ? Math.max(0, desplazable.scrollHeight - desplazable.clientHeight)
              : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

            const posContenido = a.top - vistaTop + scrollTop;
            const cambioAncla = ancla !== anclaPrevia;
            const cambioLinea = ultimaPosContenido === null || Math.abs(posContenido - ultimaPosContenido) >= 4;

            if (cambioAncla || cambioLinea) {
              const margen = Math.min(MARGEN_MAX, Math.max(MARGEN_MIN, vistaAlto * 0.18));
              const arriba = vistaTop + margen;
              const abajo = vistaBottom - margen;
              const fueraDeVista = a.bottom > abajo || a.top < arriba;

              if (fueraDeVista && maxScroll > 0) {
                const delta = cambioAncla
                  ? a.top + a.height / 2 - (vistaTop + vistaAlto / 2)
                  : a.bottom > abajo
                    ? a.bottom - abajo
                    : a.top - arriba;
                const destino = Math.min(maxScroll, Math.max(0, scrollTop + delta));
                if (Math.abs(destino - scrollTop) >= 2) {
                  const suave = !reducir && (cambioAncla || Math.abs(destino - scrollTop) > 120);
                  desplazable.scrollTo({ top: destino, behavior: suave ? "smooth" : "auto" });
                }
              }
            }

            anclaPrevia = ancla;
            ultimaPosContenido = posContenido;
          }
        }
      }
      id = requestAnimationFrame(seguir);
    });
    return () => cancelAnimationFrame(id);
  }, [visible, desde, contenedor, x, y, reducir]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="orbe-hugo"
          aria-hidden="true"
          style={{ x, y }}
          initial={{ opacity: 0, scale: 0.4 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.4, transition: { duration: 0.5 } }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute top-0 left-0 z-20"
        >
          <div className="-translate-y-1/2">
            <OrbeHugo className="size-[18px] shadow-[0_0_0_2px_rgb(255_255_255/0.95),0_6px_16px_rgb(61_127_219/0.45)] dark:shadow-[0_0_0_2px_rgb(18_24_36/0.95),0_6px_16px_rgb(61_127_219/0.55)]" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
