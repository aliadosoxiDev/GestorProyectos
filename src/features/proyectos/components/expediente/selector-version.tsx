"use client";

import { CheckIcon, ChevronDown, History } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatoTamano } from "@/lib/formato";
import type { VersionVisor } from "@/features/expediente/types";

const fecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

type Estado = { estado: "sin_cargar" } | { estado: "cargando" } | { estado: "error" } | { estado: "listo"; versiones: VersionVisor[] };

/**
 * Historial de versiones de un documento en el visor. Pide la lista al
 * abrirlo y avisa qué versión eligió la persona (null es la actual).
 */
export function SelectorVersion({
  proyectoId,
  documentoId,
  numero,
  onElegir,
}: {
  proyectoId: string;
  documentoId: string;
  /** Número de la versión que se está mostrando. */
  numero: number;
  onElegir: (versionId: string | null, numero: number) => void;
}) {
  const [estado, setEstado] = useState<Estado>({ estado: "sin_cargar" });

  async function cargar() {
    if (estado.estado === "cargando" || estado.estado === "listo") return;
    setEstado({ estado: "cargando" });
    try {
      const res = await fetch(`/api/proyectos/${proyectoId}/documentos/${documentoId}/versiones`);
      if (!res.ok) throw new Error("No se pudo leer el historial");
      setEstado({ estado: "listo", versiones: (await res.json()) as VersionVisor[] });
    } catch {
      setEstado({ estado: "error" });
    }
  }

  return (
    <DropdownMenu onOpenChange={(abierto) => abierto && void cargar()}>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="xs" className="h-auto gap-1 px-1.5 py-0.5 text-[11px] text-slate-500 dark:text-slate-400" />
        }
      >
        <History className="size-3" />
        Versión {numero}
        <ChevronDown className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-64">
        <DropdownMenuLabel>Historial de versiones</DropdownMenuLabel>
        {estado.estado === "listo" ? (
          estado.versiones.map((v) => (
            <DropdownMenuItem key={v.id} onClick={() => onElegir(v.actual ? null : v.id, v.numero)}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span>
                  Versión {v.numero}
                  {v.actual && <span className="text-muted-foreground"> (actual)</span>}
                </span>
                <span className="flex gap-x-2 text-xs text-muted-foreground">
                  <span>{fecha.format(new Date(v.createdAt))}</span>
                  <span>{formatoTamano(v.tamanoBytes)}</span>
                </span>
              </span>
              {v.numero === numero && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {estado.estado === "error" ? "No se pudo cargar el historial." : "Cargando…"}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
