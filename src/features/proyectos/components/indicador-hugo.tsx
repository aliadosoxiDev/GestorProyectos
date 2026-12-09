"use client";

import { OrbeOxia } from "@/components/orbe-oxia";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { ActividadHugo } from "../actividad-hugo";

/**
 * Pastilla que señala que Hugo está trabajando en un proyecto o esperando
 * respuesta o revisión del equipo. Reutiliza el orbe estático para no abrir
 * múltiples contextos WebGL2 en listas largas.
 */
export function IndicadorHugo({
  actividad,
  tamano = "sm",
}: {
  actividad: ActividadHugo;
  tamano?: "xs" | "sm";
}) {
  const compacto = tamano === "xs";
  const trabajando = actividad.estado === "trabajando";

  return (
    <span
      title={actividad.detalle}
      className={`inline-flex max-w-full items-center rounded-full border shadow-2xs ${
        compacto ? "gap-1 px-1.5 py-0.5" : "gap-1.5 px-2 py-0.5"
      } ${
        trabajando
          ? "border-blue-200/90 bg-white/95 dark:border-blue-400/30 dark:bg-[#1a2234]/95"
          : "border-amber-300/90 bg-amber-50/95 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/80 dark:text-amber-200"
      }`}
    >
      <OrbeOxia animado={false} className={compacto ? "size-3" : "size-3.5"} />
      {trabajando ? (
        <ThoughtLine
          label={actividad.etiqueta}
          working
          glyph="none"
          showTimer={false}
          collapsible={false}
          fontSize={compacto ? 10.5 : 11}
          className="text-slate-700 dark:text-slate-200"
        />
      ) : (
        <span className={`truncate font-medium leading-tight ${compacto ? "text-[10.5px]" : "text-[11px]"}`}>
          {actividad.etiqueta}
        </span>
      )}
    </span>
  );
}
