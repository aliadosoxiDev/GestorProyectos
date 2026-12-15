"use client";

import { FolderKanbanIcon, GraduationCapIcon, LibraryIcon, ListChecksIcon, SquarePenIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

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
  const { isMobile, setOpenMobile } = useSidebar();
  const enNuevo = ruta === "/proyectos/nuevo";
  const enProyectos = ruta === "/" || (Boolean(ruta?.startsWith("/proyectos/")) && !enNuevo);
  const enRequisitos = ruta === "/requisitos";
  const enBiblioteca = ruta === "/biblioteca" || Boolean(ruta?.startsWith("/biblioteca/"));
  const enCriterios = ruta === "/criterios" || Boolean(ruta?.startsWith("/criterios/"));

  const cerrarEnMovil = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarMenu className="gap-1">
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/proyectos/nuevo" onClick={cerrarEnMovil} />}
          isActive={enNuevo}
          tooltip="Nuevo proyecto"
          className={cn(
            "h-9 rounded-full px-3 transition-colors",
            "data-active:bg-azul-claro-marca/18 data-active:text-azul-claro-marca",
            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!",
          )}
        >
          <SquarePenIcon />
          <span className="group-data-[collapsible=icon]:hidden">Nuevo proyecto</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/" onClick={cerrarEnMovil} />}
          isActive={enProyectos}
          tooltip="Proyectos"
          className={cn(
            "h-9 rounded-full px-3 transition-colors",
            "data-active:bg-azul-claro-marca/14 data-active:text-azul-claro-marca",
            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!",
          )}
        >
          <FolderKanbanIcon />
          <span className="group-data-[collapsible=icon]:hidden">Proyectos</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/requisitos" onClick={cerrarEnMovil} />}
          isActive={enRequisitos}
          tooltip="Requisitos"
          className={cn(
            "h-9 rounded-full px-3 transition-colors",
            "data-active:bg-azul-claro-marca/14 data-active:text-azul-claro-marca",
            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!",
          )}
        >
          <ListChecksIcon />
          <span className="group-data-[collapsible=icon]:hidden">Requisitos</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/biblioteca" onClick={cerrarEnMovil} />}
          isActive={enBiblioteca}
          tooltip="Biblioteca"
          className={cn(
            "h-9 rounded-full px-3 transition-colors",
            "data-active:bg-azul-claro-marca/14 data-active:text-azul-claro-marca",
            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!",
          )}
        >
          <LibraryIcon />
          <span className="group-data-[collapsible=icon]:hidden">Biblioteca</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/criterios" onClick={cerrarEnMovil} />}
          isActive={enCriterios}
          tooltip="Criterios"
          className={cn(
            "h-9 rounded-full px-3 transition-colors",
            "data-active:bg-azul-claro-marca/14 data-active:text-azul-claro-marca",
            "group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0! group-data-[collapsible=icon]:p-0!",
          )}
        >
          <GraduationCapIcon />
          <span className="group-data-[collapsible=icon]:hidden">Criterios</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
