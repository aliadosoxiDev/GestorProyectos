import { colorDe } from "@/features/proyectos/colores";
import { listarProyectos } from "@/features/proyectos/data/listar-proyectos";
import { requireUser } from "@/lib/auth";
import { ListaProyectosSidebar } from "./lista-proyectos-sidebar";

const MAX_RECIENTES = 15;

export async function ProyectosSidebar() {
  await requireUser();
  const proyectos = await listarProyectos();
  return (
    <ListaProyectosSidebar
      proyectos={proyectos.slice(0, MAX_RECIENTES).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        color: colorDe(p),
      }))}
    />
  );
}
