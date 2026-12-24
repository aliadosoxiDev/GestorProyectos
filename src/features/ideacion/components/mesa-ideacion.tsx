"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, MessageCircleQuestion, PencilLine } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { DictamenValidador } from "@/components/hugo/dictamen-validador";
import type { Ideacion, MensajeHilo, PerfilIdea, RespuestaIdea, ValidacionIdea } from "@/db/schema";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import type { DocumentoVisor } from "@/features/expediente/types";
import { cn } from "@/lib/utils";
import type { ReferenciaCitable } from "../domain/citas";
import { camposEditados } from "../domain/edicion";
import { enumerar } from "@/lib/formato";
import { normalizarPerfil } from "../domain/forma";
import { ASPECTOS_VALIDACION, type AspectoValidacion } from "../schemas";
import { MAX_RONDAS } from "../domain/validacion";
import { useReproduccionEdicion } from "./edicion-en-vivo";
import { VistaPerfilIdea } from "./perfil-idea";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

type IdeacionConPerfil = Ideacion & {
  perfil: PerfilIdea;
  validacion: ValidacionIdea;
};

/**
 * Vista de lectura de la idea generada: dictamen del validador, perfil MGA y
 * decisiones del equipo. Las acciones de ajuste o aprobación viven en Hugo.
 */
export function MesaIdeacion({
  ideacion,
  mensajes,
  editable,
  documentos = [],
  biblioteca = [],
}: {
  ideacion: IdeacionConPerfil;
  /** Lo que se habló sobre esta versión en todos los hilos, en orden. */
  mensajes: MensajeHilo[];
  editable: boolean;
  documentos?: DocumentoVisor[];
  biblioteca?: ReferenciaCitable[];
}) {
  const espacio = useEspacioProyecto();
  const enRevision = ideacion.estado === "esperando_revision" && editable;
  // Cuando Hugo reescribe campos desde el hilo, la ficha lo muestra con su orbe.
  const edicion = useReproduccionEdicion({
    ideacionId: ideacion.id,
    perfil: ideacion.perfil,
    mensajes,
    estado: ideacion.estado,
  });

  // El dictamen es del perfil que propuso Hugo: lo que cambió después en el hilo no lo revisó el validador.
  const editados = camposEditados(mensajes);

  // Lo que Hugo leyó del expediente al conversar sobre esta versión.
  const consultadosEnHilos = mensajes.flatMap((m) =>
    m.trabajo?.pasos.flatMap((p) => (p.tipo === "expediente" ? [p.documento] : [])) ?? []);

  const agregarAlAjuste = (texto: string) => {
    espacio?.enviarAAjustes(texto);
  };

  return (
    <div className="space-y-4">
      <Encabezado ideacion={ideacion} />

      <DictamenValidador
        pasa={ideacion.validacion.pasa}
        etiquetaEstado={ideacion.validacion.pasa ? "Aprobada" : "No aprobada"}
        titulo={
          ideacion.validacion.pasa
            ? "El validador aprobó la idea."
            : `El validador no aprobó la idea tras ${ideacion.rondas} de ${MAX_RONDAS} versiones.`
        }
        resumen={ideacion.validacion.resumen}
        observaciones={ideacion.validacion.observaciones.map((o) => ({
          severidad: o.severidad,
          contexto: ASPECTOS_VALIDACION[o.aspecto as AspectoValidacion] ?? o.aspecto,
          detalle: o.detalle,
          sugerencia: o.sugerencia,
        }))}
        onAgregarAjuste={enRevision ? agregarAlAjuste : undefined}
        nota={
          editados.length > 0
            ? `Después de este dictamen Hugo cambió desde el chat ${enumerar(editados)}. El validador no revisó esos textos.`
            : undefined
        }
      />

      <div className={TARJETA}>
        <VistaPerfilIdea
          perfil={normalizarPerfil(ideacion.perfil)}
          proyectoId={ideacion.proyectoId}
          documentos={documentos}
          biblioteca={biblioteca}
          edicion={edicion}
          investigacion={ideacion.investigacion}
          busquedasWeb={ideacion.busquedasWeb}
          documentosOmitidos={ideacion.documentosOmitidos}
          consultadosEnHilos={consultadosEnHilos}
          lectura={ideacion.traza.findLast((e) => e.tipo === "lectura")}
          onPedirAjusteDeDato={enRevision ? agregarAlAjuste : undefined}
        />
      </div>

      {ideacion.respuestas.length > 0 && <Decisiones respuestas={ideacion.respuestas} />}
    </div>
  );
}

function Encabezado({ ideacion }: { ideacion: IdeacionConPerfil }) {
  const fecha = ideacion.revisadaEn ?? ideacion.createdAt;
  const fechaTexto = fecha.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  const marcaFecha = (
    <time dateTime={fecha.toISOString()} suppressHydrationWarning>
      {fechaTexto}
    </time>
  );

  if (ideacion.estado === "aprobada") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-950/30 dark:text-emerald-200">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          Idea aprobada el {marcaFecha}.{ideacion.comentarioRevision ? ` Comentario: ${ideacion.comentarioRevision}` : ""}
        </span>
      </div>
    );
  }
  if (ideacion.estado === "rechazada") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-sm text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200">
        <PencilLine size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          Se pidieron ajustes el {marcaFecha}: {ideacion.comentarioRevision}
        </span>
      </div>
    );
  }
  return null;
}

/** Lo que decidió el equipo ante las preguntas de Hugo, plegado por defecto para priorizar el perfil. */
function Decisiones({ respuestas }: { respuestas: RespuestaIdea[] }) {
  const [abierto, setAbierto] = useState(false);
  const reducir = useReducedMotion();

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageCircleQuestion size={15} className="shrink-0 text-blue-600 dark:text-blue-400" />
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            Decisiones del equipo ante las preguntas de Hugo
          </p>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {respuestas.length} {respuestas.length === 1 ? "respuesta" : "respuestas"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
        >
          <span>{abierto ? "Ocultar" : "Ver respuestas"}</span>
          <ChevronDown size={14} className={cn("transition-transform duration-200", abierto && "rotate-180")} />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {abierto && (
          <motion.ol
            key="decisiones"
            initial={reducir ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reducir ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reducir ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 space-y-2.5 overflow-hidden border-t border-slate-200/70 pt-3 dark:border-white/10"
          >
            {respuestas.map((r, i) => (
              <li
                key={i}
                className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-sm dark:border-white/10 dark:bg-white/[0.03]"
              >
                <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-white text-[10px] font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15">
                    {i + 1}
                  </span>
                  <span>{r.pregunta}</span>
                </p>
                <p className="mt-1.5 pl-6 font-medium text-slate-900 dark:text-slate-100">{r.respuesta}</p>
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}
