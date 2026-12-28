import "server-only";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import { documentoTecnicoAprobado } from "../data/documento-tecnico-aprobado";
import { listarSoportes } from "../data/listar-soportes";
import { datosFormatos, formatosDelProyecto } from "../domain/catalogo";
import { momentoDelProyecto } from "../domain/momentos";
import { originalesSubidos } from "./originales";

/** Qué formatos le tocan ya al proyecto y cuáles quedan para después, según la idea aprobada, la etapa en que va y lo que el equipo ya trajo al expediente. */
export async function planFormatos(proyecto: Proyecto, perfil: PerfilIdea) {
  const [subidos, documentoAprobado, soportes] = await Promise.all([originalesSubidos(), documentoTecnicoAprobado(proyecto.id), listarSoportes(proyecto.id)]);
  return formatosDelProyecto(datosFormatos(proyecto, perfil), perfil, new Set(subidos.keys()), momentoDelProyecto(proyecto.estado, documentoAprobado), soportes);
}
