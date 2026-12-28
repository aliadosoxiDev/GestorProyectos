"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ProyectoReciente } from "@/features/proyectos/data/listar-proyectos-recientes";
import { marcarNovedadesVistas } from "../actions";
import { resumirCambios, type Publicacion } from "../domain/publicaciones";
import { CambioDestacado } from "./cambio-destacado";
import { CambioPlegado } from "./cambio-plegado";

/** Títulos a la vista bajo los destacados. Quien vuelve después de varias publicaciones pide el resto. */
const MAX_OTROS = 5;

/**
 * Se abre solo al entrar cuando hay algo que la persona no ha visto. Cerrarlo
 * de cualquier forma, también al seguir un enlace, lo da por visto. Si cierra la
 * pestaña sin cerrarlo, vuelve a salir la próxima vez.
 */
export function AvisoNovedades({ publicaciones, proyectos }: { publicaciones: readonly Publicacion[]; proyectos: readonly ProyectoReciente[] }) {
  const [abierto, setAbierto] = useState(true);
  const [todos, setTodos] = useState(false);
  const entendido = useRef<HTMLButtonElement>(null);
  const listaOtros = useRef<HTMLUListElement>(null);
  const { destacados, otros } = resumirCambios(publicaciones);
  // Un botón para mostrar un solo título ocupa lo mismo que el título.
  const visibles = todos || otros.length <= MAX_OTROS + 1 ? otros : otros.slice(0, MAX_OTROS);
  const total = destacados.length + otros.length;

  const cerrar = () => {
    setAbierto(false);
    // Si no se pudo guardar, el aviso sale otra vez en la próxima entrada.
    marcarNovedadesVistas({ numero: publicaciones[0].numero }).catch((err: unknown) =>
      console.warn("novedades: no se pudo guardar que ya se vieron:", err),
    );
  };

  const mostrarTodos = () => {
    // El botón desaparece: el foco pasa en el acto al primer título que salió, antes de que el diálogo lo recoja.
    flushSync(() => setTodos(true));
    listaOtros.current?.querySelectorAll("summary")[MAX_OTROS]?.focus();
  };

  return (
    <Dialog open={abierto} onOpenChange={(abrir) => !abrir && cerrar()}>
      {/* El foco va al botón: quien no quiere leer sigue con Enter. */}
      <DialogContent className="max-h-[min(48rem,calc(100dvh-2rem))]" initialFocus={entendido}>
        <DialogHeader className="pr-12">
          <DialogTitle>Qué hay de nuevo</DialogTitle>
          <DialogDescription>{total === 1 ? "Un cambio en la app." : `${total} cambios en la app. Primero, los que más se notan.`}</DialogDescription>
        </DialogHeader>
        <div className="scroll-sutil min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <ul className="space-y-3">
            {destacados.map((c) => (
              <CambioDestacado key={c.titulo} cambio={c} proyectos={proyectos} onAbrir={cerrar} />
            ))}
          </ul>
          {otros.length > 0 && (
            <div className="mt-3 border-t border-border pt-3">
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">También cambió</h3>
              <ul ref={listaOtros}>
                {visibles.map((c) => (
                  <CambioPlegado key={c.titulo} cambio={c} proyectos={proyectos} onAbrir={cerrar} />
                ))}
              </ul>
              {visibles.length < otros.length && (
                <Button variant="ghost" className="-ml-2.5" onClick={mostrarTodos}>
                  Mostrar {otros.length - visibles.length} más
                </Button>
              )}
            </div>
          )}
        </div>
        <DialogFooter className="justify-between">
          {/* Enlace y no `Button`, que lo anunciaría como botón. */}
          <Link href="/novedades" onClick={cerrar} className={buttonVariants({ variant: "ghost", className: "-ml-2.5" })}>
            Ver el historial
          </Link>
          <Button ref={entendido} className="px-4" onClick={cerrar}>
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
