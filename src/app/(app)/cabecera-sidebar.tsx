"use client";

import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SidebarMenu, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Cabecera del sidebar al estilo Gemini:
 * - Expandida: logo + título a la izquierda y botón circular para cerrar a la derecha.
 * - Colapsada (escritorio): solo el logo centrado; al pasar el cursor o enfocarlo
 *   aparece el ícono para volver a abrir la barra.
 */
export function CabeceraSidebar() {
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const colapsada = state === "collapsed" && !isMobile;

  if (colapsada) {
    return (
      <SidebarMenu>
        <SidebarMenuItem className="flex justify-center">
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label="Abrir barra lateral"
                  className="group/logo relative flex size-9 items-center justify-center rounded-full text-sidebar-foreground outline-none ring-sidebar-ring transition-colors hover:bg-sidebar-accent focus-visible:ring-2"
                />
              }
            >
              <Image
                src="/logo.png"
                alt="Gestor de Proyectos"
                width={30}
                height={26}
                className="h-6 w-auto shrink-0 object-contain transition-opacity duration-150 group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0"
              />
              <PanelLeftOpenIcon
                className="absolute size-4.5 opacity-0 transition-opacity duration-150 group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100"
                aria-hidden
              />
            </TooltipTrigger>
            <TooltipContent side="right" align="center">
              Abrir barra lateral
            </TooltipContent>
          </Tooltip>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  return (
    <div className="flex min-w-0 items-center justify-between gap-2 overflow-hidden px-1 py-0.5">
      <Link
        href="/"
        onClick={() => isMobile && setOpenMobile(false)}
        className="flex min-w-0 items-center gap-2.5 rounded-full py-1 pr-2 pl-1 text-sidebar-foreground outline-none ring-sidebar-ring transition-colors hover:bg-sidebar-accent/70 focus-visible:ring-2"
      >
        <Image src="/logo.png" alt="" width={30} height={26} className="h-6 w-auto shrink-0 object-contain" />
        <span className="truncate text-sm font-semibold tracking-tight">Gestor de Proyectos</span>
      </Link>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleSidebar}
              aria-label="Cerrar barra lateral"
              className="size-8 shrink-0 rounded-full text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            />
          }
        >
          <PanelLeftCloseIcon className="size-4" aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="right" align="center">
          Cerrar barra lateral
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
