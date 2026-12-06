import { Strands } from "@/components/ui/strands";

/** Paleta del logo en los papeles de Strands: rojo, naranja, ámbar, blanco cálido, celeste, azul y violeta. */
const COLORES_LOGO = ["#e5433a", "#f07a3a", "#f6a46a", "#ffdcc0", "#8fd3f0", "#3d7fdb", "#5b3fa6"];

/**
 * Logo de Aliados Oxi vivo: el remolino del logo como fondo (`fondo-logo-oxia`)
 * y hebras de luz encima. Las hebras van en la diagonal del remolino e
 * `isolate` limita el `screen` al fondo del orbe. El tamaño llega en
 * `className` (p. ej. `size-6`). Sin `etiqueta` es decorativo.
 *
 * `animado={false}` evita abrir un contexto WebGL2 en listas con muchas tarjetas.
 */
export function OrbeOxia({
  className = "",
  etiqueta,
  animado = true,
}: {
  className?: string;
  etiqueta?: string;
  animado?: boolean;
}) {
  return (
    <span
      {...(etiqueta ? { role: "img", "aria-label": etiqueta } : { "aria-hidden": true })}
      className={`fondo-logo-oxia relative isolate block shrink-0 overflow-hidden rounded-full ${className}`.trim()}
    >
      {animado ? (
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
      ) : (
        <span className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_28%,rgb(255_255_255/0.45),transparent_55%)]" />
      )}
    </span>
  );
}
