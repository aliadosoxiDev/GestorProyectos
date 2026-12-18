"use client";

import { useState, useTransition } from "react";
import { FileSignature, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { agregarCertificado, quitarCertificado, redactarCertificados, rehacerCertificado } from "../actions";
import type { Alcance } from "../domain/catalogo";

const BOTON =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/**
 * Lanza el paquete: Hugo arma el anexo, decide qué documentos van y los
 * redacta, con indicaciones opcionales (el nombre oficial de la MGA, quién
 * firma, qué corregir).
 */
export function RedactarCertificados({ proyectoId, primeraVez, indicacionesPrevias }: { proyectoId: string; primeraVez: boolean; indicacionesPrevias: string | null }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indicaciones, setIndicaciones] = useState(indicacionesPrevias ?? "");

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
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setAbierto((a) => !a)} className="cursor-pointer text-xs text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200">
          {abierto ? "Ocultar indicaciones" : "Indicaciones para Hugo"}
        </button>
        <button type="button" onClick={redactar} disabled={pendiente} className={BOTON}>
          {primeraVez ? <FileSignature size={14} /> : <RotateCcw size={14} />}
          {pendiente ? "Enviando…" : primeraVez ? "Redactar certificados" : "Volver a redactar todo"}
        </button>
      </div>
      {abierto && (
        <textarea
          value={indicaciones}
          onChange={(e) => setIndicaciones(e.target.value)}
          rows={4}
          maxLength={4000}
          placeholder="Por ejemplo: el nombre oficial en la MGA es ... con ID 1897046. El gobernador es ... Usa la matrícula de la matriz de 4 perfiles."
          className={cn(
            "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-2xs outline-none placeholder:text-slate-400",
            "focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:focus:ring-blue-500/20",
          )}
        />
      )}
      {error && <p className="text-right text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

const BOTON_CHICO =
  "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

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
      <button type="button" onClick={() => correr(() => rehacerCertificado({ proyectoId, certificadoId }))} disabled={pendiente} title="Volver a redactar este documento" className={BOTON_CHICO}>
        <RotateCcw size={12} />
        {pendiente ? "Enviando…" : "Rehacer"}
      </button>
      {error && <span className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Quita del paquete un documento que propuso Hugo, o lo devuelve. */
export function QuitarCertificado({ proyectoId, certificadoId, quitar }: { proyectoId: string; certificadoId: string; quitar: boolean }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => correr(() => quitarCertificado({ proyectoId, certificadoId, quitar }))}
        disabled={pendiente}
        title={quitar ? "Quitar del paquete. El Word se queda en el expediente." : "Devolver al paquete"}
        className={quitar ? BOTON_CHICO : "inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-60 dark:text-slate-300 dark:hover:text-white"}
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
export function AgregarCertificado({ proyectoId, tipo, alcance, opciones }: { proyectoId: string; tipo: string; alcance: Alcance; opciones: readonly string[] | null }) {
  const { pendiente, error, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [ambito, setAmbito] = useState("");
  if (opciones && opciones.length === 0) return null;

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
        <Plus size={12} />
        Agregar
      </button>
    );
  }

  const campo = "rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-blue-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-100";
  return (
    <form
      className="flex flex-wrap items-center justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => agregarCertificado({ proyectoId, tipo, ambito }), () => {
          setAbierto(false);
          setAmbito("");
        });
      }}
    >
      {opciones ? (
        <select value={ambito} onChange={(e) => setAmbito(e.target.value)} className={campo} required>
          <option value="">Elige el municipio</option>
          {opciones.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      ) : (
        <input value={ambito} onChange={(e) => setAmbito(e.target.value)} placeholder={PISTA[alcance]} maxLength={160} required className={cn(campo, "w-64")} />
      )}
      <button type="submit" disabled={pendiente || ambito.trim().length < 2} className={BOTON_CHICO}>
        {pendiente ? "Enviando…" : "Agregar y redactar"}
      </button>
      <button type="button" onClick={() => setAbierto(false)} className="cursor-pointer text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400">
        Cancelar
      </button>
      {error && <span className="w-full text-right text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </form>
  );
}
