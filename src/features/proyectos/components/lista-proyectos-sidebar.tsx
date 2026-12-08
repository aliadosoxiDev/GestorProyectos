"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { COLORES_PROYECTO } from "@/features/proyectos/colores";
import type { ColorProyecto } from "@/db/schema";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export type ProyectoSidebarItem = {
  id: string;
  nombre: string;
  bpin: string | null;
  color: ColorProyecto;
};

/** Lista compacta de proyectos recientes en el cuerpo del sidebar (oculta al colapsar). */
export function ListaProyectosSidebar({ proyectos }: { proyectos: ProyectoSidebarItem[] }) {
  const ruta = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  if (proyectos.length === 0) return null;

  return (
    <SidebarGroup className="group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel className="px-3 text-xs font-medium text-sidebar-foreground/55">
        Recientes
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {proyectos.map((p) => {
            const href = `/proyectos/${p.id}`;
            // Activo en cualquiera de sus etapas.
            const activo = ruta === href || Boolean(ruta?.startsWith(`${href}/`));
            return (
              <SidebarMenuItem key={p.id}>
                <SidebarMenuButton
                  render={<Link href={href} title={p.nombre} onClick={() => isMobile && setOpenMobile(false)} />}
                  isActive={activo}
                  className="h-8 rounded-full px-3 text-[13px] text-sidebar-foreground/80 hover:text-sidebar-foreground data-active:bg-white/12 data-active:font-medium data-active:text-white"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: COLORES_PROYECTO[p.color].fondo }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{p.nombre}</span>
                  {p.bpin && (
                    <span className="shrink-0 text-[11px] text-sidebar-foreground/45 tabular-nums">
                      #{p.bpin}
                    </span>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
