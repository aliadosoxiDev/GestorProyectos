import { listarProyectosCargue } from "@/features/cargue-mga/data/listar-proyectos-cargue";
import { requireUser } from "@/lib/auth";

/**
 * Los proyectos que se pueden escoger en la extensión de la MGA Web. Sin sesión
 * redirige a /login como todo, y la extensión lo entiende como "falta entrar".
 */
export async function GET() {
  const { nombre } = await requireUser();
  return Response.json({ usuario: nombre, proyectos: await listarProyectosCargue() }, { headers: { "Cache-Control": "no-store" } });
}
