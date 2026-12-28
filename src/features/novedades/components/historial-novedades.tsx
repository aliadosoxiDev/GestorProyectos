import type { ProyectoReciente } from "@/features/proyectos/data/listar-proyectos-recientes";
import { formatoDiaCorto } from "@/lib/formato";
import { resumirCambios, type Publicacion } from "../domain/publicaciones";
import { CambioDestacado } from "./cambio-destacado";
import { CambioPlegado } from "./cambio-plegado";

/** Todas las publicaciones, cada una con el mismo orden de lectura que el aviso. */
export function HistorialNovedades({ publicaciones, proyectos }: { publicaciones: readonly Publicacion[]; proyectos: readonly ProyectoReciente[] }) {
  return (
    <div className="space-y-8">
      {publicaciones.map((p) => {
        const dia = new Date(p.fecha);
        const { destacados, otros } = resumirCambios([p]);
        const titulo = `publicacion-${p.numero}`;
        return (
          <section key={p.numero} aria-labelledby={titulo} className="space-y-3">
            <h2 id={titulo} className="text-sm font-medium text-foreground">
              <time dateTime={p.fecha}>{`${formatoDiaCorto(dia)} ${dia.getUTCFullYear()}`}</time>
            </h2>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-xs sm:px-5 dark:border-white/10 dark:bg-[#121824]">
              <ul className="space-y-4">
                {destacados.map((c) => (
                  <CambioDestacado key={c.titulo} cambio={c} proyectos={proyectos} />
                ))}
              </ul>
              {otros.length > 0 && (
                <div className="mt-4 border-t border-border pt-3">
                  <h3 className="mb-1 text-xs font-medium text-muted-foreground">También cambió</h3>
                  <ul>
                    {otros.map((c) => (
                      <CambioPlegado key={c.titulo} cambio={c} proyectos={proyectos} />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
