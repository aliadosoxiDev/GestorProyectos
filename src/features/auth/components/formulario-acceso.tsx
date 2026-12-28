"use client";

import { Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";
import type { EstadoAcceso } from "../types";

export type Campo = {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
  placeholder?: string;
};

type Props = {
  accion: (prev: EstadoAcceso, formData: FormData) => Promise<EstadoAcceso>;
  campos: readonly Campo[];
  boton: string;
  enviando: string;
  /** Campos ocultos que viajan con el formulario. */
  children?: React.ReactNode;
};

/** Formulario de acceso: campos, errores por campo y mensaje general. */
export function FormularioAcceso({ accion, campos, boton, enviando, children }: Props) {
  const [estado, despachar, pendiente] = useActionState(accion, null);
  const [visibles, setVisibles] = useState<Record<string, boolean>>({});

  if (estado?.exito) {
    return (
      <p className="rounded-xl bg-green-50 px-3.5 py-2.5 text-sm text-green-800 dark:border dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
        {estado.exito}
      </p>
    );
  }

  return (
    <form action={despachar} className="space-y-3.5">
      {children}
      {campos.map((c) => {
        const esClave = c.type === "password";
        const mostrar = esClave && visibles[c.name];
        return (
          <div key={c.name} className="space-y-1.5">
            <label htmlFor={c.name} className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {c.label}
            </label>
            <div className="relative">
              <input
                id={c.name}
                name={c.name}
                type={mostrar ? "text" : c.type}
                autoComplete={c.autoComplete}
                placeholder={c.placeholder}
                required
                className={`h-10.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 transition-colors outline-none placeholder:text-slate-400 focus:border-azul-marca focus:bg-white focus:ring-3 focus:ring-azul-marca/15 dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-celeste-marca dark:focus:bg-white/[0.06] dark:focus:ring-celeste-marca/20 ${esClave ? "pr-10" : ""}`}
              />
              {esClave && (
                <button
                  type="button"
                  onClick={() => setVisibles((prev) => ({ ...prev, [c.name]: !prev[c.name] }))}
                  aria-label={mostrar ? "Ocultar contraseña" : "Mostrar contraseña"}
                  className="absolute inset-y-0 right-1.5 my-auto flex size-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
                >
                  {mostrar ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              )}
            </div>
            {estado?.errores?.[c.name]?.map((e) => (
              <p key={e} className="text-xs text-red-600 dark:text-red-400">
                {e}
              </p>
            ))}
          </div>
        );
      })}
      {estado?.mensaje && (
        <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
          {estado.mensaje}
        </p>
      )}
      <button
        disabled={pendiente}
        className="mt-1 flex h-11 w-full items-center justify-center rounded-xl bg-noche px-4 text-sm font-semibold text-white transition-colors hover:bg-noche/90 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
      >
        {pendiente ? enviando : boton}
      </button>
    </form>
  );
}
