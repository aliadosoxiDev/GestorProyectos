import "server-only";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import { documentoTecnicoAprobado } from "../data/documento-tecnico-aprobado";
import { datosFormatos, formatosDelProyecto } from "../domain/catalogo";
import { momentoDelProyecto } from "../domain/momentos";
import { originalesSubidos } from "./originales";

/** Qué formatos le tocan ya al proyecto y cuáles quedan para después, según la idea aprobada y la etapa en que va. */
export async function planFormatos(proyecto: Proyecto, perfil: PerfilIdea) {
  const [subidos, documentoAprobado] = await Promise.all([originalesSubidos(), documentoTecnicoAprobado(proyecto.id)]);
  return formatosDelProyecto(datosFormatos(proyecto, perfil), perfil, new Set(subidos.keys()), momentoDelProyecto(proyecto.estado, documentoAprobado));
}
