"use client";

import { EllipsisVerticalIcon, Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { eliminarProyecto } from "@/features/proyectos/actions";

/**
 * Menú de acciones poco frecuentes del proyecto. Eliminar queda escondido
 * aquí para no tenerlo a la vista junto a las acciones del día a día.
 */
export function AccionesProyecto({ proyectoId, nombre }: { proyectoId: string; nombre: string }) {
  const [pendiente, iniciar] = useTransition();

  function eliminar() {
    const mensaje = `¿Eliminar el proyecto "${nombre}"? Se borran sus documentos, evaluaciones y conversaciones. Esto no se puede deshacer.`;
    if (!window.confirm(mensaje)) return;
    iniciar(async () => {
      try {
        const resultado = await eliminarProyecto(proyectoId);
        if (resultado?.error) window.alert(resultado.error);
      } catch {
        window.alert(`No se pudo eliminar "${nombre}". Inténtalo de nuevo.`);
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Más acciones del proyecto"
            disabled={pendiente}
            className="text-slate-500"
          />
        }
      >
        <EllipsisVerticalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem variant="destructive" onClick={eliminar}>
          <Trash2Icon />
          Eliminar proyecto
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
