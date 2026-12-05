"use client";

import { X } from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";

/**
 * Elige varios municipios del departamento: un proyecto puede cubrir, por
 * ejemplo, los 12 municipios no certificados de Risaralda. La lista se filtra
 * escribiendo, y "Todos" y "Ninguno" ahorran clics. Lo elegido queda debajo
 * como fichas que se quitan una a una.
 */
export function SelectorMunicipios({
  id,
  opciones,
  valor,
  onCambio,
  deshabilitado,
  placeholder,
  errores,
}: {
  id: string;
  opciones: readonly string[];
  valor: readonly string[];
  onCambio: (municipios: string[]) => void;
  deshabilitado?: boolean;
  placeholder: string;
  errores?: string[];
}) {
  return (
    <div className="space-y-2">
      <GlideSelect
        id={id}
        multiple
        fullWidth
        searchable
        searchPlaceholder="Buscar municipio"
        options={opciones}
        value={valor}
        onChange={onCambio}
        placeholder={placeholder}
        disabled={deshabilitado}
        ariaInvalid={errores ? true : undefined}
        formatSummary={(elegidos, total) =>
          elegidos.length === 0
            ? placeholder
            : elegidos.length === 1
              ? elegidos[0].label
              : elegidos.length === total
                ? `Todos los municipios (${elegidos.length})`
                : `${elegidos.length} municipios`
        }
      />
      {valor.length > 1 && valor.length < opciones.length && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Municipios elegidos">
          {valor.map((m) => (
            <li key={m} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pr-1 pl-2.5 text-xs text-slate-700 dark:bg-white/10 dark:text-slate-200">
              {m}
              <button
                type="button"
                onClick={() => onCambio(valor.filter((item) => item !== m))}
                aria-label={`Quitar ${m}`}
                className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/15 dark:hover:text-slate-100"
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">
          {e}
        </p>
      ))}
    </div>
  );
}
