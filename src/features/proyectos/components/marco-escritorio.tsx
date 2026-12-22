"use client";

import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { PanelVistaPrevia } from "@/components/hugo/vista-previa-hugo";
import { cn } from "@/lib/utils";
import { useAnchoHugo } from "../hooks/use-ancho-hugo";
import { useEspacioProyecto, type VistaProyecto } from "./espacio-proyecto";

const VISTAS: { id: VistaProyecto; titulo: string }[] = [
  { id: "hugo", titulo: "Hugo" },
  { id: "escritorio", titulo: "Escritorio" },
];

/**
 * Reparte el proyecto en dos: Hugo a la izquierda y el escritorio a la
 * derecha, con un divisor que se arrastra o se mueve con las flechas. En
 * pantallas angostas se ve uno a la vez, sin desmontar el otro: una respuesta
 * en curso sigue llegando y lo escrito no se pierde. Un documento de Hugo se
 * abre encima de la carpeta, que sigue montada debajo con lo que tenga a medias.
 */
export function MarcoEscritorio({ hugo, children }: { hugo: ReactNode; children: ReactNode }) {
  const marcoRef = useRef<HTMLDivElement>(null);
  const espacio = useEspacioProyecto();
  const vista = espacio?.vista ?? "hugo";
  const colapsado = espacio?.colapsado ?? false;
  const { ancho } = useAnchoHugo();
  const documento = espacio && !espacio.pantallaCompleta ? espacio.documento : null;

  return (
    <div className="-mx-6 -my-8 flex min-h-0 flex-1 flex-col">
      <div role="group" aria-label="Qué ver del proyecto" className="flex shrink-0 gap-x-1 border-b border-slate-200 bg-white p-1.5 lg:hidden dark:border-white/10 dark:bg-[#101622]">
        {VISTAS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={vista === v.id}
            onClick={() => espacio?.setVista(v.id)}
            className={cn(
              "h-9 flex-1 cursor-pointer rounded-lg text-sm font-medium transition-colors",
              vista === v.id
                ? "bg-blue-50 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200"
                : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5",
            )}
          >
            {v.titulo}
          </button>
        ))}
      </div>
      <div ref={marcoRef} className="flex min-h-0 flex-1" style={{ "--ancho-hugo": `${ancho}%` } as CSSProperties}>
        <div
          className={cn(
            "min-h-0 min-w-0 flex-1 lg:flex-none",
            vista !== "hugo" && "max-lg:hidden",
            colapsado ? "lg:w-13" : "lg:w-[clamp(20rem,var(--ancho-hugo),calc(100%-24rem))]",
          )}
        >
          {hugo}
        </div>
        {!colapsado && <Divisor marcoRef={marcoRef} />}
        <div className={cn("relative min-h-0 min-w-0 flex-1", vista !== "escritorio" && "max-lg:hidden")}>
          <div inert={documento !== null} className="scroll-sutil h-full overflow-x-hidden overflow-y-auto">
            {children}
          </div>
          {documento && <PanelVistaPrevia archivo={documento} onCerrar={() => espacio?.cerrarDocumento()} className="absolute inset-0 z-30" />}
        </div>
      </div>
    </div>
  );
}

function Divisor({ marcoRef }: { marcoRef: React.RefObject<HTMLDivElement | null> }) {
  const { ancho, minimo, maximo, fijar, guardar } = useAnchoHugo();

  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const marco = marcoRef.current;
    if (!marco || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const { left, width } = marco.getBoundingClientRect();
    fijar(((e.clientX - left) / width) * 100);
  };
  const conTeclado = (e: KeyboardEvent) => {
    const paso = e.key === "ArrowLeft" ? -4 : e.key === "ArrowRight" ? 4 : 0;
    if (!paso) return;
    e.preventDefault();
    fijar(ancho + paso);
    guardar();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Ancho de Hugo"
      aria-valuenow={Math.round(ancho)}
      aria-valuemin={minimo}
      aria-valuemax={maximo}
      tabIndex={0}
      title="Arrastra para cambiar el ancho"
      // La captura mantiene el arrastre aunque el puntero pase sobre un PDF incrustado.
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={mover}
      onLostPointerCapture={guardar}
      onKeyDown={conTeclado}
      className="group hidden w-2 shrink-0 cursor-col-resize touch-none place-items-center border-x border-slate-200 bg-slate-100 transition-colors hover:bg-blue-100 focus-visible:bg-blue-200 focus-visible:outline-none lg:grid dark:border-white/10 dark:bg-white/5 dark:hover:bg-blue-500/25 dark:focus-visible:bg-blue-500/40"
    >
      <span aria-hidden="true" className="h-9 w-0.5 rounded-full bg-slate-400 dark:bg-slate-500" />
    </div>
  );
}
