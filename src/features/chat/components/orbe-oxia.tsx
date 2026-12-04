import { Strands } from "@/components/ui/strands";

/** Paleta del logo en los papeles de Strands: rojo, naranja, ámbar, blanco cálido, celeste, azul y violeta. */
const COLORES_LOGO = ["#e5433a", "#f07a3a", "#f6a46a", "#ffdcc0", "#8fd3f0", "#3d7fdb", "#5b3fa6"];

/**
 * Logo de Aliados Oxi vivo: el remolino del logo como fondo (`fondo-logo-oxia`)
 * y hebras de luz encima. Las hebras van en la diagonal del remolino e
 * `isolate` limita el `screen` al fondo del orbe. El tamaño llega en
 * `className` (p. ej. `size-6`). Sin `etiqueta` es decorativo.
 */
export function OrbeOxia({ className = "", etiqueta }: { className?: string; etiqueta?: string }) {
  return (
    <span
      {...(etiqueta ? { role: "img", "aria-label": etiqueta } : { "aria-hidden": true })}
      className={`fondo-logo-oxia relative isolate block shrink-0 overflow-hidden rounded-full ${className}`.trim()}
    >
      <Strands
        colors={COLORES_LOGO}
        glassSize={1.2}
        spread={1.4}
        thickness={1.3}
        intensity={0.75}
        glow={0.5}
        saturation={0.9}
        energy={0.75}
        className="-rotate-35 mix-blend-screen"
      />
    </span>
  );
}
