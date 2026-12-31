import { CarpetaFlotante } from "@/components/ui/carpeta-flotante";
import { accesosDeCarpeta } from "../domain/accesos-carpeta";
import { COLORES_PROYECTO, colorDe } from "../domain/colores";
import { rutaEscritorio } from "../domain/escritorio";
import { columnaDe } from "../domain/estados";
import { coincideFiltro } from "../domain/filtros";
import { codigoProyecto, nombreVisible } from "../domain/identidad";
import { plazoEnCurso } from "../domain/plazos";
import type { ProyectoResumen } from "../types";
import { AccionPendiente } from "./accion-pendiente";
import { IndicadorHugo } from "./indicador-hugo";
import { PlazoRevisionCorto } from "./plazo-revision";

/** Cada proyecto como una carpeta de su color, con lo que espera al equipo a la vista. Al abrirla asoma a dónde entrar según su etapa. */
export function CarpetasProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
  return (
    // La separación entre filas y el relleno de arriba dejan sitio a los accesos que asoman al abrir una carpeta.
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-8 pt-4 pb-6 sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] sm:gap-x-5">
      {proyectos.map((p) => (
        <li key={p.id}>
          <CarpetaFlotante
            etiqueta={nombreVisible(p)}
            insignia={insigniaDe(p)}
            subetiqueta={<Datos proyecto={p} />}
            href={rutaEscritorio(p.id)}
            items={accesosDeCarpeta(p).map((a) => ({
              id: `${a.carpeta}-${a.pieza ?? ""}`,
              etiqueta: a.etiqueta,
              href: rutaEscritorio(p.id, a.carpeta, a.pieza),
            }))}
            colores={COLORES_PROYECTO[colorDe(p)]}
          />
        </li>
      ))}
    </ul>
  );
}

/** La etapa y el código o, mientras no lo tenga, cuántos documentos hay. Si la insignia ya dice otra cosa, lo que hace Hugo va aquí. */
function Datos({ proyecto: p }: { proyecto: ProyectoResumen }) {
  const codigo = codigoProyecto(p);
  const insigniaOcupada = coincideFiltro(p, "esperan") || coincideFiltro(p, "vencidos");
  const dato =
    insigniaOcupada && coincideFiltro(p, "hugo")
      ? p.actividadHugo?.etiqueta
      : codigo
        ? `${codigo.etiqueta} ${codigo.valor}`
        : p.documentos > 0 && (p.documentos === 1 ? "1 documento" : `${p.documentos} documentos`);
  return (
    <>
      <span>{columnaDe(p.estado).titulo}</span> {dato && <span className="max-w-full truncate tabular-nums">{dato}</span>}
    </>
  );
}

function insigniaDe(p: ProyectoResumen) {
  if (coincideFiltro(p, "esperan")) {
    return <AccionPendiente proyecto={p} className="h-7 rounded-full px-2.5 text-xs max-sm:[&_svg]:hidden shadow-sm dark:bg-[#3d3119] dark:hover:bg-[#54431f]" />;
  }
  const plazo = coincideFiltro(p, "vencidos") && plazoEnCurso(p);
  if (plazo) {
    return (
      <span className="flex h-7 items-center rounded-full bg-white px-1 shadow-sm dark:bg-[#1a2234]">
        <PlazoRevisionCorto {...plazo} />
      </span>
    );
  }
  if (coincideFiltro(p, "hugo") && p.actividadHugo) {
    return <IndicadorHugo actividad={p.actividadHugo} unaLinea className="h-7 rounded-full bg-white px-2 shadow-sm dark:bg-[#1a2234]" />;
  }
  return null;
}
