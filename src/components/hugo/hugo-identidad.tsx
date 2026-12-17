"use client";

import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { StrokeText } from "@/components/ui/stroke-text";
import { cn } from "@/lib/utils";

/**
 * Línea visual de Hugo compartida entre el chat y todo flujo donde interviene
 * (subida y clasificación en biblioteca, avisos de estado y acciones asistidas).
 */

export const FONDO_HALO_HUGO_PANEL = [
  "radial-gradient(ellipse 62% 32% at 26% 52%, rgb(229 67 58 / 0.36) 0%, rgb(229 67 58 / 0.18) 34%, rgb(229 67 58 / 0.05) 62%, transparent 84%)",
  "radial-gradient(ellipse 64% 34% at 74% 52%, rgb(29 78 216 / 0.42) 0%, rgb(29 78 216 / 0.2) 36%, rgb(29 78 216 / 0.06) 64%, transparent 86%)",
  "radial-gradient(ellipse 68% 36% at 50% 52%, rgb(106 74 176 / 0.22) 0%, rgb(106 74 176 / 0.08) 45%, transparent 78%)",
].join(", ");

export const FONDO_HALO_HUGO_COMPLETO = [
  "radial-gradient(ellipse 36% 38% at 38% 52%, rgb(229 67 58 / 0.36) 0%, rgb(229 67 58 / 0.18) 34%, rgb(229 67 58 / 0.05) 62%, transparent 84%)",
  "radial-gradient(ellipse 38% 40% at 62% 52%, rgb(29 78 216 / 0.42) 0%, rgb(29 78 216 / 0.2) 36%, rgb(29 78 216 / 0.06) 64%, transparent 86%)",
  "radial-gradient(ellipse 46% 42% at 50% 52%, rgb(106 74 176 / 0.22) 0%, rgb(106 74 176 / 0.08) 45%, transparent 78%)",
].join(", ");

/** Superficie del compositor estilo PromptBar para entradas dirigidas a Hugo. */
export const CLASE_COMPOSITOR_HUGO =
  "rounded-[22px] bg-white shadow-[0_0_0_1px_rgb(15_23_42/0.12),0_12px_32px_rgb(15_23_42/0.08)] dark:bg-[#1e2027] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1),0_16px_40px_rgb(0_0_0/0.45)]";

/** Tarjeta de trabajo o llamado a la acción con la firma visual de Hugo. */
export const CLASE_TARJETA_HUGO =
  "relative isolate overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.06)] dark:border-white/10 dark:bg-[#0d0e12]";

/** Resplandor ambiental detrás de paneles y tarjetas de Hugo. */
export function HaloHugo({
  completo = false,
  visible = true,
  className,
}: {
  completo?: boolean;
  visible?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 transition-opacity duration-500",
        visible ? "opacity-45 dark:opacity-100" : "opacity-0",
        className,
      )}
      style={{ backgroundImage: completo ? FONDO_HALO_HUGO_COMPLETO : FONDO_HALO_HUGO_PANEL }}
    />
  );
}

/** Firma visual de Hugo: orbe vivo y trazo animado con su nombre. */
export function MarcaHugo({
  className,
  orbeClassName,
  subtitulo,
}: {
  className?: string;
  orbeClassName?: string;
  subtitulo?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <OrbeHugo className={orbeClassName ?? "size-6"} />
      <span className="flex flex-col items-start justify-center leading-none">
        <StrokeText
          text="Hugo"
          fontSize={subtitulo ? 15 : 16}
          fontWeight={600}
          letterSpacing={0}
          strokeWidth={0.6}
          drawDuration={1.2}
          strokeColor="currentColor"
          hoverRedraw
          style={{ width: "var(--stroke-text-width)" }}
        />
        {/* Ancho cero para no ensanchar la columna: así el porcentaje se mide sobre "Hugo" y el subtítulo arranca en la "u". */}
        {subtitulo && (
          <span className="font-editorial -mt-0.5 ml-[29%] w-0 whitespace-nowrap text-[10px] leading-none font-normal tracking-[-0.01em] text-slate-500 dark:text-slate-400">
            {subtitulo}
          </span>
        )}
      </span>
    </span>
  );
}
