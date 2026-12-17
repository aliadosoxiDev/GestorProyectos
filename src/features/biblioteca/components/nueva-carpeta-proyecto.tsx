"use client";

import { FolderPlusIcon } from "lucide-react";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { crearCarpetaBiblioteca } from "../actions";
import { CATEGORIAS, type CategoriaBiblioteca } from "../domain/categorias";

/**
 * Crea a mano la carpeta de un proyecto dentro de una categoría de proyectos,
 * para subir sus archivos dentro de ella. Al crearla, la abre.
 */
export function NuevaCarpetaProyecto({
  categoria,
  onCreada,
}: {
  categoria: CategoriaBiblioteca;
  onCreada: (nombre: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const id = useId();

  const abrir = (valor: boolean) => {
    setAbierto(valor);
    if (valor) {
      setNombre("");
      setError(null);
    }
  };

  function crear(e: FormEvent) {
    e.preventDefault();
    iniciar(async () => {
      try {
        const r = await crearCarpetaBiblioteca({ categoria, nombre });
        if ("error" in r) return setError(r.error);
        setAbierto(false);
        onCreada(r.nombre);
      } catch {
        setError("No se pudo crear la carpeta. Inténtalo de nuevo.");
      }
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={abrir}>
      <Button variant="outline" size="sm" onClick={() => abrir(true)}>
        <FolderPlusIcon />
        Nueva carpeta
      </Button>
      <DialogContent>
        <form onSubmit={crear}>
          <DialogHeader>
            <DialogTitle>Nueva carpeta de proyecto</DialogTitle>
            <DialogDescription>
              Queda en {CATEGORIAS[categoria].nombre}. Lo que subas estando dentro de ella se guarda en la carpeta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 px-4 py-4">
            <label htmlFor={id} className="text-sm font-medium">
              Nombre del proyecto
            </label>
            <Input
              id={id}
              value={nombre}
              maxLength={120}
              autoFocus
              placeholder="Ej. Sede SENA Alto Oriente de Caldas en Pensilvania"
              onChange={(e) => {
                setNombre(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setAbierto(false)} disabled={pendiente}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pendiente}>
              {pendiente ? "Creando" : "Crear carpeta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
