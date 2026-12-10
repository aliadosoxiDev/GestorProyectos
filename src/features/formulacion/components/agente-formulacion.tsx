"use client";

import { useState, useTransition } from "react";
import { Check, CheckCircle2, PencilLine } from "lucide-react";
import type { Formulacion } from "@/db/schema";
import {
  AvisoAgente,
  BOTON_AGENTE,
  CAMPO_AGENTE,
  ErrorAgente,
  LanzadorAgente,
  PasosAgente,
  TarjetaAgente,
  type TonoAgente,
} from "@/components/agente-hugo";
import { AutoRefresco } from "@/components/auto-refresco";
import { revisarFormulacion, solicitarFormulacion } from "../actions";
import { formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO, PASOS_FORMULACION } from "../estados";

/**
 * Controles del flujo de Formulación integrados en el panel derecho de Hugo.
 */
export function AgenteFormulacion({
  proyectoId,
  formulacion,
  editable,
}: {
  proyectoId: string;
  formulacion: Formulacion | undefined;
  editable: boolean;
}) {
  const { estado, tono, requiereAccion } = estadoAgente(formulacion, editable);
  return (
    <TarjetaAgente titulo="Agente formulador" estado={estado} tono={tono} requiereAccion={requiereAccion}>
      <ContenidoFormulacion proyectoId={proyectoId} formulacion={formulacion} editable={editable} />
    </TarjetaAgente>
  );
}

function estadoAgente(
  formulacion: Formulacion | undefined,
  editable: boolean,
): { estado: string; tono: TonoAgente; requiereAccion: boolean } {
  if (!formulacion) return { estado: "Sin redactar", tono: editable ? "accion" : "neutro", requiereAccion: editable };
  if (formulacionVencida(formulacion)) return { estado: "Detenida", tono: "alerta", requiereAccion: editable };
  if (formulacionEnProceso(formulacion.estado)) return { estado: "En proceso", tono: "trabajando", requiereAccion: false };
  switch (formulacion.estado) {
    case "esperando_revision":
      return { estado: "Lista para revisar", tono: "accion", requiereAccion: editable };
    case "aprobada":
      return { estado: "Aprobada", tono: "exito", requiereAccion: false };
    case "rechazada":
      return { estado: "Ajustes pedidos", tono: "alerta", requiereAccion: false };
    case "fallida":
      return { estado: "Con error", tono: "error", requiereAccion: editable };
    default:
      return { estado: "Lista", tono: "neutro", requiereAccion: false };
  }
}

const lanzar = (proyectoId: string) => (indicaciones: string | null) => solicitarFormulacion({ proyectoId, indicaciones });

const TEXTOS_LANZADOR = {
  placeholder: "Indicaciones opcionales, por ejemplo dónde está el presupuesto o énfasis del proyecto",
  ariaLabel: "Indicaciones para redactar",
  errorPorDefecto: "No se pudo iniciar la redacción. Intenta de nuevo.",
} as const;

function ContenidoFormulacion({
  proyectoId,
  formulacion,
  editable,
}: {
  proyectoId: string;
  formulacion: Formulacion | undefined;
  editable: boolean;
}) {
  if (!formulacion) {
    if (!editable) {
      return <p className="text-xs text-slate-500 dark:text-slate-400">Hugo no ha redactado el documento técnico de este proyecto.</p>;
    }
    return <LanzadorAgente onLanzar={lanzar(proyectoId)} etiquetaBoton="Redactar con Hugo" {...TEXTOS_LANZADOR} />;
  }

  if (formulacionVencida(formulacion)) {
    return (
      <div className="space-y-2.5">
        <AvisoAgente tono="alerta">Hugo dejó de avanzar hace más de una hora. Vuelve a pedir el documento.</AvisoAgente>
        {editable && <LanzadorAgente onLanzar={lanzar(proyectoId)} etiquetaBoton="Volver a redactar" {...TEXTOS_LANZADOR} />}
      </div>
    );
  }

  if (formulacionEnProceso(formulacion.estado)) {
    const actual = PASOS_FORMULACION.indexOf(formulacion.estado as (typeof PASOS_FORMULACION)[number]);
    return (
      <>
        <AutoRefresco activo />
        <PasosAgente
          pasos={PASOS_FORMULACION.map((p) => PASOS_EN_PROCESO[p])}
          actual={actual}
          pie={formulacion.rondas > 1 ? "El validador devolvió la primera versión. Hugo corrige los capítulos observados." : undefined}
        />
      </>
    );
  }

  if (formulacion.estado === "fallida" || !formulacion.documento || !formulacion.validacion || !formulacion.pdfPath) {
    return (
      <div className="space-y-2.5">
        <AvisoAgente tono="error">La redacción falló: {formulacion.error ?? "ocurrió un error inesperado."}</AvisoAgente>
        {editable && <LanzadorAgente onLanzar={lanzar(proyectoId)} etiquetaBoton="Reintentar redacción" {...TEXTOS_LANZADOR} />}
      </div>
    );
  }

  if (formulacion.estado === "esperando_revision" && editable) {
    return <RevisionEnPanel formulacionId={formulacion.id} />;
  }

  return (
    <div className="space-y-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
        {formulacion.estado === "aprobada" && <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />}
        {formulacion.estado === "aprobada"
          ? "Documento técnico aprobado."
          : editable
            ? "Puedes solicitar una nueva redacción cuando lo necesites."
            : "Etapa cerrada. Solo lectura."}
      </p>
      {editable && <LanzadorAgente onLanzar={lanzar(proyectoId)} colapsable etiquetaBoton="Volver a redactar" {...TEXTOS_LANZADOR} />}
    </div>
  );
}

function RevisionEnPanel({ formulacionId }: { formulacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const ocupado = pendiente || enviada;

  const decidir = (aprobada: boolean) => {
    setError(null);
    if (!aprobada && !comentario.trim()) {
      setError("Escribe qué debe ajustar Hugo.");
      return;
    }
    iniciar(async () => {
      try {
        await revisarFormulacion(
          aprobada ? { formulacionId, aprobada, comentario: comentario || null } : { formulacionId, aprobada, comentario },
        );
        setEnviada(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo registrar la revisión.");
      }
    });
  };

  return (
    <div className="space-y-2.5">
      <AutoRefresco activo={enviada} cadaMs={1500} />
      <p className="text-xs text-slate-600 dark:text-slate-300">
        Revisa el PDF a la izquierda. Al aprobarlo, el proyecto queda listo para radicar.
      </p>
      <textarea
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Qué ajustar para pedir otra versión, o nota opcional al aprobar"
        rows={2}
        maxLength={3000}
        disabled={ocupado}
        aria-label="Comentario de revisión del documento"
        className={CAMPO_AGENTE}
      />
      {error && <ErrorAgente>{error}</ErrorAgente>}
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <button type="button" onClick={() => decidir(false)} disabled={ocupado} className={BOTON_AGENTE.secundario}>
          <PencilLine size={12} />
          Pedir ajustes
        </button>
        <button type="button" onClick={() => decidir(true)} disabled={ocupado} className={BOTON_AGENTE.aprobar}>
          <Check size={12} />
          Aprobar documento
        </button>
      </div>
    </div>
  );
}
