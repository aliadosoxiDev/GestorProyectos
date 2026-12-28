import { BugOffIcon, SparklesIcon, TrendingUpIcon, type LucideIcon } from "lucide-react";
import { formatoDiaCorto } from "@/lib/formato";
import type { Publicacion, TipoCambio } from "../domain/publicaciones";

const TIPOS: Record<TipoCambio, { nombre: string; Icono: LucideIcon; color: string }> = {
  nuevo: { nombre: "Nuevo", Icono: SparklesIcon, color: "text-blue-600 dark:text-azul-claro-marca" },
  mejora: { nombre: "Mejora", Icono: TrendingUpIcon, color: "text-emerald-600 dark:text-emerald-400" },
  arreglo: { nombre: "Arreglo", Icono: BugOffIcon, color: "text-amber-700 dark:text-amber-300" },
};

/** Publicaciones con sus cambios. La usan el aviso al entrar y la página del historial. */
export function ListaNovedades({ publicaciones }: { publicaciones: readonly Publicacion[] }) {
  return (
    <div className="space-y-8">
      {publicaciones.map((p) => {
        const dia = new Date(p.fecha);
        return (
          <section key={p.numero} className="space-y-4">
            <h2 className="text-xs font-medium text-muted-foreground">
              <time dateTime={p.fecha}>{`${formatoDiaCorto(dia)} ${dia.getUTCFullYear()}`}</time>
            </h2>
            <ul className="space-y-4">
              {p.cambios.map((c) => {
                const { nombre, Icono, color } = TIPOS[c.tipo];
                return (
                  <li key={c.titulo} className="flex items-start gap-3">
                    <Icono aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${color}`} />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <h3 className="text-sm font-medium text-foreground">{c.titulo}</h3>
                        <span className={`text-xs ${color}`}>{nombre}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">{c.texto}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
