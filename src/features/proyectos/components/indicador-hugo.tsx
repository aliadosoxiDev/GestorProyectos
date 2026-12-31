"use client";

import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import type { ActividadHugo } from "../domain/actividad-hugo";

/** Qué está haciendo Hugo ahora mismo en un proyecto. Lo que espera al equipo lo dice `AccionPendiente`. */
export function IndicadorHugo({ actividad, unaLinea, className }: { actividad: ActividadHugo; unaLinea?: boolean; className?: string }) {
  return (
    <span title={actividad.detalle} className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <OrbeHugo className="size-3.5 shrink-0" />
      <ThoughtLine
        label={actividad.etiqueta}
        working
        glyph="none"
        // Quieto: el brillo bajaba el contraste del texto, y el logo ya se mueve.
        shimmer={false}
        breathDepth={0}
        showTimer={false}
        collapsible={false}
        fontSize={12}
        unaLinea={unaLinea}
        className="min-w-0 text-slate-700 dark:text-slate-200"
      />
    </span>
  );
}
