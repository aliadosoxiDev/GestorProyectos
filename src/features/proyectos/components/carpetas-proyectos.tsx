import { CarpetaFlotante } from "@/components/ui/carpeta-flotante";
import { accesosDeCarpeta } from "../domain/accesos-carpeta";
import { COLORES_PROYECTO, colorDe } from "../domain/colores";
import { tituloDe } from "../domain/estados";
import { nombreVisible, textoCodigo } from "../domain/identidad";
import { rutaEscritorio } from "../domain/escritorio";
import type { ProyectoResumen } from "../types";
import { IndicadorHugo } from "./indicador-hugo";

/** Cada proyecto como una carpeta de su color. Al abrirla asoma lo que espera al equipo y a dónde entrar según su etapa. */
export function CarpetasProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
  return (
    // El relleno de arriba y la separación entre filas son el alto de las pastillas abiertas (dos filas):
    // sin ese sitio taparían el selector de vista o las carpetas de encima.
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] justify-items-center gap-x-4 gap-y-20 pt-20 pb-6">
      {proyectos.map((p) => (
        <li key={p.id}>
          <CarpetaFlotante
            etiqueta={nombreVisible(p)}
            insignia={p.actividadHugo && <IndicadorHugo actividad={p.actividadHugo} tamano="xs" />}
            subetiqueta={
              <>
                <span className="tabular-nums">{textoCodigo(p)}</span>
                <span>{tituloDe(p.estado)}</span>
                <span>
                  {p.documentos} {p.documentos === 1 ? "documento" : "documentos"}
                </span>
              </>
            }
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
