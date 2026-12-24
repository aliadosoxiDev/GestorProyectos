"use client";

import { BookOpenText, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { consultarMemoria, editarMemoria } from "../actions";
import type { Memoria } from "../schemas";

export function MemoriaProyecto({ proyectoId, className }: { proyectoId: string; className?: string }) {
  const [abierto, abrir] = useState(false);
  const [datos, cambiar] = useState<(Memoria & { falloEn: Date | null }) | null>(null);
  const [error, avisar] = useState("");
  const [pendiente, iniciar] = useTransition();

  function cargar() {
    avisar("");
    cambiar(null);
    iniciar(async () => {
      try {
        cambiar(await consultarMemoria(proyectoId));
      } catch {
        avisar("No se pudo leer la memoria del proyecto.");
      }
    });
  }

  function guardar() {
    if (!datos) return;
    avisar("");
    iniciar(async () => {
      try {
        if (await editarMemoria(datos)) abrir(false);
        else avisar("La memoria cambió. Copia tus ajustes antes de recargar la versión más reciente.");
      } catch {
        avisar("No se pudieron guardar los cambios. Inténtalo de nuevo.");
      }
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={(valor) => {
      if (pendiente && datos) return;
      abrir(valor);
      if (valor) cargar();
    }}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Memoria e instrucciones del proyecto"
                  className={cn(
                    "h-7 gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white",
                    className,
                  )}
                />
              }
            />
          }
        >
          <BookOpenText className="size-3.5" aria-hidden />
          {/* Con el panel angosto queda el ícono, para dejarle el espacio al título del chat. */}
          <span className="hidden @lg:inline">Memoria</span>
        </TooltipTrigger>
        <TooltipContent side="bottom">Memoria e instrucciones compartidas</TooltipContent>
      </Tooltip>
      <DialogContent className="max-h-[90dvh]">
        <DialogHeader>
          <DialogTitle>Memoria del proyecto</DialogTitle>
          <DialogDescription>El equipo comparte estos datos en los chats de todas las fases. Las consultas privadas quedan fuera.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 overflow-y-auto p-4">
          {datos ? (
            <>
              {datos.falloEn && (
                <p role="status" className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>Hugo no pudo agregar a la memoria un turno cerca del {formatoFechaHoraCorta(datos.falloEn)}. Si ahí se acordó algo, escríbelo en el resumen. Al guardar, este aviso se quita.</span>
                </p>
              )}
              <label className="block space-y-1.5 font-medium">
                Instrucciones para Hugo
                <Textarea value={datos.instrucciones} disabled={pendiente} maxLength={3000} rows={4}
                  className="field-sizing-fixed font-normal" placeholder="Por ejemplo, explica los cálculos en pesos colombianos."
                  onChange={(e) => cambiar({ ...datos, instrucciones: e.target.value })} />
              </label>
              <label className="block space-y-1.5 font-medium">
                Resumen compartido
                <Textarea value={datos.resumen} disabled={pendiente} maxLength={4000} rows={8}
                  className="field-sizing-fixed font-normal" placeholder="Aquí aparecerán acuerdos, restricciones y decisiones."
                  onChange={(e) => cambiar({ ...datos, resumen: e.target.value })} />
              </label>
              <p className="text-xs text-muted-foreground">Hugo actualiza el resumen después de responder. Puedes corregirlo o vaciarlo. Los mensajes originales seguirán disponibles para búsquedas.</p>
            </>
          ) : pendiente && <p role="status">Cargando memoria…</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          {error && <Button variant="outline" onClick={cargar} disabled={pendiente}>Recargar</Button>}
          <Button onClick={guardar} disabled={!datos || pendiente}>{pendiente && datos ? "Guardando…" : "Guardar cambios"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
