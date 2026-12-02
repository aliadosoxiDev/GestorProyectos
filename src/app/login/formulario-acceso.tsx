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
    return <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{estado.exito}</p>;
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
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {estado?.errores?.[c.name]?.map((e) => (
            <p key={e} className="text-sm text-red-600">
              {e}
            </p>
          ))}
        </div>
      ))}
      {estado?.mensaje && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{estado.mensaje}</p>}
      <button
        disabled={pendiente}
        className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
      >
        {pendiente ? enviando : boton}
      </button>
    </form>
  );
}
