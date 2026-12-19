"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { Textarea } from "@/components/ui/textarea";
import type { ControlRadicacion } from "../domain/controles";
import { registrarExcepcion, retirarExcepcion } from "../actions";

type Excepciones = NonNullable<ControlRadicacion["excepciones"]>;

/**
 * Las excepciones internas del control de requisitos: las vigentes, con quién
 * las puede retirar, y los requisitos que no cumplen y admiten una. Solo se
 * muestra lo que el catálogo marca como exceptuable: lo obligatorio por la
 * norma no tiene este camino.
 */
export function ExcepcionesRequisitos({ proyectoId, excepciones, editable }: { proyectoId: string; excepciones: Excepciones; editable: boolean }) {
  const { candidatos, vigentes } = excepciones;
  if (candidatos.length === 0 && vigentes.length === 0) return null;
  return (
    <div className="mt-2 space-y-2">
      {vigentes.map((e) => (
        <ExcepcionVigente key={e.id} proyectoId={proyectoId} excepcion={e} editable={editable} />
      ))}
      {editable && candidatos.map((c) => <NuevaExcepcion key={c.requisitoId} proyectoId={proyectoId} requisito={c} />)}
    </div>
  );
}

function ExcepcionVigente({ proyectoId, excepcion, editable }: { proyectoId: string; excepcion: Excepciones["vigentes"][number]; editable: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const retirar = () =>
    iniciar(async () => {
      setError(null);
      const resultado = await retirarExcepcion({ proyectoId, excepcionId: excepcion.id });
      if (resultado?.error) setError(resultado.error);
    });
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-slate-700 dark:text-slate-300">
          <span className="font-medium">Excepción a {excepcion.codigo}.</span> {excepcion.motivo}
        </p>
        {editable && (
          <button type="button" onClick={retirar} disabled={pendiente} className={BOTON_AGENTE.discreto}>
            {pendiente ? <Loader2 size={12} className="animate-spin" /> : "Retirar"}
          </button>
        )}
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}

function NuevaExcepcion({ proyectoId, requisito }: { proyectoId: string; requisito: Excepciones["candidatos"][number] }) {
  const [abierta, setAbierta] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!abierta) {
    return (
      <button type="button" onClick={() => setAbierta(true)} className={BOTON_AGENTE.secundario}>
        Registrar excepción a {requisito.codigo}
      </button>
    );
  }

  const guardar = () =>
    iniciar(async () => {
      setError(null);
      const resultado = await registrarExcepcion({ proyectoId, requisitoId: requisito.requisitoId, motivo });
      if (resultado?.error) setError(resultado.error);
      else setAbierta(false);
    });

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <label htmlFor={`motivo-${requisito.requisitoId}`} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        Por qué {requisito.codigo} {requisito.nombre} no impide declararlo listo
      </label>
      <Textarea
        id={`motivo-${requisito.requisitoId}`}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        maxLength={1000}
        placeholder="Por ejemplo: la entidad lo entrega con la radicación, según el oficio del 12 de diciembre."
        className="text-sm"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setAbierta(false)} disabled={pendiente} className={BOTON_AGENTE.discreto}>
          Cancelar
        </button>
        <button type="button" onClick={guardar} disabled={pendiente || motivo.trim().length < 15} className={BOTON_AGENTE.secundario}>
          {pendiente && <Loader2 size={12} className="animate-spin" />}
          Registrar excepción
        </button>
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
