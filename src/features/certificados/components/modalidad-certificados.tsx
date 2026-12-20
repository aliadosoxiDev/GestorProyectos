"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { Modalidad } from "@/db/schema";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { confirmarModalidad } from "../actions";

export function ModalidadCertificados({ proyectoId, modalidad, registrada, activo, children }: {
  proyectoId: string;
  modalidad: Modalidad | null;
  registrada: Modalidad | null;
  activo: boolean;
  children: ReactNode;
}) {
  const [elegida, elegir] = useState(modalidad);
  const [error, mostrarError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const cambio = elegida !== modalidad;

  function guardar() {
    if (!elegida) return;
    mostrarError(null);
    iniciar(async () => {
      try {
        mostrarError(await confirmarModalidad({ proyectoId, modalidad: elegida, anterior: registrada }));
      } catch {
        mostrarError("No se pudo guardar la modalidad. Intenta de nuevo.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="font-medium" htmlFor="modalidad-certificados">Modalidad del proyecto</label>
          <select
            id="modalidad-certificados"
            className="max-w-full rounded-xl border border-border bg-background px-3 py-2"
            disabled={activo || pendiente}
            value={elegida ?? ""}
            onChange={(e) => {
              elegir(MODALIDADES.find(m => m === e.target.value) ?? null);
              mostrarError(null);
            }}
          >
            {!modalidad && <option value="">Elige la modalidad</option>}
            {MODALIDADES.map(m => <option key={m} value={m}>{MODALIDADES_PROYECTO[m].nombre}</option>)}
          </select>
          {elegida && elegida !== registrada && (
            <button type="button" disabled={activo || pendiente} onClick={guardar}
              className="cursor-pointer rounded-full bg-blue-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
              {pendiente ? "Guardando…" : cambio ? "Guardar modalidad" : "Confirmar modalidad"}
            </button>
          )}
        </div>
        <p role="status" className="text-xs text-muted-foreground">
          {cambio ? "Guarda la modalidad para aplicarla al proyecto sin cambiar de etapa."
            : registrada ? "Modalidad guardada. Podrás revisarla al pasar a Estructuración."
            : modalidad ? "Hugo sugiere esta modalidad según la idea. Puedes usarla para preparar los certificados o confirmarla en el proyecto."
            : null}
        </p>
        {error && <p role="alert" className="text-red-600">{error}</p>}
      </div>
      {!cambio && children}
    </div>
  );
}
