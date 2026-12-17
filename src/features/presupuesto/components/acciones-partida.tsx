"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { cn } from "@/lib/utils";
import { editarPresupuesto } from "../actions";
import type { EdicionCifra } from "../domain/edicion";
import { pesos } from "@/features/presupuesto/domain/pesos";

/** Manda un cambio al servidor y guarda el error si falla. */
function useCambio(proyectoId: string) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const enviar = (edicion: EdicionCifra, alTerminar?: () => void) => {
    setError(null);
    iniciar(async () => {
      try {
        await editarPresupuesto({ proyectoId, edicion });
        alTerminar?.();
      } catch {
        setError("No se pudo guardar");
      }
    });
  };
  return { pendiente, error, enviar };
}

/** El IVA de un ítem: clic para quitarlo o ponerlo. */
export function CeldaIva({ proyectoId, partidaId, aplicaIva, iva }: { proyectoId: string; partidaId: string; aplicaIva: boolean; iva: number }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pendiente}
        onClick={() => enviar({ campo: "partida_iva", partidaId, aplicaIva: !aplicaIva })}
        title={aplicaIva ? "Paga IVA del 19 %. Clic si el ítem no lo paga" : "No paga IVA. Clic si el ítem lo paga"}
        className="rounded-md px-1.5 py-0.5 text-right tabular-nums text-slate-500 transition-colors hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
      >
        {pendiente ? <Loader2 size={13} className="animate-spin" /> : aplicaIva ? pesos(iva) : "No aplica"}
      </button>
      {error && <span className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Quitar un ítem, con una segunda confirmación en la misma fila. */
export function QuitarPartida({ proyectoId, partidaId, concepto }: { proyectoId: string; partidaId: string; concepto: string }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  const [confirmando, setConfirmando] = useState(false);

  if (pendiente) return <Loader2 size={13} className="animate-spin text-slate-400" />;
  if (confirmando) {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs">
        <button
          type="button"
          onClick={() => enviar({ campo: "quitar_partida", partidaId })}
          className="rounded-md bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-700"
        >
          Quitar
        </button>
        <button type="button" onClick={() => setConfirmando(false)} className="rounded-md px-2 py-0.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">
          No
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        aria-label={`Quitar ${concepto}`}
        title="Quitar el ítem. Hugo no lo vuelve a proponer"
        className="rounded-md p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
      >
        <Trash2 size={13} />
      </button>
      {error && <span className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </span>
  );
}

const CAMPO =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-white/15 dark:bg-[#121824] dark:focus:ring-blue-500/25";

/** Un ítem nuevo en un componente: concepto y unidad. Las cifras se llenan después en la tabla. */
export function AgregarPartida({ proyectoId, componenteId }: { proyectoId: string; componenteId: string }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  const [abierto, setAbierto] = useState(false);
  const [concepto, setConcepto] = useState("");
  const [unidad, setUnidad] = useState("Unidad");

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!concepto.trim() || !unidad.trim()) return;
    enviar({ campo: "agregar_partida", componenteId, concepto: concepto.trim(), unidad: unidad.trim() }, () => {
      setConcepto("");
      setAbierto(false);
    });
  };

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={cn(BOTON_AGENTE.secundario, "py-1")}>
        <Plus size={13} />
        Agregar ítem
      </button>
    );
  }
  return (
    <form onSubmit={guardar} className="flex flex-wrap items-center gap-2">
      <input autoFocus value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="Ítem" aria-label="Nombre del ítem" maxLength={300} className={cn(CAMPO, "min-w-0 flex-1")} />
      <input value={unidad} onChange={(e) => setUnidad(e.target.value)} placeholder="Unidad" aria-label="Unidad" maxLength={40} className={cn(CAMPO, "w-28")} />
      <button type="submit" disabled={pendiente || !concepto.trim()} className={BOTON_AGENTE.primario}>
        {pendiente && <Loader2 size={13} className="animate-spin" />}
        Agregar
      </button>
      <button type="button" onClick={() => setAbierto(false)} className={BOTON_AGENTE.secundario}>
        Cancelar
      </button>
      {error && <span className="w-full text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </form>
  );
}
