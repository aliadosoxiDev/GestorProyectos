"use client";

import { useState, useTransition, type KeyboardEvent } from "react";
import { Loader2 } from "lucide-react";
import type { FuenteCifra } from "@/db/schema";
import { cn } from "@/lib/utils";
import { editarPresupuesto } from "../actions";
import type { EdicionCifra } from "../domain/edicion";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { leerCifra } from "@/features/presupuesto/domain/leer-cifra";
import { OrigenCifra } from "./origen-cifra";

/** Qué cifra cambia la celda: la edición sin el valor, que pone la persona. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type DestinoEdicion = DistributiveOmit<EdicionCifra, "valor">;

type Formato = "pesos" | "numero" | "porcentaje";

const mostrar = (valor: number, formato: Formato) =>
  formato === "pesos" ? pesos(valor) : formato === "porcentaje" ? porcentaje(valor) : valor.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** El texto del campo al empezar a editar: sin símbolo de pesos ni de porcentaje. */
const paraEditar = (valor: number | null, formato: Formato) =>
  valor === null ? "" : (formato === "porcentaje" ? valor * 100 : valor).toLocaleString("es-CO", { maximumFractionDigits: 4, useGrouping: false });

/** Lo que escribió la persona, o undefined si no es un número. Vacío borra la cifra. */
function leer(texto: string, formato: Formato): number | null | undefined {
  const n = leerCifra(texto);
  if (n === undefined || n === null) return n;
  return formato === "porcentaje" ? n / 100 : n;
}

/**
 * Una cifra del presupuesto que el equipo puede cambiar: clic para editar,
 * Enter o salir del campo para guardar, Escape para cancelar. Lo que guarda
 * queda como del equipo y Hugo ya no lo cambia. Sobre un estimado de Hugo,
 * guardar sin cambiarlo lo confirma.
 */
export function CeldaCifra({
  proyectoId,
  destino,
  valor,
  formato = "pesos",
  fuente,
  etiqueta,
  falta = false,
}: {
  proyectoId: string;
  destino: DestinoEdicion;
  valor: number | null;
  formato?: Formato;
  fuente: FuenteCifra | null;
  /** Para lectores de pantalla: qué cifra es. */
  etiqueta: string;
  /** La cifra hace falta (hay una alerta por ella). */
  falta?: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const abrir = () => {
    setTexto(paraEditar(valor, formato));
    setError(null);
    setEditando(true);
  };

  const guardar = () => {
    const nuevo = leer(texto, formato);
    if (nuevo === undefined) {
      setError("Escribe un número");
      return;
    }
    if (formato === "porcentaje" && nuevo !== null && nuevo > 1) {
      setError("Máximo 100 %");
      return;
    }
    setEditando(false);
    // Guardar la misma cifra sobre un estimado de Hugo es confirmarlo: queda como del equipo.
    if (nuevo === valor && fuente?.origen !== "estimado") return;
    iniciar(async () => {
      try {
        await editarPresupuesto({ proyectoId, edicion: { ...destino, valor: nuevo } as EdicionCifra });
      } catch {
        setError("No se pudo guardar");
      }
    });
  };

  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") guardar();
    if (e.key === "Escape") setEditando(false);
  };

  if (editando) {
    return (
      <span className="inline-flex flex-col items-end">
        <input
          autoFocus
          inputMode="decimal"
          aria-label={etiqueta}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={guardar}
          onKeyDown={teclas}
          className="w-28 rounded-md border border-blue-400 bg-white px-2 py-0.5 text-right text-sm tabular-nums outline-none ring-2 ring-blue-100 dark:bg-[#121824] dark:ring-blue-500/25"
        />
        {error && <span className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1.5">
        <OrigenCifra fuente={valor === null ? null : fuente} />
        <button
          type="button"
          onClick={abrir}
          disabled={pendiente}
          aria-label={`${etiqueta}. ${valor !== null && fuente?.origen === "estimado" ? "Estimado por Hugo. Confirmar o editar" : "Editar"}`}
          className={cn(
            "cursor-text rounded-md px-1.5 py-0.5 text-right tabular-nums transition-colors hover:bg-slate-100 dark:hover:bg-white/10",
            valor === null && "text-slate-400 italic dark:text-slate-500",
            valor !== null && fuente?.origen === "estimado" && "text-amber-700 dark:text-amber-300",
            falta && valor === null && "text-amber-700 dark:text-amber-300",
          )}
        >
          {pendiente ? <Loader2 size={13} className="animate-spin" /> : valor === null ? "Falta" : mostrar(valor, formato)}
        </button>
      </span>
      {error && <span className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-300">{error}</span>}
    </span>
  );
}
