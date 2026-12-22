import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar, rutaEscritorio, type IdCarpeta } from "@/features/proyectos/domain/escritorio";
import type { ProyectoDetalle } from "@/features/proyectos/types";
import type { PiezaConEstado } from "../server/obtener-estados";
import { CuadriculaEscritorio } from "./cuadricula-escritorio";
import { SinEmpezar } from "./sin-empezar";

/** Una carpeta con varias piezas: qué tiene y en qué va cada una. */
export function VistaCarpeta({ proyecto, id, piezas }: { proyecto: ProyectoDetalle; id: IdCarpeta; piezas: PiezaConEstado[] }) {
  const { titulo, descripcion } = carpetaPorId(id);
  const motivo = motivoSinEmpezar(id, proyecto.estado);
  return (
    <SeccionEtapa id={id} titulo={titulo} descripcion={descripcion}>
      {motivo ? (
        <SinEmpezar motivo={motivo} />
      ) : (
        <CuadriculaEscritorio etiqueta={titulo} elementos={piezas.map((p) => ({ ...p, href: rutaEscritorio(proyecto.id, id, p.id) }))} />
      )}
    </SeccionEtapa>
  );
}
