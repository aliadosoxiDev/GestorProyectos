"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";
import type { Modalidad } from "@/db/schema";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { confirmarModalidad } from "../actions";

const OPCIONES_MODALIDAD = MODALIDADES.map((m) => ({
  value: m,
  label: MODALIDADES_PROYECTO[m].nombre,
}));

const ENLACE =
  "cursor-pointer text-xs font-semibold text-blue-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-blue-300";
const ENLACE_SUAVE =
  "cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-200";

/** La modalidad en una línea: se confirma o se cambia sin quitarle el sitio a los certificados. */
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
  const [editando, editar] = useState(false);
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

  const bloqueado = activo || pendiente;
  const eligiendo = editando || !modalidad;

  return (
    <div className="space-y-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        {eligiendo ? (
          <>
            <label className="text-slate-500 dark:text-slate-400" htmlFor="modalidad-certificados">
              Modalidad
            </label>
            <GlideSelect
              id="modalidad-certificados"
              options={OPCIONES_MODALIDAD}
              placeholder="Elige la modalidad"
              menuWidth={320}
              className="max-w-full"
              disabled={bloqueado}
              value={elegida ?? ""}
              onChange={(value) => {
                elegir(MODALIDADES.find((m) => m === value) ?? null);
                mostrarError(null);
              }}
            />
            {cambio && (
              <button type="button" disabled={bloqueado} onClick={guardar} className={ENLACE}>
                {pendiente ? "Guardando…" : "Guardar"}
              </button>
            )}
            {modalidad && (
              <button
                type="button"
                disabled={pendiente}
                onClick={() => {
                  elegir(modalidad);
                  editar(false);
                  mostrarError(null);
                }}
                className={ENLACE_SUAVE}
              >
                Cancelar
              </button>
            )}
          </>
        ) : (
          <>
            <p className="min-w-0 break-words text-slate-500 dark:text-slate-400">
              Modalidad{" "}
              <span className="font-medium text-slate-800 dark:text-slate-100">{MODALIDADES_PROYECTO[modalidad].nombre}</span>
            </p>
            {!registrada && (
              <>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Sparkles size={12} className="text-blue-600 dark:text-blue-400" />
                  Sugerida por Hugo
                </span>
                <button type="button" disabled={bloqueado} onClick={guardar} className={ENLACE}>
                  {pendiente ? "Guardando…" : "Confirmar"}
                </button>
              </>
            )}
            <button type="button" disabled={bloqueado} onClick={() => editar(true)} className={ENLACE_SUAVE}>
              Cambiar
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
      {!cambio && children}
    </div>
  );
}
