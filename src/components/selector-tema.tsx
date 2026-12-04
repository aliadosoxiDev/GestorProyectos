"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTema } from "@/components/providers/proveedor-tema";
import { RubberSegment, type RubberSegmentItem } from "@/components/ui/rubber-segment";
import type { Tema } from "@/lib/tema";

const OPCIONES: RubberSegmentItem<Tema>[] = [
  {
    value: "claro",
    icon: <Sun className="size-3.5" aria-hidden />,
    label: <span className="sr-only sm:not-sr-only">Claro</span>,
  },
  {
    value: "sistema",
    icon: <Monitor className="size-3.5" aria-hidden />,
    label: <span className="sr-only sm:not-sr-only">Sistema</span>,
  },
  {
    value: "oscuro",
    icon: <Moon className="size-3.5" aria-hidden />,
    label: <span className="sr-only sm:not-sr-only">Oscuro</span>,
  },
];

/** Selector segmentado para alternar entre modo claro, sistema y oscuro. */
export function SelectorTema({ className }: { className?: string }) {
  const { tema, cambiarTema } = useTema();

  return (
    <RubberSegment
      aria-label="Apariencia"
      items={OPCIONES}
      value={tema}
      onChange={cambiarTema}
      size="sm"
      radius={9999}
      inset={2}
      className={className}
    />
  );
}
