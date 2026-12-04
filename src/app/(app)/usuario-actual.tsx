import { requireUser } from "@/lib/auth";
import { MenuCuenta } from "./menu-cuenta";

export async function UsuarioActual() {
  const usuario = await requireUser();
  return <MenuCuenta nombre={usuario.nombre} email={usuario.email} />;
}
