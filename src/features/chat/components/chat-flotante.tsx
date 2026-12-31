"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { cn } from "@/lib/utils";
import { ChatHugo } from "./chat-hugo";
import type { OpcionModelo } from "@/lib/esfuerzos";

/**
 * Hugo en la página de inicio: un botón en la cabecera que abre el chat de
 * cartera en un panel lateral flotante. El botón no flota para no tapar las
 * tarjetas del tablero, que conserva todo su ancho. El panel
 * se monta al abrirlo la primera vez y después solo se oculta: una respuesta
 * en curso sigue llegando aunque se cierre.
 */
export function ChatFlotante({ modelos }: { modelos: OpcionModelo[] }) {
  const [abierto, setAbierto] = useState(false);
  const [montado, setMontado] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Solo después de abrirlo una vez: al cargar la página el foco no se toca.
  const abiertoAntes = useRef(false);
  const cerrar = useCallback(() => setAbierto(false), []);

  const abrir = () => {
    setMontado(true);
    setAbierto(true);
  };

  // Al abrir, el foco pasa a la pregunta. Al cerrar, vuelve al botón.
  useEffect(() => {
    if (abierto) {
      abiertoAntes.current = true;
      const marco = requestAnimationFrame(() => panel.current?.querySelector("textarea")?.focus());
      return () => cancelAnimationFrame(marco);
    }
    if (abiertoAntes.current) boton.current?.focus();
  }, [abierto]);

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={abrir}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        // Oculto mientras el panel está abierto: fuera del orden de tabulación.
        inert={abierto}
        className={cn(
          "flex h-9 items-center gap-x-2 rounded-full border border-slate-200 bg-white pr-4 pl-1.5 text-sm font-medium whitespace-nowrap text-slate-900 transition-[opacity,background-color] duration-200 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ring max-sm:pr-1.5 md:max-[52rem]:pr-1.5 dark:border-white/15 dark:bg-[#151923] dark:text-slate-100 dark:hover:bg-[#1e2432]",
          abierto && "pointer-events-none opacity-0",
        )}
      >
        <OrbeHugo className="size-6" />
        {/* Con la barra lateral abierta, una tableta tiene menos sitio que un celular acostado. */}
        <span className="max-sm:sr-only md:max-[52rem]:sr-only">Pregúntale a Hugo</span>
      </button>

      {/*
       * Sin `translate` cuando está abierto: un `translate` en el contenedor
       * volvería relativo a él el `fixed` de la pantalla completa del chat.
       */}
      <div
        ref={panel}
        role="dialog"
        aria-label="Hugo"
        aria-hidden={!abierto}
        inert={!abierto}
        className={cn(
          "fixed inset-y-0 right-0 z-40 w-full overflow-hidden border-l border-slate-200 shadow-[-24px_0_48px_rgb(15_23_42/0.12)] transition-[translate,visibility] duration-300 ease-out sm:w-[28rem] xl:w-[30rem] dark:border-white/10 dark:shadow-[-24px_0_48px_rgb(0_0_0/0.25)]",
          !abierto && "invisible translate-x-full",
        )}
      >
        {montado && <ChatHugo modelos={modelos} onCerrar={cerrar} />}
      </div>
    </>
  );
}
