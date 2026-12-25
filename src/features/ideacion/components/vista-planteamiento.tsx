import { ArrowDown, ArrowRight, PackageCheck } from "lucide-react";
import type { PerfilIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { fraseDeLaFuente, quitarCitas } from "../domain/citas";
import type { CampoEditable } from "../domain/edicion";
import { textoRangoCosto } from "../domain/rango-costo";
import { PastillasDeFuenteLibre, TextoConCitas } from "./cita-fuente";
import { CampoVivo } from "./edicion-en-vivo";
import { formatoNumero, TARJETA_INTERNA } from "./estilos-perfil";

export function VistaPlanteamiento({ perfil }: { perfil: PerfilIdea }) {
  const textoFuentePoblacion = perfil.poblacion.fuente
    ? quitarCitas(perfil.poblacion.fuente.replace(/,?\s*https?:\/\/[^\s)]+/gi, "").trim())
    : "";

  return (
    <div className="space-y-5">
      {/* Transformación Problema -> Objetivo */}
      <div className="grid items-stretch gap-2.5 md:grid-cols-[1fr_auto_1fr]">
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/45 p-4 dark:border-amber-500/20 dark:bg-amber-950/15">
          <h4 className="text-xs font-semibold tracking-wide text-amber-800 uppercase dark:text-amber-300">Problema central</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="problema"><TextoConCitas texto={perfil.problema} /></CampoVivo>
          </p>
        </div>

        <div className="flex items-center justify-center text-slate-400 dark:text-slate-500" aria-hidden="true">
          <span className="grid size-7 place-items-center rounded-full border border-slate-200 bg-white dark:border-white/10 dark:bg-[#121824]">
            <ArrowRight size={14} className="hidden md:block" />
            <ArrowDown size={14} className="md:hidden" />
          </span>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/15">
          <h4 className="text-xs font-semibold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">Objetivo general</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="objetivoGeneral"><TextoConCitas texto={perfil.objetivoGeneral} /></CampoVivo>
          </p>
        </div>
      </div>

      {/* Causas y Efectos */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Causas</h4>
          <ListaPuntos campo="causas" items={perfil.causas} vacio="Sin causas registradas." />
        </div>
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Efectos</h4>
          <ListaPuntos campo="efectos" items={perfil.efectos} vacio="Sin efectos registrados." />
        </div>
      </div>

      {/* Objetivos específicos y Alternativa */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Objetivos específicos</h4>
          <ListaNumerada campo="objetivosEspecificos" items={perfil.objetivosEspecificos} vacio="Sin objetivos específicos." />
        </div>
        <div className={cn(TARJETA_INTERNA, "space-y-3")}>
          <div>
            <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Alternativa propuesta</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              <CampoVivo campo="alternativa"><TextoConCitas texto={perfil.alternativa.descripcion} /></CampoVivo>
            </p>
          </div>
          {perfil.alternativa.productos.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-200/70 pt-3 dark:border-white/10">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Productos y entregables</p>
              <ul className="space-y-1.5">
                {perfil.alternativa.productos.map((producto, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-200">
                    <PackageCheck size={15} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>
                      <CampoVivo campo="productos" indice={i + 1}><TextoConCitas texto={producto} /></CampoVivo>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Población detallada y base de costo */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Población beneficiaria</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="poblacion"><TextoConCitas texto={perfil.poblacion.descripcion} /></CampoVivo>
          </p>
          {perfil.poblacion.cantidad !== null && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {formatoNumero.format(perfil.poblacion.cantidad)} personas
                {textoFuentePoblacion ? `, según ${textoFuentePoblacion}` : ""}
              </span>
              <PastillasDeFuenteLibre texto={perfil.poblacion.fuente ? fraseDeLaFuente(perfil.poblacion.fuente, perfil.fuentes) : perfil.poblacion.descripcion} />
            </div>
          )}
        </div>

        {perfil.costoEstimado && (
          <div className={TARJETA_INTERNA}>
            <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Base del costo estimado</h4>
            <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">{textoRangoCosto(perfil.costoEstimado.rango)}</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <TextoConCitas texto={perfil.costoEstimado.base} />
            </p>
          </div>
        )}
      </div>

      {perfil.vinculoEmergencia && (
        <div className="rounded-xl border border-violet-200/80 bg-violet-50/45 p-4 dark:border-violet-500/20 dark:bg-violet-950/20">
          <h4 className="text-xs font-semibold tracking-wide text-violet-800 uppercase dark:text-violet-300">Vínculo con la emergencia</h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            <CampoVivo campo="vinculoEmergencia"><TextoConCitas texto={perfil.vinculoEmergencia} /></CampoVivo>
          </p>
        </div>
      )}

      {perfil.alineacion.length > 0 && (
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Alineación con planes</h4>
          <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {perfil.alineacion.map((a, i) => (
              <li key={i} className="rounded-lg border border-slate-200/70 bg-white p-3 text-sm dark:border-white/10 dark:bg-[#121824]">
                <p className="font-medium text-slate-900 dark:text-slate-100">{quitarCitas(a.instrumento)}</p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  <TextoConCitas texto={a.como} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ListaNumerada({ campo, items, vacio }: { campo: CampoEditable; items: string[]; vacio: string }) {
  if (items.length === 0) return <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{vacio}</p>;
  return (
    <ol className="mt-2 space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
            {i + 1}
          </span>
          <span>
            <CampoVivo campo={campo} indice={i + 1}><TextoConCitas texto={item} /></CampoVivo>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Causas y efectos van sin número: se conectan por el problema central, no uno a uno. */
function ListaPuntos({ campo, items, vacio }: { campo: CampoEditable; items: string[]; vacio: string }) {
  if (items.length === 0) return <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{vacio}</p>;
  return (
    <ul className="mt-2 space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
          <span>
            <CampoVivo campo={campo} indice={i + 1}><TextoConCitas texto={item} /></CampoVivo>
          </span>
        </li>
      ))}
    </ul>
  );
}
