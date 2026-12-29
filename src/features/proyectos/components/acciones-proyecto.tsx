"use client";

import { CheckIcon, EllipsisVerticalIcon, PaletteIcon, PencilLineIcon, Trash2Icon } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { ColorProyecto } from "@/db/schema";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cambiarColorProyecto, eliminarProyecto } from "@/features/proyectos/actions";
import { COLORES, COLORES_PROYECTO } from "../domain/colores";
import { EditarDatosRegistro, type DatosRegistro } from "./editar-datos-registro";

/**
 * Menú de acciones poco frecuentes del proyecto: datos de registro, color y
 * eliminar, que queda escondido aquí para no tenerlo a la vista junto a las acciones del día a día.
 */
export function AccionesProyecto({
  proyectoId,
  nombre,
  color,
  registro,
}: {
  proyectoId: string;
  nombre: string;
  registro: Omit<DatosRegistro, "proyectoId" | "nombre">;
  color: ColorProyecto;
}) {
  const [pendiente, iniciar] = useTransition();
  const [editandoRegistro, setEditandoRegistro] = useState(false);

  function elegirColor(nuevo: ColorProyecto) {
    if (nuevo === color) return;
    iniciar(async () => {
      try {
        const resultado = await cambiarColorProyecto({ id: proyectoId, color: nuevo });
        if (resultado) window.alert(resultado.error);
      } catch {
        window.alert("No se pudo cambiar el color. Intenta de nuevo.");
      }
    });
  }

  function eliminar() {
    const mensaje = `¿Eliminar el proyecto "${nombre}"? Se borran sus documentos, evaluaciones y conversaciones. Esto no se puede deshacer.`;
    if (!window.confirm(mensaje)) return;
    iniciar(async () => {
      try {
        const resultado = await eliminarProyecto(proyectoId);
        if (resultado?.error) window.alert(resultado.error);
      } catch (err) {
        // Al borrar, la acción redirige al tablero y Next rechaza la promesa
        // con un error de redirección: hay que dejarlo pasar, no es un fallo.
        unstable_rethrow(err);
        window.alert(`No se pudo eliminar "${nombre}". Inténtalo de nuevo.`);
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Más acciones del proyecto"
              disabled={pendiente}
              className="text-slate-500 dark:text-slate-400"
            />
          }
        >
          <EllipsisVerticalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-56 p-1.5">
          <DropdownMenuItem
            className="gap-2 px-2.5 py-1.5 whitespace-nowrap"
            onClick={() => setEditandoRegistro(true)}
          >
            <PencilLineIcon />
            Datos de registro
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="gap-2 px-2.5 py-1.5 whitespace-nowrap">
              <PaletteIcon />
              Cambiar color
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent sideOffset={12} className="w-44 p-1.5">
              {COLORES.map((c) => (
                <DropdownMenuItem
                  key={c}
                  className="gap-2 px-2.5 py-1.5 whitespace-nowrap"
                  onClick={() => elegirColor(c)}
                >
                  <span
                    className="size-3.5 shrink-0 rounded-full"
                    style={{ backgroundColor: COLORES_PROYECTO[c].fondo }}
                    aria-hidden
                  />
                  {COLORES_PROYECTO[c].nombre}
                  {c === color && <CheckIcon className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuItem
            variant="destructive"
            className="gap-2 px-2.5 py-1.5 whitespace-nowrap"
            onClick={eliminar}
          >
            <Trash2Icon />
            Eliminar proyecto
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditarDatosRegistro proyectoId={proyectoId} nombre={nombre} {...registro} abierto={editandoRegistro} onAbierto={setEditandoRegistro} />
    </>
  );
}
