"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { carpetaPorId, piezaPorId, rutaEscritorio, type UbicacionEscritorio } from "../domain/escritorio";
import { useEspacioProyecto } from "./espacio-proyecto";

/**
 * Accesos bajo una respuesta de Hugo a lo que cambió o lanzó. Con Hugo en
 * pantalla completa o en una pantalla angosta, también dejan ver el escritorio.
 */
export function AccesosEscritorio({ proyectoId, lugares }: { proyectoId: string; lugares: readonly UbicacionEscritorio[] }) {
  const espacio = useEspacioProyecto();
  const ruta = usePathname();
  if (lugares.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {lugares.map(({ carpeta, pieza }) => {
        const href = rutaEscritorio(proyectoId, carpeta, pieza);
        const titulo = piezaPorId(carpeta, pieza)?.titulo ?? carpetaPorId(carpeta).titulo;
        const abierto = ruta === href && !espacio?.documento && !espacio?.pantallaCompleta;
        return (
          <Link
            key={href}
            href={href}
            aria-current={abierto ? "page" : undefined}
            // Si ya es la ruta actual no hay navegación que lo muestre: lo hace el clic.
            onClick={() => espacio?.mostrarEscritorio()}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              abierto
                ? "border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400"
                : "border-blue-200 bg-blue-50/70 text-blue-800 hover:border-blue-300 hover:bg-blue-100/70 dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-200 dark:hover:bg-blue-500/20",
            )}
          >
            <FolderOpen size={12} aria-hidden="true" />
            {abierto ? `${titulo}, abierto` : `Ver ${titulo}`}
          </Link>
        );
      })}
    </div>
  );
}
