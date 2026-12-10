"use client";

import { CheckIcon, ChevronDown } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import type { LineaInversion } from "@/db/schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { cambiarTipologia } from "../actions";
import { nombreTipologia, TIPOLOGIAS, tipologiasDe, type Tipologia } from "@/features/catalogos/tipologias";

/**
 * La tipología del Anexo 1 en la ficha del proyecto. Se elige o se corrige en
 * cualquier estado: los proyectos creados antes de pedirla también la
 * necesitan para que el evaluador sepa qué requisitos sectoriales revisar.
 */
export function SelectorTipologia({
  proyectoId,
  linea,
  tipologia,
}: {
  proyectoId: string;
  linea: LineaInversion;
  tipologia: string | null;
}) {
  const [actual, setActual] = useOptimistic(tipologia);
  const [pendiente, iniciar] = useTransition();
  const nombre = nombreTipologia(actual);

  function elegir(nueva: Tipologia) {
    if (nueva === actual) return;
    iniciar(async () => {
      setActual(nueva);
      try {
        const resultado = await cambiarTipologia({ proyectoId, tipologia: nueva });
        if (resultado) window.alert(resultado.error);
      } catch {
        window.alert("No se pudo cambiar la tipología. Intenta de nuevo.");
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pendiente}
        title="Tipología del Anexo 1. Cambiar"
        className={cn(
          "inline-flex items-center gap-x-1 rounded outline-none hover:underline focus-visible:underline",
          !nombre && "font-medium text-amber-700 dark:text-amber-300",
        )}
      >
        {nombre ?? "Elegir tipología"}
        <ChevronDown size={12} className="shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Cada tipología tiene sus propios requisitos sectoriales. Cuenta desde la próxima evaluación.
          </DropdownMenuLabel>
          {tipologiasDe(linea).map((t) => (
            <DropdownMenuItem key={t} onClick={() => elegir(t)} className="items-start gap-2">
              <CheckIcon className={cn("mt-0.5 size-4 shrink-0", t !== actual && "invisible")} />
              <span className="min-w-0">
                <span className="block text-sm">{TIPOLOGIAS[t].nombre}</span>
                <span className="block text-xs text-muted-foreground">{TIPOLOGIAS[t].descripcion}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
