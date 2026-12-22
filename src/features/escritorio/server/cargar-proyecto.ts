import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";

/** El proyecto de una página del escritorio, o la página de no encontrado. La sesión la valida cada página. */
export async function cargarProyecto(params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const proyecto = await obtenerProyectoPagina(id);
  if (!proyecto) notFound();
  return proyecto;
}
