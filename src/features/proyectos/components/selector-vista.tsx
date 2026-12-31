"use client";

import { Folder, SquareKanban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { RubberSegment } from "@/components/ui/rubber-segment";

export type VistaProyectos = "tablero" | "carpetas";

const HREF: Record<VistaProyectos, string> = { tablero: "/", carpetas: "/?vista=carpetas" };

const VISTAS = [
  { value: "tablero", label: <span className="sr-only @5xl:not-sr-only">Tablero</span>, icon: <SquareKanban aria-hidden /> },
  { value: "carpetas", label: <span className="sr-only @5xl:not-sr-only">Carpetas</span>, icon: <Folder aria-hidden /> },
] satisfies { value: VistaProyectos; label: React.ReactNode; icon: React.ReactNode }[];

/** Alterna entre el tablero por etapas y la vista de carpetas. La elección queda en la URL. */
export function SelectorVista({ actual }: { actual: VistaProyectos }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Mientras llega la página nueva, la píldora se queda en la vista elegida.
  const [vista, setVista] = useOptimistic(actual);

  return (
    <RubberSegment
      aria-label="Vista de proyectos"
      items={VISTAS}
      value={vista}
      onChange={(nueva) =>
        startTransition(() => {
          setVista(nueva);
          router.push(HREF[nueva]);
        })
      }
    />
  );
}
