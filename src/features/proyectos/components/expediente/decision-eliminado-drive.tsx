"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { decidirDocumentoEliminadoEnDrive } from "@/features/proyectos/actions";

/**
 * Aviso de un documento cuyo archivo ya no está en la carpeta de Drive, con
 * la decisión de conservarlo en el expediente o quitarlo.
 */
export function DecisionEliminadoDrive({ proyectoId, documentoId }: { proyectoId: string; documentoId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const decidir = (conservar: boolean) =>
    iniciar(async () => {
      setError(null);
      try {
        const resultado = await decidirDocumentoEliminadoEnDrive(proyectoId, documentoId, conservar);
        if (resultado) setError(resultado.error);
      } catch {
        setError("No se pudo guardar la decisión.");
      }
    });

  const boton = "cursor-pointer font-medium underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-60";
  return (
    // La fila entera abre el visor: los botones no deben abrirlo.
    <span className="inline-flex flex-wrap items-center gap-x-2 text-amber-800 dark:text-amber-300" onClick={(e) => e.stopPropagation()}>
      Ya no está en la carpeta de Drive.
      <button type="button" disabled={pendiente} onClick={() => decidir(true)} className={boton}>
        Conservar
      </button>
      <button type="button" disabled={pendiente} onClick={() => decidir(false)} className={boton}>
        Quitar
      </button>
      {pendiente && <Loader2 size={12} className="animate-spin" />}
      {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}
