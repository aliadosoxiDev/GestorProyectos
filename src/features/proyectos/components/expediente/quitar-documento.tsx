"use client";

import { Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { eliminarDocumento } from "@/features/proyectos/actions";

/** Quita un documento del expediente y su archivo de Storage, previa confirmación. */
export function QuitarDocumento({
  documentoId,
  nombre,
  onQuitado,
}: {
  documentoId: string;
  nombre: string;
  /** Permite sincronizar listas locales además del refresco de servidor. */
  onQuitado?: () => void;
}) {
  const [pendiente, iniciar] = useTransition();

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Quitar ${nombre}`}
      title="Quitar del expediente"
      disabled={pendiente}
      onClick={() => {
        if (!window.confirm(`¿Quitar "${nombre}" del expediente?`)) return;
        iniciar(async () => {
          try {
            await eliminarDocumento(documentoId);
            onQuitado?.();
          } catch {
            window.alert(`No se pudo quitar "${nombre}". Inténtalo de nuevo.`);
          }
        });
      }}
      className="text-slate-400 hover:text-red-600 dark:text-slate-500 dark:hover:text-red-400"
    >
      <Trash2Icon />
    </Button>
  );
}
