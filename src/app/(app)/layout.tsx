import { Skeleton } from "@/components/ui/skeleton";
import { Suspense, type CSSProperties } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { CabeceraSidebar } from "@/components/layout/cabecera-sidebar";
import { MenuCuenta } from "@/components/layout/menu-cuenta";
import { MenuNavegacion, Navegacion } from "@/components/layout/navegacion";
import { Volver } from "@/components/layout/volver";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AvisoNovedades } from "@/features/novedades/components/aviso-novedades";
import { obtenerUltimaVista } from "@/features/novedades/data/obtener-ultima-vista";
import { publicacionesSinVer } from "@/features/novedades/domain/publicaciones";
import { NOVEDADES } from "@/features/novedades/novedades";
import { colorDe } from "@/features/proyectos/domain/colores";
import { ListaProyectosSidebar } from "@/features/proyectos/components/lista-proyectos-sidebar";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { listarProyectosRecientes } from "@/features/proyectos/data/listar-proyectos-recientes";
import { requireUser } from "@/lib/auth";
import { formatoDiaCorto } from "@/lib/formato";

const MAX_RECIENTES = 15;

async function ProyectosSidebar() {
  await requireUser();
  const proyectos = await listarProyectos();
  return (
    <ListaProyectosSidebar
      proyectos={proyectos.slice(0, MAX_RECIENTES).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        nombreCorto: p.nombreCorto,
        bpin: p.bpin,
        color: colorDe(p),
        actividadHugo: p.actividadHugo,
      }))}
    />
  );
}

async function UsuarioActual() {
  const usuario = await requireUser();
  return <MenuCuenta nombre={usuario.nombre} email={usuario.email} ultimaNovedad={formatoDiaCorto(new Date(NOVEDADES[0].fecha))} />;
}

/** Al entrar, lo nuevo que la persona no ha visto. Fuera del sidebar, que en móvil no se monta hasta abrirlo. */
async function Novedades() {
  const usuario = await requireUser();
  const sinVer = publicacionesSinVer(NOVEDADES, await obtenerUltimaVista(usuario.id));
  if (sinVer.length === 0) return null;
  return <AvisoNovedades publicaciones={sinVer} proyectos={await listarProyectosRecientes(MAX_RECIENTES)} />;
}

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
            <Suspense fallback={
              <SidebarGroup className="group-data-[collapsible=icon]:hidden">
                <Skeleton className="mx-3 my-2.5 h-3 w-20 bg-white/15" />
                {["75%", "62%", "84%", "53%"].map((width) => (
                  <div key={width} className="flex h-8 items-center gap-2 px-3">
                    <Skeleton className="size-2 rounded-full bg-white/15" />
                    <Skeleton className="h-3 bg-white/15" style={{ width }} />
                  </div>
                ))}
              </SidebarGroup>
            }>
              <ProyectosSidebar />
            </Suspense>
          </SidebarContent>
          <SidebarFooter className="p-2.5 group-data-[collapsible=icon]:p-2">
            <Suspense fallback={<div className="flex items-center gap-3 p-2 group-data-[collapsible=icon]:flex-col">
              <Skeleton className="size-8 shrink-0 rounded-full bg-white/15" />
              <div className="flex-1 space-y-2 group-data-[collapsible=icon]:hidden">
                <Skeleton className="h-3 w-3/5 bg-white/15" />
                <Skeleton className="h-3 w-4/5 bg-white/15" />
              </div>
            </div>}>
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
          <div className="scroll-sutil flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 py-8">{children}</div>
        </SidebarInset>
        <Suspense>
          <Novedades />
        </Suspense>
      </SidebarProvider>
    </TooltipProvider>
  );
}
