"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { marcarNovedadesVistas } from "../actions";
import type { Publicacion } from "../domain/publicaciones";
import { ListaNovedades } from "./lista-novedades";

/**
 * Se abre solo al entrar cuando hay algo que la persona no ha visto. Cerrarlo
 * de cualquier forma lo da por visto. Si cierra la pestaña sin cerrarlo, vuelve
 * a salir la próxima vez.
 */
export function AvisoNovedades({ publicaciones }: { publicaciones: readonly Publicacion[] }) {
  const [abierto, setAbierto] = useState(true);
  const entendido = useRef<HTMLButtonElement>(null);

  const cerrar = () => {
    setAbierto(false);
    // Si no se pudo guardar, el aviso sale otra vez en la próxima entrada.
    marcarNovedadesVistas({ numero: publicaciones[0].numero }).catch((err: unknown) =>
      console.warn("novedades: no se pudo guardar que ya se vieron:", err),
    );
  };

  return (
    <Dialog open={abierto} onOpenChange={(abrir) => !abrir && cerrar()}>
      {/* El foco va al botón: en el primer enlace desplazaría la lista. */}
      <DialogContent className="max-h-[min(40rem,calc(100dvh-2rem))]" initialFocus={entendido}>
        <DialogHeader className="pr-12">
          <DialogTitle>Qué hay de nuevo</DialogTitle>
          <DialogDescription>Lo último que cambió en la app.</DialogDescription>
        </DialogHeader>
        <div className="scroll-sutil min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <ListaNovedades publicaciones={publicaciones} />
        </div>
        <DialogFooter className="justify-between">
          <Button variant="ghost" nativeButton={false} render={<Link href="/novedades" onClick={cerrar} />}>
            Ver todas
          </Button>
          <Button ref={entendido} className="px-4" onClick={cerrar}>
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
