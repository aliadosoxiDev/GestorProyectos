"use client";

import { useActionState } from "react";
import type { EstadoAcceso } from "./actions";

export type Campo = {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
};

type Props = {
  accion: (prev: EstadoAcceso, formData: FormData) => Promise<EstadoAcceso>;
  campos: readonly Campo[];
  boton: string;
  enviando: string;
};

/** Formulario de acceso: campos, errores por campo y mensaje general. */
export function FormularioAcceso({ accion, campos, boton, enviando }: Props) {
  const [estado, despachar, pendiente] = useActionState(accion, null);

  if (estado?.exito) {
    return (
      <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800 dark:border dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
        {estado.exito}
      </p>
    );
  }

  return (
    <form action={despachar} className="space-y-4">
      {campos.map((c) => (
        <div key={c.name} className="space-y-1">
          <label htmlFor={c.name} className="text-sm font-medium">
            {c.label}
          </label>
          <input
            id={c.name}
            name={c.name}
            type={c.type}
            autoComplete={c.autoComplete}
            required
            className="w-full rounded-md border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:border-white/15 dark:bg-input/30"
          />
          {estado?.errores?.[c.name]?.map((e) => (
            <p key={e} className="text-sm text-red-600 dark:text-red-400">
              {e}
            </p>
          ))}
        </div>
      ))}
      {estado?.mensaje && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
          {estado.mensaje}
        </p>
      )}
      <button
        disabled={pendiente}
        className="boton-marca w-full px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {pendiente ? enviando : boton}
      </button>
    </form>
  );
}
