"use client";

import { CircleAlert } from "lucide-react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { cn } from "@/lib/utils";
import { useEspacioProyecto } from "./espacio-proyecto";

/** Un bloqueo dicho para el equipo y, si Hugo puede ayudar, lo que se le pide. */
export type Bloqueo = { motivo: string; pedido: string | null };

/**
 * Abre el hilo de Hugo de la etapa con el pedido ya escrito en el compositor,
 * sin mandarlo: la persona lo revisa y lo envía. Dentro del propio hilo,
 * `onPedir` lo escribe directo. Fuera de un proyecto no se muestra.
 */
export function PedirleAHugo({ pedido, onPedir, disabled }: { pedido: string; onPedir?: (pedido: string) => void; disabled?: boolean }) {
  const espacio = useEspacioProyecto();
  const pedir = onPedir ?? espacio?.enviarAAjustes;
  if (!pedir) return null;
  return (
    <button
      type="button"
      onClick={() => pedir(pedido)}
      disabled={disabled}
      title={pedido}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
    >
      <OrbeHugo className="size-3.5" />
      Pedirle a Hugo
    </button>
  );
}

/**
 * Por qué no se puede hacer algo, a la vista y no en un tooltip, con el paso
 * para resolverlo con Hugo. El botón que bloquea sigue gris, pero ya no es un
 * callejón sin salida.
 */
export function LineaBloqueo({
  bloqueo,
  onPedir,
  disabled,
  className,
}: {
  bloqueo: Bloqueo;
  onPedir?: (pedido: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 text-xs text-amber-900 dark:text-amber-200", className)}>
      <p className="flex min-w-0 flex-1 basis-56 items-start gap-1.5">
        <CircleAlert size={13} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{bloqueo.motivo}</span>
      </p>
      {bloqueo.pedido && <PedirleAHugo pedido={bloqueo.pedido} onPedir={onPedir} disabled={disabled} />}
    </div>
  );
}
