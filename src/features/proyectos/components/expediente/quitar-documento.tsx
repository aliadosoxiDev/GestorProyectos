"use client";

import { Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { eliminarDocumento } from "@/features/proyectos/actions";

/** Pide confirmación y quita un documento del expediente. */
export function useQuitarDocumento({ proyectoId, documentoId, nombre, onQuitado }: Parameters<typeof QuitarDocumento>[0]) {
  const [pendiente, iniciar] = useTransition();
  const quitar = () => {
    if (!window.confirm(`¿Quitar "${nombre}" del expediente?`)) return;
    iniciar(async () => {
      try {
        await eliminarDocumento(proyectoId, documentoId);
        onQuitado?.();
      } catch {
        window.alert(`No se pudo quitar "${nombre}". Inténtalo de nuevo.`);
      }
    });
  };
  return { pendiente, quitar };
}

/**
 * Quita un documento del expediente, previa confirmación. Su archivo se
 * conserva si una evaluación lo leyó.
 */
export function QuitarDocumento({
  proyectoId,
  documentoId,
  nombre,
  onQuitado,
}: {
  proyectoId: string;
  documentoId: string;
  nombre: string;
  /** Permite sincronizar listas locales además del refresco de servidor. */
  onQuitado?: () => void;
}) {
  const { pendiente, quitar } = useQuitarDocumento({ proyectoId, documentoId, nombre, onQuitado });

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Quitar ${nombre}`}
      title="Quitar del expediente"
      disabled={pendiente}
      onClick={quitar}
      className="text-slate-400 hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400"
    >
      <Trash2Icon />
    </Button>
  );
}
