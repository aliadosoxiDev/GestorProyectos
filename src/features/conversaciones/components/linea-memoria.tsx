"use client";

import { PencilIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { presentarLinea, type Fila } from "../domain/borrador-memoria";

/** El control principal de la línea, sea el lápiz, el campo o Deshacer. */
export const idControlLinea = (id: string) => `memoria-linea-${id}`;

const MARCAS = { nueva: "Nueva", tuya: "Tu versión" };

/** Una línea de la memoria: se lee, se corrige en su sitio o se borra con opción de deshacer. */
export function LineaMemoria({ fila, editando, bloqueada, onEditar, onCambiar, onListo, onCancelar, onQuitar, onDeshacer }: {
  fila: Fila;
  editando: boolean;
  bloqueada: boolean;
  onEditar: () => void;
  onCambiar: (texto: string) => void;
  onListo: () => void;
  onCancelar: () => void;
  onQuitar: () => void;
  onDeshacer: () => void;
}) {
  const id = idControlLinea(fila.id);
  const { titulo, texto } = presentarLinea(fila.texto);
  const breve = texto.slice(0, 60);

  if (editando) {
    return (
      <li className="space-y-2 py-2.5">
        <Textarea id={id} aria-label="Texto de la línea" value={fila.texto} disabled={bloqueada} onChange={(e) => onCambiar(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" disabled={bloqueada} onClick={onCancelar}>Cancelar</Button>
          <Button variant="outline" size="sm" disabled={bloqueada} onClick={onListo}>Listo</Button>
        </div>
      </li>
    );
  }

  if (fila.quitada) {
    return (
      <li className="flex items-center gap-3 py-2 text-muted-foreground">
        <p className="min-w-0 flex-1 truncate"><span className="sr-only">Línea borrada: </span><s>{texto}</s></p>
        <Button id={id} variant="ghost" size="sm" disabled={bloqueada} aria-label={`Deshacer el borrado de: ${breve}`} onClick={onDeshacer}><Undo2Icon aria-hidden /> Deshacer</Button>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-2 py-2.5">
      <div className="min-w-0 flex-1 pt-1">
        {fila.marca && <span className="mb-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{MARCAS[fila.marca]}</span>}
        <p className={cn("leading-relaxed break-words whitespace-pre-wrap", titulo && "font-semibold")}>{texto}</p>
      </div>
      <div className="flex shrink-0 text-muted-foreground">
        <Button id={id} variant="ghost" size="icon-sm" className="size-9 sm:size-7" disabled={bloqueada} aria-label={`Corregir: ${breve}`} title="Corregir" onClick={onEditar}><PencilIcon /></Button>
        <Button variant="ghost" size="icon-sm" className="size-9 hover:text-destructive sm:size-7" disabled={bloqueada} aria-label={`Borrar: ${breve}`} title="Borrar" onClick={onQuitar}><Trash2Icon /></Button>
      </div>
    </li>
  );
}
