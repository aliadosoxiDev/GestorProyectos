import { CarpetaFlotante, type ItemCarpeta } from "@/components/ui/carpeta-flotante";
import { COLORES_PROYECTO, colorDe } from "../domain/colores";
import { tituloDe } from "../domain/estados";
import { nombreVisible } from "../domain/identidad";
import { rutaEscritorio } from "../domain/escritorio";
import type { ProyectoResumen } from "../types";
import { IndicadorHugo } from "./indicador-hugo";

/** Cada proyecto como una carpeta de su color. Al abrirla asoman sus documentos más recientes. */
export function CarpetasProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
  return (
    // El relleno de arriba deja sitio a las pastillas de la primera fila.
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] justify-items-center gap-x-4 gap-y-10 pt-16 pb-6">
      {proyectos.map((p) => (
        <li key={p.id}>
          <CarpetaFlotante
            etiqueta={nombreVisible(p)}
            insignia={p.actividadHugo && <IndicadorHugo actividad={p.actividadHugo} tamano="xs" />}
            subetiqueta={
              <>
                <span className="tabular-nums">{p.bpin ? `BPIN ${p.bpin}` : "Sin BPIN"}</span>
                <span>{tituloDe(p.estado)}</span>
                <span>
                  {p.documentos} {p.documentos === 1 ? "documento" : "documentos"}
                </span>
              </>
            }
            href={rutaEscritorio(p.id)}
            items={pastillas(p)}
            colores={COLORES_PROYECTO[colorDe(p)]}
          />
        </li>
      ))}
    </ul>
  );
}

function pastillas(p: ProyectoResumen): ItemCarpeta[] {
  const href = rutaEscritorio(p.id, "expediente");
  const items = p.documentosRecientes.map((nombre, i) => ({ id: `${i}-${nombre}`, etiqueta: nombre, href }));
  const resto = p.documentos - items.length;
  if (resto > 0) items.push({ id: "resto", etiqueta: `${resto} más`, href });
  return items;
}
