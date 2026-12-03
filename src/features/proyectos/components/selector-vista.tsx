import { Folder, SquareKanban } from "lucide-react";
import Link from "next/link";

export type VistaProyectos = "tablero" | "carpetas";

const VISTAS = [
  { vista: "tablero", nombre: "Tablero", href: "/", Icono: SquareKanban },
  { vista: "carpetas", nombre: "Carpetas", href: "/?vista=carpetas", Icono: Folder },
] as const;

/** Alterna entre el tablero por etapas y la vista de carpetas. La elección queda en la URL. */
export function SelectorVista({ actual }: { actual: VistaProyectos }) {
  return (
    <nav aria-label="Vista de proyectos" className="inline-flex self-start rounded-lg border border-slate-200 bg-white p-0.5">
      {VISTAS.map(({ vista, nombre, href, Icono }) => {
        const activa = vista === actual;
        return (
          <Link
            key={vista}
            href={href}
            aria-current={activa ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activa ? "bg-slate-100 font-medium text-slate-900" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <Icono className="size-4" aria-hidden />
            {nombre}
          </Link>
        );
      })}
    </nav>
  );
}
