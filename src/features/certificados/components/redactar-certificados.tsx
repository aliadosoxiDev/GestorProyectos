"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, FileSignature, MessageSquareText, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { GlideSelect } from "@/components/ui/glide-select";
import { cn } from "@/lib/utils";
import { agregarCertificado, completarMga, quitarCertificado, redactarCertificados, redactarFaltantes, rehacerCertificado } from "../actions";
import type { Alcance } from "../domain/catalogo";

export const BOTON_SECUNDARIO =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/** En un panel angosto ocupa todo el ancho. */
export const BOTON_PRIMARIO =
  "boton-marca inline-flex w-full cursor-pointer items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold transition-transform hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 @sm:w-auto";

/**
 * Las acciones de la tarjeta de estado. Preparar la propuesta va primero si es
 * lo que sigue. Si no, queda plegada con las indicaciones, porque reemplaza el
 * anexo y la ficha. `children` son las demás acciones del momento.
 */
export function RedactarCertificados({
  proyectoId,
  principal,
  hayPaquete,
  indicacionesPrevias,
  children,
}: {
  proyectoId: string;
  principal: boolean;
  hayPaquete: boolean;
  indicacionesPrevias: string | null;
  children?: ReactNode;
}) {
  const { pendiente, error, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [indicaciones, setIndicaciones] = useState(indicacionesPrevias ?? "");
  const tieneIndicaciones = indicaciones.trim().length > 0;

  const preparar = () =>
    correr(
      () => redactarCertificados({ proyectoId, indicaciones: indicaciones.trim() || undefined }),
      () => setAbierto(false),
    );
  const boton = (clase: string) => (
    <button type="button" onClick={preparar} disabled={pendiente} className={clase}>
      {hayPaquete ? <RotateCcw size={13} /> : <FileSignature size={14} />}
      {pendiente ? "Enviando…" : hayPaquete ? "Preparar nueva propuesta" : "Preparar propuesta"}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {principal && boton(BOTON_PRIMARIO)}
        {children}
        <button
          type="button"
          aria-expanded={abierto}
          onClick={() => setAbierto((a) => !a)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          {principal ? "Indicaciones para Hugo" : "Preparar otra propuesta"}
          {tieneIndicaciones && !abierto && <span className="size-1.5 rounded-full bg-blue-600 dark:bg-blue-400" title="Tiene indicaciones" />}
          <ChevronDown size={13} className={cn("transition-transform", abierto && "rotate-180")} aria-hidden />
        </button>
      </div>
      {abierto && (
        <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-white/10 dark:bg-white/[0.04]">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">Indicaciones para preparar la propuesta</span>
            <textarea
              value={indicaciones}
              onChange={(e) => setIndicaciones(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="Por ejemplo: el nombre oficial en la MGA es ... con ID 1897046. El gobernador es ... Usa la matrícula de la matriz de 4 perfiles."
              className={CAMPO_CAMBIO}
            />
          </label>
          {hayPaquete && (
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Al preparar otra propuesta se reemplazan el anexo y la ficha maestra. Al confirmarla se vuelven a redactar los documentos y se pierden los cambios que pediste para uno solo.
            </p>
          )}
          {!principal && boton(BOTON_SECUNDARIO)}
        </div>
      )}
      {error && <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}

/** Trae lo que haya llegado desde Claude, que la página no se entera sola. */
export function RecargarPagina() {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  return (
    <button type="button" onClick={() => iniciar(() => router.refresh())} disabled={pendiente} className={BOTON_PRIMARIO}>
      <RotateCcw size={13} className={cn(pendiente && "animate-spin motion-reduce:animate-none")} />
      {pendiente ? "Recargando…" : "Recargar"}
    </button>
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

const CAMPO_CAMBIO =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 shadow-2xs outline-none placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-100 dark:focus:ring-blue-500/20";

/**
 * Le pide a Hugo un cambio en un documento y lo vuelve a redactar. El cambio se
 * suma a lo que ya se le había pedido, y puede ir en todo el paquete. Sin
 * texto, solo lo rehace.
 */
export function PedirCambio({
  proyectoId,
  certificadoId,
  indicaciones,
  editadoAMano,
}: {
  proyectoId: string;
  certificadoId: string;
  indicaciones: string | null;
  editadoAMano: boolean;
}) {
  const { pendiente, error, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [cambio, setCambio] = useState("");
  const [todos, setTodos] = useState(false);
  const texto = cambio.trim();
  const enTodos = todos && texto.length > 0;

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} className={BOTON_CHICO}>
        <MessageSquareText size={12} />
        Pedir un cambio
      </button>
    );
  }

  return (
    <form
      className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]"
      onSubmit={(e) => {
        e.preventDefault();
        correr(
          () => rehacerCertificado({ proyectoId, certificadoId, cambio: texto || undefined, todos: enTodos }),
          () => {
            setAbierto(false);
            setCambio("");
            setTodos(false);
          },
        );
      }}
    >
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-200">Qué debe cambiar Hugo</span>
        <textarea
          autoFocus
          value={cambio}
          onChange={(e) => setCambio(e.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Por ejemplo: lo firma el gobernador encargado, con el decreto de encargo."
          className={CAMPO_CAMBIO}
        />
      </label>
      {indicaciones && (
        <p className="whitespace-pre-line break-words [overflow-wrap:anywhere] text-[11px] text-slate-500 dark:text-slate-400">
          Ya tiene en cuenta: {indicaciones}
        </p>
      )}
      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
        <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} className="size-3.5 cursor-pointer accent-blue-600" />
        Aplicarlo a todos los documentos del paquete
      </label>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        {enTodos ? "Hugo vuelve a redactar todos los documentos." : "Hugo vuelve a redactar el documento completo."}{" "}
        {editadoAMano && !enTodos ? "Este Word lo cambió alguien a mano, y esos cambios no pasan al nuevo. " : ""}
        El Word de ahora queda como versión anterior en el expediente.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pendiente || (todos && !texto)} className={BOTON_CHICO}>
          <RotateCcw size={12} />
          {pendiente ? "Enviando…" : enTodos ? "Rehacer todos" : texto ? "Rehacer con el cambio" : "Rehacer sin cambios"}
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="cursor-pointer text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Cancelar
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </form>
  );
}

/** Redacta un solo documento que quedó sin terminar, sin pedirle cambios a Hugo. */
export function RedactarUno({ proyectoId, certificadoId }: { proyectoId: string; certificadoId: string }) {
  const { pendiente, error, correr } = useAccion();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={() => correr(() => rehacerCertificado({ proyectoId, certificadoId }))}
        disabled={pendiente}
        title="Hugo redacta solo este documento"
        className={BOTON_CHICO}
      >
        <FileSignature size={12} />
        {pendiente ? "Enviando…" : "Redactar"}
      </button>
      {error && <span role="alert" className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}

const ASPECTO_FALTANTES = { chico: BOTON_CHICO, principal: BOTON_PRIMARIO, secundario: BOTON_SECUNDARIO } as const;

/** Redacta de una vez lo que falta de una o varias categorías, sin rehacer lo que ya está listo. */
export function RedactarFaltantes({
  proyectoId,
  tipos,
  faltan,
  aspecto = "chico",
  etiqueta,
}: {
  proyectoId: string;
  tipos: string[];
  faltan: number;
  aspecto?: keyof typeof ASPECTO_FALTANTES;
  etiqueta?: string;
}) {
  const { pendiente, error, correr } = useAccion();
  if (faltan === 0) return null;
  return (
    <span className={cn("inline-flex flex-col", aspecto === "chico" ? "items-end" : "items-start", aspecto === "principal" && "w-full @sm:w-auto")}>
      <button
        type="button"
        onClick={() => correr(() => redactarFaltantes({ proyectoId, tipos }))}
        disabled={pendiente}
        title="Hugo redacta los documentos sin terminar. Los que ya están listos no cambian."
        className={ASPECTO_FALTANTES[aspecto]}
      >
        <FileSignature size={12} />
        {pendiente ? "Enviando…" : etiqueta ? etiqueta : faltan === 1 ? "Redactar el que falta" : `Redactar los ${faltan} que faltan`}
      </button>
      {error && <span role="alert" className="mt-1 text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </span>
  );
}

/** Pide el ID MGA que faltaba al confirmar y rehace los documentos con él. */
export function CompletarMga({ proyectoId }: { proyectoId: string }) {
  const { pendiente, error, correr } = useAccion();
  const [mga, setMga] = useState("");
  return (
    <form
      className="space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 dark:border-amber-400/20 dark:bg-amber-500/10"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => completarMga({ proyectoId, mga }));
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="completar-mga" className="text-xs font-semibold text-amber-900 dark:text-amber-200">
          Falta el ID MGA
        </label>
        <input
          id="completar-mga"
          value={mga}
          onChange={(e) => setMga(e.target.value)}
          required
          inputMode="numeric"
          pattern="[0-9]{1,20}"
          placeholder="Ej. 1897046"
          className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-800 outline-none focus:border-blue-400 dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
        />
        <button type="submit" disabled={pendiente || !mga.trim()} className={BOTON_CHICO}>
          {pendiente ? "Enviando…" : "Guardar y rehacer"}
        </button>
      </div>
      <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
        Los documentos lo llevan por llenar. Al guardarlo, Hugo los vuelve a redactar todos. Los Word de ahora quedan como versión anterior.
      </p>
      {error && <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </form>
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
