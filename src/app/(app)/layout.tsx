import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { SelectorTema } from "@/components/selector-tema";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Volver } from "@/components/volver";
import { MenuNavegacion, Navegacion } from "./navegacion";
import { UsuarioActual } from "./usuario-actual";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <TooltipProvider>
      {/* La página nunca se desplaza: solo el área de contenido o sus componentes internos. `overflow-clip` y no `hidden`: un salto a un ancla también desplaza los contenedores ocultos y corre todo el layout. */}
      <SidebarProvider className="h-svh overflow-clip">
        <Sidebar collapsible="icon" className="border-sidebar-border [&_[data-slot=sidebar-inner]]:bg-linear-160 [&_[data-slot=sidebar-inner]]:from-[#060d16] [&_[data-slot=sidebar-inner]]:via-[#091829] [&_[data-slot=sidebar-inner]]:to-[#0d2a45]">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" render={<Link href="/" />} tooltip="Gestor de Proyectos">
                  <Image src="/logo.png" alt="" width={28} height={28} className="size-7 shrink-0" />
                  <span className="truncate font-semibold">Gestor de Proyectos</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <Suspense fallback={<MenuNavegacion ruta={null} />}>
                  <Navegacion />
                </Suspense>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <Suspense fallback={<SidebarMenuSkeleton showIcon />}>
              <UsuarioActual />
            </Suspense>
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="min-w-0 overflow-clip bg-slate-50 dark:bg-[#0b0f17]">
          <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 dark:border-white/10 dark:bg-[#101622]">
            <div className="flex items-center gap-1">
              <SidebarTrigger />
              {/* usePathname espera a la petición en rutas dinámicas. */}
              <Suspense>
                <Volver />
              </Suspense>
            </div>
            <SelectorTema />
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 py-8">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
