"use client";

import { FilePlusIcon, FolderKanbanIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

const ENLACES = [
  { href: "/", titulo: "Proyectos", icono: FolderKanbanIcon },
  { href: "/proyectos/nuevo", titulo: "Nuevo proyecto", icono: FilePlusIcon },
] as const;

/** Enlaces principales. Es cliente solo para marcar la ruta activa. */
export function Navegacion() {
  return <MenuNavegacion ruta={usePathname()} />;
}

/**
 * El menú sin depender del hook: en rutas dinámicas `usePathname` espera a la
 * petición, así que el layout lo envuelve en Suspense y usa esto sin ruta activa
 * como respaldo del prerender.
 */
export function MenuNavegacion({ ruta }: { ruta: string | null }) {
  // "Proyectos" sigue activo dentro del detalle de un proyecto, no en el formulario de nuevo.
  const activo = (href: string) =>
    href === "/" ? ruta === "/" || (!!ruta?.startsWith("/proyectos/") && ruta !== "/proyectos/nuevo") : ruta === href;

  return (
    <SidebarMenu>
      {ENLACES.map(({ href, titulo, icono: Icono }) => (
        <SidebarMenuItem key={href}>
          <SidebarMenuButton
            render={<Link href={href} />}
            isActive={activo(href)}
            tooltip={titulo}
            className="data-active:bg-azul-claro-marca/12 data-active:text-azul-claro-marca"
          >
            <Icono />
            <span>{titulo}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
