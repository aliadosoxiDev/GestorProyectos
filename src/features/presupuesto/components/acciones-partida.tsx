"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { cn } from "@/lib/utils";
import { editarPresupuesto } from "../actions";
import type { EdicionCifra } from "../domain/edicion";
import type { CotizacionPartida, PartidaPresupuesto } from "@/db/schema";
import { esPromedio } from "../domain/cotizaciones";
import { pesos } from "../domain/pesos";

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

const TRATOS = { iva: "IVA 19 %", sin_iva: "Sin IVA", aiu: "Obra con AIU" } as const;

/** Qué impuesto lleva un ítem: IVA, ninguno, o el AIU si es obra (su IVA va solo sobre la utilidad). */
export function CeldaIva({ proyectoId, partidaId, concepto, aplicaIva, llevaAiu, iva }: { proyectoId: string; partidaId: string; concepto: string; aplicaIva: boolean; llevaAiu: boolean; iva: number }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  const cambiar = (trato: string) =>
    enviar(trato === "aiu" ? { campo: "partida_aiu", partidaId, llevaAiu: true } : { campo: "partida_iva", partidaId, aplicaIva: trato === "iva" });
  return (
    <span className="inline-flex flex-col items-end">
      <select
        aria-label={`IVA o AIU de ${concepto}`}
        disabled={pendiente}
        value={llevaAiu ? "aiu" : aplicaIva ? "iva" : "sin_iva"}
        onChange={(e) => cambiar(e.target.value)}
        className="rounded-md bg-transparent px-1 py-0.5 text-right text-xs text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:bg-[#121824] dark:text-slate-400 dark:hover:bg-white/10"
      >
        {Object.entries(TRATOS).map(([valor, nombre]) => (
          <option key={valor} value={valor}>
            {nombre}
          </option>
        ))}
      </select>
      {aplicaIva && <span className="px-1.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{pesos(iva)}</span>}
      {error && <span className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Las otras cotizaciones del ítem, para cambiar la que usa Hugo. */
export function OtrasCotizaciones({ proyectoId, partidaId, proveedor, cotizaciones }: { proyectoId: string; partidaId: string; proveedor?: string; cotizaciones: readonly CotizacionPartida[] }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  return (
    <details className="mt-1 text-xs text-slate-500 dark:text-slate-400">
      <summary className="cursor-pointer">
        {proveedor && (esPromedio({ proveedor }) ? `${proveedor}. ` : `Cotizó ${proveedor}. `)}
        {esPromedio({ proveedor }) ? "Ver cada una" : cotizaciones.length === 1 ? "Hay otra cotización" : `Hay ${cotizaciones.length} cotizaciones más`}
      </summary>
      <ul className="mt-1.5 space-y-2">
        {cotizaciones.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <span className="min-w-0 flex-1 basis-48">
              <span className="text-slate-700 dark:text-slate-300">{c.proveedor}</span>, {pesos(c.valorUnitario)} {c.aplicaIva ? "más IVA" : "sin IVA"}
              {!c.cumple && <span className="block text-amber-700 dark:text-amber-300">No cumple{c.motivo ? `: ${c.motivo}` : ""}</span>}
              <span className="block">{c.referencia}</span>
            </span>
            <button type="button" disabled={pendiente} onClick={() => enviar({ campo: "usar_cotizacion", partidaId, cotizacionId: c.id })} className={cn(BOTON_AGENTE.secundario, "py-0.5")}>
              Usar esta
            </button>
          </li>
        ))}
      </ul>
      {error && <span className="text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </details>
  );
}

/** La cantidad que el equipo había puesto antes de que cambiara el alcance, para volver a ella. */
export function RecuperarCantidad({ proyectoId, partidaId, concepto, desplazada }: { proyectoId: string; partidaId: string; concepto: string; desplazada: NonNullable<PartidaPresupuesto["cantidadDesplazada"]> }) {
  const { pendiente, error, enviar } = useCambio(proyectoId);
  const { cantidad, fuente } = desplazada;
  // Lo que se dijo en el chat guarda la frase, no el nombre.
  const quien = !fuente.referencia || fuente.referencia.startsWith("Lo dijo el equipo") ? "El equipo" : fuente.referencia;
  return (
    <span className="mt-1 flex flex-col items-end gap-0.5 text-[11px] text-slate-500 dark:text-slate-400">
      <span>{cantidad === null ? `${quien} la había dejado vacía` : `${quien} había puesto ${cantidad.toLocaleString("es-CO", { maximumFractionDigits: 2 })}`}</span>
      <button
        type="button"
        disabled={pendiente}
        onClick={() => enviar({ campo: "recuperar_cantidad", partidaId })}
        aria-label={`Recuperar la cantidad anterior de ${concepto}`}
        className="font-medium text-blue-700 underline-offset-2 hover:underline disabled:opacity-60 dark:text-blue-300"
      >
        {pendiente ? "Recuperando…" : "Recuperar"}
      </button>
      {error && <span className="text-rose-600 dark:text-rose-300">{error}</span>}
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
