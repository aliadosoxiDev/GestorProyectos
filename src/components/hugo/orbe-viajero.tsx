"use client";

import { useEffect, type RefObject } from "react";
import { AnimatePresence, motion, useSpring } from "motion/react";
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
  const x = useSpring(0, RESORTE);
  const y = useSpring(0, RESORTE);

  useEffect(() => {
    const caja = contenedor.current;
    if (!visible || !caja) return;
    const inicio = caja.getBoundingClientRect();
    x.jump(desde === "izquierda" ? 8 : Math.max(0, inicio.width - 8));
    y.jump(Math.min(Math.max(window.innerHeight / 2 - inicio.top, 0), inicio.height));

    let id = requestAnimationFrame(function seguir() {
      const ancla = caja.querySelector<HTMLElement>("[data-ancla-hugo]");
      if (ancla) {
        const a = ancla.getBoundingClientRect();
        const c = caja.getBoundingClientRect();
        if (c.width > 0 && c.height > 0 && (a.width > 0 || a.height > 0 || a.top !== 0 || a.left !== 0)) {
          x.set(a.left - c.left + 6);
          y.set(a.top - c.top + a.height / 2);
        }
      }
      id = requestAnimationFrame(seguir);
    });
    return () => cancelAnimationFrame(id);
  }, [visible, desde, contenedor, x, y]);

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
