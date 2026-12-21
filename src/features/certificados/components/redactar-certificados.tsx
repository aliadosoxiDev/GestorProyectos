"use client";

import { useState, useTransition } from "react";
import { FileSignature, MessageSquareText, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";
import { cn } from "@/lib/utils";
import { agregarCertificado, quitarCertificado, redactarCertificados, rehacerCertificado } from "../actions";
import type { Alcance } from "../domain/catalogo";

const BOTON_SECUNDARIO =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

const BOTON_PRIMARIO =
  "boton-marca inline-flex cursor-pointer items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-transform hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Prepara la propuesta y el anexo con las indicaciones del equipo.
 */
export function RedactarCertificados({
  proyectoId,
  primeraVez,
  indicacionesPrevias,
}: {
  proyectoId: string;
  primeraVez: boolean;
  indicacionesPrevias: string | null;
}) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indicaciones, setIndicaciones] = useState(indicacionesPrevias ?? "");
  const tieneIndicaciones = indicaciones.trim().length > 0;

  const redactar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await redactarCertificados({ proyectoId, indicaciones: indicaciones.trim() || undefined });
        setAbierto(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="w-full space-y-2.5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors",
            abierto || tieneIndicaciones
              ? "border-blue-200 bg-blue-50/80 text-blue-700 hover:bg-blue-100/70 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300"
              : "border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10",
          )}
        >
          <MessageSquareText size={13} />
          {abierto ? "Ocultar indicaciones" : "Indicaciones para Hugo"}
          {tieneIndicaciones && !abierto && <span className="size-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />}
        </button>
        <button
          type="button"
          onClick={redactar}
          disabled={pendiente}
          className={primeraVez ? BOTON_PRIMARIO : BOTON_SECUNDARIO}
        >
          {primeraVez ? <FileSignature size={14} /> : <RotateCcw size={13} />}
          {pendiente ? "Enviando…" : primeraVez ? "Preparar propuesta" : "Preparar nueva propuesta"}
        </button>
      </div>
      {abierto && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            Indicaciones adicionales antes de preparar la propuesta
          </p>
          <textarea
            value={indicaciones}
            onChange={(e) => setIndicaciones(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Por ejemplo: el nombre oficial en la MGA es ... con ID 1897046. El gobernador es ... Usa la matrícula de la matriz de 4 perfiles."
            className={cn(
              "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-2xs outline-none placeholder:text-slate-400",
              "focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:ring-blue-500/20",
            )}
          />
        </div>
      )}
      {error && <p className="text-right text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

const BOTON_CHICO =
  "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/** Corre una acción y guarda su error para mostrarlo junto al botón. */
function useAccion() {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const correr = (accion: () => Promise<void>, despues?: () => void) => {
    setError(null);
    iniciar(async () => {
      try {
        await accion();
        despues?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo. Intenta de nuevo.");
      }
    });
  };
  return { pendiente, error, correr };
}

/** Vuelve a redactar un documento del paquete con las indicaciones que ya tenía. */
export function RehacerCertificado({ proyectoId, certificadoId }: { proyectoId: string; certificadoId: string }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => correr(() => rehacerCertificado({ proyectoId, certificadoId }))}
        disabled={pendiente}
        title="Volver a redactar este documento"
        className={BOTON_CHICO}
      >
        <RotateCcw size={12} />
        {pendiente ? "Enviando…" : "Rehacer"}
      </button>
      {error && <span className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Quita del paquete un documento que propuso Hugo, o lo devuelve. */
export function QuitarCertificado({
  proyectoId,
  certificadoId,
  quitar,
}: {
  proyectoId: string;
  certificadoId: string;
  quitar: boolean;
}) {
  const { pendiente, error, correr } = useAccion();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => correr(() => quitarCertificado({ proyectoId, certificadoId, quitar }))}
        disabled={pendiente}
        title={quitar ? "Quitar del paquete. El Word se queda en el expediente." : "Devolver al paquete"}
        className={
          quitar
            ? BOTON_CHICO
            : "inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
        }
      >
        {quitar ? <X size={12} /> : <Undo2 size={12} />}
        {pendiente ? "…" : quitar ? "Quitar" : "Devolver"}
      </button>
      {error && <span className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}

const PISTA: Record<Alcance, string> = {
  proyecto: "",
  secretaria: "Secretaría de Educación Departamental de Risaralda",
  municipio: "Municipio",
  grupo: "Computadores y muebles de carga",
};

/**
 * Agrega un documento al paquete y Hugo lo redacta: un municipio de la ficha
 * para los de alcance municipal, o el nombre de la secretaría o del grupo.
 */
export function AgregarCertificado({
  proyectoId,
  tipo,
  alcance,
  opciones,
}: {
  proyectoId: string;
  tipo: string;
  alcance: Alcance;
  opciones: readonly string[] | null;
}) {
  const { pendiente, error, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [ambito, setAmbito] = useState("");
  if (opciones && opciones.length === 0) return null;

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
      >
        <Plus size={12} />
        Agregar
      </button>
    );
  }

  const campo =
    "rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-500/15 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100";
  return (
    <form
      className="flex flex-wrap items-center justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(
          () => agregarCertificado({ proyectoId, tipo, ambito }),
          () => {
            setAbierto(false);
            setAmbito("");
          },
        );
      }}
    >
      {opciones ? (
        <GlideSelect
          ariaLabel="Elige el municipio"
          size="sm"
          align="right"
          menuWidth={220}
          searchable
          placeholder="Elige el municipio"
          options={opciones}
          value={ambito}
          onChange={setAmbito}
        />
      ) : (
        <input
          value={ambito}
          onChange={(e) => setAmbito(e.target.value)}
          placeholder={PISTA[alcance]}
          maxLength={160}
          required
          className={cn(campo, "w-64 max-w-full")}
        />
      )}
      <button type="submit" disabled={pendiente || ambito.trim().length < 2} className={BOTON_CHICO}>
        {pendiente ? "Enviando…" : "Agregar y redactar"}
      </button>
      <button
        type="button"
        onClick={() => setAbierto(false)}
        className="cursor-pointer text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
      >
        Cancelar
      </button>
      {error && <span className="w-full text-right text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </form>
  );
}
