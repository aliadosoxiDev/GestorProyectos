"use client";

import { useActionState } from "react";
import { crearProyecto } from "@/features/proyectos/actions";

const CAMPOS = [
  { name: "nombre", label: "Nombre del proyecto", required: true },
  { name: "entidad", label: "Entidad territorial", required: true, placeholder: "Gobernación de Risaralda" },
  { name: "departamento", label: "Departamento" },
  { name: "municipio", label: "Municipio" },
] as const;

export function FormularioProyecto() {
  const [estado, accion, pendiente] = useActionState(crearProyecto, null);

  return (
    <form action={accion} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
      {CAMPOS.map((c) => (
        <div key={c.name} className="space-y-1">
          <label htmlFor={c.name} className="text-sm font-medium">
            {c.label}
          </label>
          <input
            id={c.name}
            name={c.name}
            required={"required" in c && c.required}
            placeholder={"placeholder" in c ? c.placeholder : undefined}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          {estado?.errores?.[c.name]?.map((e) => (
            <p key={e} className="text-sm text-red-600">{e}</p>
          ))}
        </div>
      ))}
      <div className="space-y-1">
        <label htmlFor="descripcion" className="text-sm font-medium">Descripción</label>
        <textarea id="descripcion" name="descripcion" rows={4} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
      </div>
      <p className="text-sm text-slate-500">Modalidad: Obras por Impuestos para la Reconstrucción</p>
      <button disabled={pendiente} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
        {pendiente ? "Creando…" : "Crear proyecto"}
      </button>
    </form>
  );
}
