import { useState } from "react";
import { Check, CheckCircle2, Copy, Plus } from "lucide-react";
import { motion } from "motion/react";
import type { PerfilIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import { TARJETA_INTERNA } from "./estilos-perfil";

export function VistaPendientes({
  soportes,
  vacios,
  onPedirAjusteDeDato,
}: {
  soportes: PerfilIdea["soportes"];
  vacios: string[];
  onPedirAjusteDeDato?: (texto: string) => void;
}) {
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [copiado, setCopiado] = useState(false);

  const total = soportes.length + vacios.length;
  const revisados = Object.values(marcados).filter(Boolean).length;
  const porcentaje = total > 0 ? Math.round((revisados / total) * 100) : 0;

  const alternar = (clave: string) => {
    setMarcados((prev) => ({ ...prev, [clave]: !prev[clave] }));
  };

  const copiarLista = async () => {
    const lineas = [
      ...(soportes.length > 0 ? ["Soportes por conseguir:", ...soportes.map((s) => `- ${s.documento} (Expide: ${s.expide})`)] : []),
      ...(vacios.length > 0 ? ["Datos por confirmar:", ...vacios.map((v) => `- ${v}`)] : []),
    ];
    try {
      await navigator.clipboard.writeText(lineas.join("\n"));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      // Sin permiso de portapapeles no se interrumpe la lectura.
    }
  };

  if (total === 0) {
    return (
      <div className={cn(TARJETA_INTERNA, "flex items-center gap-2.5 text-sm text-emerald-700 dark:text-emerald-300")}>
        <CheckCircle2 size={16} />
        <span>No hay soportes ni datos pendientes identificados en esta propuesta.</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200">Lista de verificación personal</span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">
              {revisados} de {total} marcados
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
            <motion.div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
              initial={false}
              animate={{ width: `${porcentaje}%` }}
              transition={{ type: "spring", stiffness: 260, damping: 28 }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={copiarLista}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
        >
          {copiado ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
          {copiado ? "Copiado" : "Copiar lista"}
        </button>
      </div>

      {soportes.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Soportes por conseguir</h4>
          <ul className="space-y-2">
            {soportes.map((s, i) => {
              const clave = `soporte-${i}`;
              const listo = Boolean(marcados[clave]);
              return (
                <li key={clave}>
                  <button
                    type="button"
                    onClick={() => alternar(clave)}
                    className={cn(
                      "flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                      listo
                        ? "border-emerald-200/70 bg-emerald-50/40 opacity-75 dark:border-emerald-500/20 dark:bg-emerald-950/15"
                        : "border-slate-200/80 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-white/20",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                        listo
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 bg-white dark:border-white/20 dark:bg-transparent",
                      )}
                    >
                      {listo && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className={cn("block font-medium text-slate-900 dark:text-slate-100", listo && "line-through")}>
                        {s.documento}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        Lo expide {s.expide}. {s.motivo}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {vacios.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Datos por confirmar</h4>
          <ul className="space-y-2">
            {vacios.map((vacio, i) => {
              const clave = `vacio-${i}`;
              const listo = Boolean(marcados[clave]);
              return (
                <li
                  key={clave}
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-all",
                    listo
                      ? "border-emerald-200/70 bg-emerald-50/40 opacity-75 dark:border-emerald-500/20 dark:bg-emerald-950/15"
                      : "border-slate-200/80 bg-white dark:border-white/10 dark:bg-white/[0.02]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => alternar(clave)}
                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                        listo
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-300 bg-white dark:border-white/20 dark:bg-transparent",
                      )}
                    >
                      {listo && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className={cn("text-sm text-slate-800 dark:text-slate-200", listo && "line-through")}>{vacio}</span>
                  </button>
                  {onPedirAjusteDeDato && (
                    <button
                      type="button"
                      onClick={() => onPedirAjusteDeDato(`Confirmar o aclarar este punto: ${vacio}`)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
                    >
                      <Plus size={12} />
                      Ajustar
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
