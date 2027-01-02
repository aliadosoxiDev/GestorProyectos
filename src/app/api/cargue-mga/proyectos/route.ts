import { listarProyectosCargue } from "@/features/cargue-mga/data/listar-proyectos-cargue";
import { VERSION_EXTENSION } from "@/features/cargue-mga/server/paquete-extension";
import { requireUser } from "@/lib/auth";

/**
 * Los proyectos que se pueden escoger en la extensión de la MGA Web. Sin sesión
 * redirige a /login como todo, y la extensión lo entiende como "falta entrar".
 * `extension` es la versión más nueva, para que avise si la instalada quedó vieja.
 */
export async function GET() {
  const { nombre } = await requireUser();
  return Response.json({ usuario: nombre, extension: VERSION_EXTENSION, proyectos: await listarProyectosCargue() }, { headers: { "Cache-Control": "no-store" } });
}
