import { Suspense, type CSSProperties } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenuSkeleton,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Volver } from "@/components/volver";
import { CabeceraSidebar } from "./cabecera-sidebar";
import { MenuNavegacion, Navegacion } from "./navegacion";
import { ProyectosSidebar } from "./proyectos-sidebar";
import { UsuarioActual } from "./usuario-actual";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <TooltipProvider>
      {/* La página nunca se desplaza: solo el área de contenido o sus componentes internos. `overflow-clip` y no `hidden`: un salto a un ancla también desplaza los contenedores ocultos y corre todo el layout. */}
      <SidebarProvider
        className="h-svh overflow-clip"
        style={
          {
            "--sidebar-width": "16.5rem",
            "--sidebar-width-icon": "3.5rem",
          } as CSSProperties
        }
      >
        <Sidebar
          collapsible="icon"
          className="border-sidebar-border [&_[data-slot=sidebar-inner]]:overflow-hidden [&_[data-slot=sidebar-inner]]:bg-linear-160 [&_[data-slot=sidebar-inner]]:from-[#060d16] [&_[data-slot=sidebar-inner]]:via-[#091829] [&_[data-slot=sidebar-inner]]:to-[#0d2a45] dark:[&_[data-slot=sidebar-inner]]:from-[#101520] dark:[&_[data-slot=sidebar-inner]]:via-[#121826] dark:[&_[data-slot=sidebar-inner]]:to-[#141c2c]"
        >
          <SidebarHeader className="pt-3 pb-2">
            <CabeceraSidebar />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <Suspense fallback={<MenuNavegacion ruta={null} />}>
                  <Navegacion />
                </Suspense>
              </SidebarGroupContent>
            </SidebarGroup>
            <Suspense>
              <ProyectosSidebar />
            </Suspense>
          </SidebarContent>
          <SidebarFooter className="p-2.5 group-data-[collapsible=icon]:p-2">
            <Suspense fallback={<SidebarMenuSkeleton showIcon />}>
              <UsuarioActual />
            </Suspense>
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="min-w-0 overflow-clip bg-slate-50 dark:bg-[#0b0f17]">
          {/* En móvil la barra lateral vive en un cajón: solo ahí hace falta un disparador arriba. */}
          <div className="flex h-11 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-3 md:hidden dark:border-white/10 dark:bg-[#101622]">
            <SidebarTrigger />
            <Suspense>
              <Volver />
            </Suspense>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 py-8">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
