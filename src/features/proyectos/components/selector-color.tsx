"use client";

import { CheckIcon } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import type { ColorProyecto } from "@/db/schema";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cambiarColorProyecto } from "../actions";
import { COLORES, COLORES_PROYECTO } from "../domain/colores";

/**
 * Muestra del color del proyecto. Al pulsarla ofrece la paleta. El borde va por
 * dentro del círculo: la cabecera recorta el título al plegarse y un anillo
 * exterior quedaría mordido.
 */
export function SelectorColor({ proyectoId, color }: { proyectoId: string; color: ColorProyecto }) {
  const [actual, setActual] = useOptimistic(color);
  const [, iniciar] = useTransition();

  function elegir(nuevo: ColorProyecto) {
    if (nuevo === actual) return;
    iniciar(async () => {
      setActual(nuevo);
      try {
        const resultado = await cambiarColorProyecto({ id: proyectoId, color: nuevo });
        if (resultado) window.alert(resultado.error);
      } catch {
        window.alert("No se pudo cambiar el color. Intenta de nuevo.");
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Color del proyecto: ${COLORES_PROYECTO[actual].nombre}. Cambiar`}
        title="Cambiar color"
        className="size-5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(15_23_42/0.12)] outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-slate-500 dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.2)] dark:focus-visible:ring-slate-400"
        style={{ backgroundColor: COLORES_PROYECTO[actual].fondo }}
      />
      <DropdownMenuContent align="start" className="w-auto">
        <div className="grid grid-cols-3 gap-1 p-1">
          {COLORES.map((c) => (
            <DropdownMenuItem key={c} onClick={() => elegir(c)} className="flex-col gap-1 px-2 py-1.5 text-xs">
              <span
                className="flex size-7 items-center justify-center rounded-full"
                style={{ backgroundColor: COLORES_PROYECTO[c].fondo, color: COLORES_PROYECTO[c].tinta }}
                aria-hidden
              >
                {c === actual && <CheckIcon className="size-4" />}
              </span>
              {COLORES_PROYECTO[c].nombre}
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
