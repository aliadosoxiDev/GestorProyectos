"use client";

import { ArrowRightIcon, ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ProyectoReciente } from "@/features/proyectos/data/listar-proyectos-recientes";
import { colorDe, COLORES_PROYECTO } from "@/features/proyectos/domain/colores";
import { carpetaPorId, piezaPorId, rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { nombreVisible } from "@/features/proyectos/domain/identidad";
import { proyectoEnRuta, type LugarCambio } from "../domain/publicaciones";

const CLASE =
  "-mx-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-azul-claro-marca";

/**
 * Lleva a donde se usa un cambio. Casi todo vive dentro de un proyecto: si hay
 * uno abierto, o solo existe uno, va directo. Si no, pregunta en cuál.
 */
export function AbrirLugar({
  lugar,
  cambio,
  proyectos,
  onAbrir,
}: {
  lugar: LugarCambio;
  /** Título del cambio, para distinguir enlaces iguales al oírlos fuera de contexto. */
  cambio: string;
  proyectos: readonly ProyectoReciente[];
  onAbrir?: () => void;
}) {
  const abierto = proyectoEnRuta(usePathname());
  const unico = abierto ?? (proyectos.length === 1 ? proyectos[0].id : null);
  if (!unico && proyectos.length === 0) return null;

  const enProyecto = lugar === "proyecto";
  const nombre = enProyecto ? "proyecto" : (piezaPorId(lugar.carpeta, lugar.pieza)?.titulo ?? carpetaPorId(lugar.carpeta).titulo);
  const ruta = (id: string) => (enProyecto ? rutaEscritorio(id) : rutaEscritorio(id, lugar.carpeta, lugar.pieza));
  const contexto = <span className="sr-only">, para {cambio}</span>;

  if (unico) {
    return (
      <Link href={ruta(unico)} onClick={onAbrir} className={CLASE}>
        {enProyecto ? "Ir al proyecto" : `Ir a ${nombre}`}
        {contexto}
        <ArrowRightIcon aria-hidden="true" className="size-3.5" />
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={`${CLASE} cursor-pointer`}>
        {enProyecto ? "Ir a un proyecto" : `Ir a ${nombre}`}
        {contexto}
        <ChevronDownIcon aria-hidden="true" className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-[min(20rem,var(--available-height))] w-72 max-w-[calc(100vw-2rem)] rounded-xl p-1.5 shadow-xl">
        <DropdownMenuGroup>
          <DropdownMenuLabel>¿En qué proyecto?</DropdownMenuLabel>
          {proyectos.map((p) => (
            <DropdownMenuItem key={p.id} className="gap-2 rounded-lg px-2 py-1.5" render={<Link href={ruta(p.id)} onClick={onAbrir} title={p.nombre} />}>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: COLORES_PROYECTO[colorDe(p)].fondo }} />
              <span className="min-w-0 truncate">{nombreVisible(p)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="rounded-lg px-2 py-1.5" render={<Link href="/" onClick={onAbrir} />}>
          Ver todos los proyectos
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
