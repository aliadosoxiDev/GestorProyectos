"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, CheckCircle2, Loader2, PencilLine, Sparkles } from "lucide-react";
import type { Formulacion } from "@/db/schema";
import {
  AvisoAgente,
  BOTON_AGENTE,
  CAMPO_AGENTE,
  ErrorAgente,
  LanzadorAgente,
  PasosAgente,
  TarjetaAgente,
} from "@/components/agente-hugo";
import { AutoRefresco } from "@/components/auto-refresco";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { cn } from "@/lib/utils";
import { revisarFormulacion, solicitarFormulacion } from "../actions";
import { estadoAgenteFormulacion, formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO, PASOS_FORMULACION } from "../estados";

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
  const { estado, tono, requiereAccion } = estadoAgenteFormulacion(formulacion, editable);
  return (
    <TarjetaAgente
      titulo="Agente formulador"
      descripcion="Redacta el documento técnico en PDF por capítulos y valida su coherencia con el expediente."
      estado={estado}
      tono={tono}
      requiereAccion={requiereAccion}
    >
      <ContenidoFormulacion proyectoId={proyectoId} formulacion={formulacion} editable={editable} />
    </TarjetaAgente>
  );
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
  const espacio = useEspacioProyecto();
  const registrarReceptor = editable ? espacio?.registrarReceptorAjustes : undefined;

  if (!formulacion) {
    if (!editable) {
      return <p className="text-xs text-slate-500 dark:text-slate-400">Hugo no ha redactado el documento técnico de este proyecto.</p>;
    }
    return (
      <LanzadorAgente
        onLanzar={lanzar(proyectoId)}
        etiquetaBoton="Redactar con Hugo"
        registrarReceptor={registrarReceptor}
        {...TEXTOS_LANZADOR}
      />
    );
  }

  if (formulacionVencida(formulacion)) {
    return (
      <div className="space-y-2.5">
        <AvisoAgente tono="alerta">Hugo dejó de avanzar hace más de una hora. Vuelve a pedir el documento.</AvisoAgente>
        {editable && (
          <LanzadorAgente
            onLanzar={lanzar(proyectoId)}
            etiquetaBoton="Volver a redactar"
            registrarReceptor={registrarReceptor}
            {...TEXTOS_LANZADOR}
          />
        )}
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
        {editable && (
          <LanzadorAgente
            onLanzar={lanzar(proyectoId)}
            etiquetaBoton="Reintentar redacción"
            registrarReceptor={registrarReceptor}
            {...TEXTOS_LANZADOR}
          />
        )}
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
      {editable && (
        <LanzadorAgente
          onLanzar={lanzar(proyectoId)}
          colapsable
          etiquetaBoton="Volver a redactar"
          registrarReceptor={registrarReceptor}
          {...TEXTOS_LANZADOR}
        />
      )}
    </div>
  );
}

function RevisionEnPanel({ formulacionId }: { formulacionId: string }) {
  const [pendiente, iniciar] = useTransition();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState(false);
  const [pulsoCampo, setPulsoCampo] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const espacio = useEspacioProyecto();
  const registrarReceptor = espacio?.registrarReceptorAjustes;
  const ocupado = pendiente || enviada;

  useEffect(() => {
    if (!registrarReceptor) return;
    registrarReceptor((texto) => {
      setError(null);
      const limpio = texto?.trim();
      if (limpio) {
        setComentario((prev) => {
          const linea = `- ${limpio}`;
          if (!prev.trim()) return linea;
          if (prev.includes(limpio)) return prev;
          return `${prev.trimEnd()}\n${linea}`;
        });
      }
      setPulsoCampo(true);
      setTimeout(() => {
        areaRef.current?.focus();
        setPulsoCampo(false);
      }, 300);
    });
    return () => registrarReceptor(null);
  }, [registrarReceptor]);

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
        ref={areaRef}
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Qué ajustar para pedir otra versión, o nota opcional al aprobar"
        rows={2}
        maxLength={3000}
        disabled={ocupado}
        aria-label="Comentario de revisión del documento"
        className={cn(CAMPO_AGENTE, pulsoCampo && "ring-2 ring-blue-400/70 dark:ring-blue-500/50")}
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

/** Disparo directo de la redacción desde la columna central de Formulación. */
export function BotonRedactarHugo({ proyectoId }: { proyectoId: string }) {
  const espacio = useEspacioProyecto();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const redactar = () => {
    setError(null);
    iniciar(async () => {
      try {
        await solicitarFormulacion({ proyectoId, indicaciones: null });
        espacio?.abrirPanelHugo("agente");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo iniciar la redacción. Intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => espacio?.abrirPanelHugo("agente")}
          disabled={pendiente}
          className={BOTON_AGENTE.secundario}
        >
          Agregar indicaciones
        </button>
        <button
          type="button"
          onClick={redactar}
          disabled={pendiente}
          className="boton-marca inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {pendiente ? "Iniciando…" : "Redactar con Hugo"}
        </button>
      </div>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
