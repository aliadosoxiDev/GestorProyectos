"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OrbeOxia } from "@/components/ui/orbe-oxia";
import { cn } from "@/lib/utils";
import type { ConversacionInicial, OpcionModelo } from "../types";
import { ChatOxia } from "./chat-oxia";

/**
 * oxIA en la página de inicio: un botón flotante que abre el chat de cartera
 * en un panel lateral, para que el tablero conserve todo su ancho. El panel
 * se monta al abrirlo la primera vez y después solo se oculta: una respuesta
 * en curso sigue llegando aunque se cierre.
 */
export function ChatFlotante({ inicial, modelos }: { inicial: ConversacionInicial; modelos: OpcionModelo[] }) {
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
          "fixed right-6 bottom-6 z-30 flex items-center gap-x-2.5 rounded-full border border-slate-200 bg-white py-2 pr-4 pl-2 text-sm font-medium text-slate-900 shadow-[0_12px_32px_rgb(15_23_42/0.12)] transition-[opacity,translate] duration-200 hover:bg-slate-50 dark:border-white/15 dark:bg-[#151923] dark:text-slate-100 dark:shadow-[0_12px_32px_rgb(0_0_0/0.35)] dark:hover:bg-[#1e2432]",
          abierto && "pointer-events-none translate-y-2 opacity-0",
        )}
      >
        <OrbeOxia className="size-7" />
        Pregúntale a oxIA
      </button>

      {/*
       * Sin `translate` cuando está abierto: un `translate` en el contenedor
       * volvería relativo a él el `fixed` de la pantalla completa del chat.
       */}
      <div
        ref={panel}
        role="dialog"
        aria-label="oxIA"
        aria-hidden={!abierto}
        inert={!abierto}
        className={cn(
          "fixed inset-y-0 right-0 z-40 w-full overflow-hidden border-l border-slate-200 shadow-[-24px_0_48px_rgb(15_23_42/0.12)] transition-[translate,visibility] duration-300 ease-out sm:w-[28rem] xl:w-[30rem] dark:border-white/10 dark:shadow-[-24px_0_48px_rgb(0_0_0/0.25)]",
          !abierto && "invisible translate-x-full",
        )}
      >
        {montado && <ChatOxia proyectoId={null} inicial={inicial} modelos={modelos} onCerrar={cerrar} />}
      </div>
    </>
  );
}
