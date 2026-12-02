import { LogOutIcon, UserIcon } from "lucide-react";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { requireUser } from "@/lib/auth";

export async function UsuarioActual() {
  const usuario = await requireUser();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton render={<div />} tooltip={usuario.nombre} className="hover:bg-transparent">
          <UserIcon />
          <span className="truncate">{usuario.nombre}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <form action="/auth/signout" method="post">
          <SidebarMenuButton type="submit" tooltip="Salir">
            <LogOutIcon />
            <span>Salir</span>
          </SidebarMenuButton>
        </form>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
