"use client";

import { useState, useTransition } from "react";
import type { FichaMaestra } from "@/db/schema";
import { confirmarCertificados } from "../actions";
import { grupos } from "../domain/seleccion";

const campo = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/20 dark:bg-slate-900";

export function ConfirmarPropuesta({ proyectoId, ficha, desactualizado }: { proyectoId: string; ficha: FichaMaestra; desactualizado: boolean }) {
  const [error, setError] = useState("");
  const [pendiente, iniciar] = useTransition();
  const propuestas = ficha.seleccion?.propuestas ?? [];
  const valor = (campo: string) => ficha.datos.find(d => d.campo === campo)?.valor ?? "";
  const alcaldes = propuestas.filter(p => p.tipo === "alcalde");
  const version = ficha.versionAnexo;
  if (desactualizado || !version || ficha.control?.errores.length) return (
    <div className="space-y-1 text-sm text-amber-800 dark:text-amber-200">
      <p>Corrige las fuentes o las indicaciones y prepara una nueva propuesta.</p>
      {ficha.control?.errores.map(e => <p key={e}>{e}</p>)}
    </div>
  );

  return (
    <form className="space-y-4 rounded-xl border border-slate-200 p-4 text-sm dark:border-white/10" onSubmit={e => {
      e.preventDefault();
      const datos = new FormData(e.currentTarget);
      const leer = (k: string) => String(datos.get(k) ?? "").trim();
      const lista = (k: string) => leer(k).split(/\r?\n/).map(v => v.trim()).filter(Boolean);
      setError("");
      iniciar(async () => {
        try {
          await confirmarCertificados({ proyectoId, version, nombre: leer("nombre"), mga: leer("mga"),
            sectorial: lista("sectorial"), etnico: lista("etnico"), cotizacion: lista("cotizacion"), exclusiones: leer("exclusiones") });
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo confirmar la propuesta.");
        }
      });
    }}>
      <h3 className="font-semibold">Confirma la ficha y los documentos</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <label>Nombre oficial del proyecto en la MGA<textarea className={campo} name="nombre" required minLength={3} maxLength={2000} rows={3} defaultValue={valor("Nombre del proyecto")} /></label>
        <label>ID MGA<input className={campo} name="mga" required inputMode="numeric" pattern="[0-9]{1,20}" defaultValue={valor("ID MGA")} /></label>
      </div>
      <p>Se incluyen los certificados de afectación, planeación, precios y único.</p>
      {!!alcaldes.length && <p>Alcaldes ({alcaldes.length}) {alcaldes.map(p => p.ambito).join(", ")}.</p>}
      <p>Agrega o quita documentos, uno por línea. Para los planes de vida escribe el municipio y verifica que las sedes estén en territorio de la comunidad.</p>
      <div className="grid gap-4 lg:grid-cols-3">
        {(Object.keys(grupos) as (keyof typeof grupos)[]).map(tipo => {
          const filas = propuestas.filter(p => p.tipo === tipo);
          return <div key={tipo}>
            <label className="font-medium">{grupos[tipo]}
              <textarea name={tipo} className={campo} rows={4} defaultValue={filas.map(p => p.ambito).join("\n")} />
            </label>
            <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {filas.map(p => <li key={p.ambito}><strong>{p.ambito}</strong> {p.motivo}</li>)}
            </ul>
          </div>;
        })}
      </div>
      <label className="block">Explica qué documentos excluyes o qué grupos no aplican<textarea className={campo} name="exclusiones" rows={2} maxLength={2000} /></label>
      <label className="flex items-start gap-2"><input type="checkbox" required className="mt-1" />Verifiqué los datos MGA, las sedes y los documentos que corresponden al proyecto.</label>
      {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
      <button type="submit" disabled={pendiente} className="rounded-full bg-blue-700 px-4 py-2 font-medium text-white disabled:opacity-60">
        {pendiente ? "Enviando…" : "Confirmar y redactar"}
      </button>
    </form>
  );
}
