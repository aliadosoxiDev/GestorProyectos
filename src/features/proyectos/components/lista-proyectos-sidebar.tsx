"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { COLORES_PROYECTO } from "@/features/proyectos/domain/colores";
import type { ColorProyecto } from "@/db/schema";
import type { ActividadHugo } from "../domain/actividad-hugo";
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
  actividadHugo: ActividadHugo | null;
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
                  {p.actividadHugo && (
                    <span
                      title={p.actividadHugo.etiqueta}
                      className={`relative inline-flex shrink-0 items-center ${p.actividadHugo.estado === "trabajando" ? "motion-safe:animate-pulse" : ""}`}
                    >
                      <OrbeHugo className="size-3.5" />
                      {p.actividadHugo.estado !== "trabajando" && (
                        <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-amber-400 ring-1 ring-[#091829]" aria-hidden />
                      )}
                      <span className="sr-only">{p.actividadHugo.etiqueta}</span>
                    </span>
                  )}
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
