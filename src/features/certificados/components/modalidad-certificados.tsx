"use client";

import { useState, useTransition, type ReactNode } from "react";
import { CheckCircle2, Compass, Sparkles } from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";
import type { Modalidad } from "@/db/schema";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { confirmarModalidad } from "../actions";

const OPCIONES_MODALIDAD = MODALIDADES.map((m) => ({
  value: m,
  label: MODALIDADES_PROYECTO[m].nombre,
}));

export function ModalidadCertificados({
  proyectoId,
  modalidad,
  registrada,
  activo,
  children,
}: {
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
      <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-3.5 shadow-2xs dark:border-white/10 dark:bg-white/[0.02]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300">
              <Compass size={16} />
            </div>
            <label className="text-sm font-semibold text-slate-800 dark:text-slate-100" htmlFor="modalidad-certificados">
              Modalidad del proyecto
            </label>
            <GlideSelect
              id="modalidad-certificados"
              options={OPCIONES_MODALIDAD}
              placeholder="Elige la modalidad"
              menuWidth={320}
              className="max-w-full"
              disabled={activo || pendiente}
              value={elegida ?? ""}
              onChange={(value) => {
                elegir(MODALIDADES.find((m) => m === value) ?? null);
                mostrarError(null);
              }}
            />
            {elegida && elegida !== registrada && (
              <button
                type="button"
                disabled={activo || pendiente}
                onClick={guardar}
                className="boton-marca cursor-pointer px-4 py-2 text-xs font-semibold transition-transform hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pendiente ? "Guardando…" : cambio ? "Guardar modalidad" : "Confirmar modalidad"}
              </button>
            )}
          </div>

          {!cambio && registrada && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 size={12} />
              Guardada
            </span>
          )}
          {!cambio && !registrada && modalidad && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:border-blue-400/20 dark:bg-blue-500/15 dark:text-blue-300">
              <Sparkles size={12} />
              Sugerida por Hugo
            </span>
          )}
        </div>

        <p role="status" className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {cambio
            ? "Guarda la modalidad para aplicarla al proyecto sin cambiar de etapa."
            : registrada
              ? "Modalidad guardada. Podrás revisarla al pasar a Estructuración."
              : modalidad
                ? "Hugo sugiere esta modalidad según la idea. Puedes usarla para preparar los certificados o confirmarla en el proyecto."
                : null}
        </p>
        {error && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </p>
        )}
      </div>
      {!cambio && children}
    </div>
  );
}
