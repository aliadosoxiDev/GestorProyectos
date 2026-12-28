"use client";

import { Check, CircleCheck, Loader2, PencilLine } from "lucide-react";
import type { AccionMensajeFase } from "@/db/schema";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { CHIP, Hora } from "@/features/conversaciones/components/piezas-hilo";
import { LineaBloqueo } from "@/features/proyectos/components/pedirle-a-hugo";
import { esCompromiso, esperaConfirmacion, TARJETA_PROPUESTA } from "../domain/propuestas";

const HECHA: Record<AccionMensajeFase["tipo"], string> = {
  idear: "Se lanzó la ideación. La ficha nueva aparece en la carpeta Idea al terminar.",
  aprobar_idea: "La idea quedó aprobada.",
  evaluar: "Se lanzó la evaluación del expediente. El resultado aparece en la carpeta Requisitos y revisión al terminar.",
  armar_presupuesto: "Se lanzó el armado del presupuesto y el cronograma. Se ven en su carpeta al terminar.",
  preparar_certificados: "Se lanzó la propuesta de certificados. Al terminar, confirma la lista en la carpeta Certificados para que se redacten.",
  redactar: "Se lanzó la redacción del documento técnico. El PDF aparece en la carpeta Documento técnico al terminar.",
  aprobar_evaluacion: "La evaluación quedó aprobada y el proyecto pasó a Formulación.",
  aprobar_documento: "El documento técnico quedó aprobado.",
  declarar_listo: "El proyecto quedó listo para radicar.",
};

/**
 * La propuesta de Hugo bajo su respuesta: qué va a hacer, con qué datos y qué
 * cambia, con **Confirmar** y **Ajustar**. Confirmar la lanza con quien
 * confirmó como responsable. Ajustar deja escrita la corrección en el
 * compositor. Si la conversación siguió, queda sin confirmar. Confirmada,
 * dice cómo terminó.
 */
export function TarjetaPropuesta({
  accion,
  usuarioId,
  onConfirmar,
  onAjustar,
  confirmando,
  ocupado = false,
}: {
  accion: AccionMensajeFase;
  usuarioId: string;
  /** Solo en la última respuesta del hilo, con la etapa abierta y nadie esperando a Hugo. */
  onConfirmar?: () => void;
  /** Escribe en el compositor, sin mandarlo. */
  onAjustar?: (texto: string) => void;
  confirmando: boolean;
  /** Hay otra confirmación o acción en curso en el hilo. */
  ocupado?: boolean;
}) {
  const tarjeta = TARJETA_PROPUESTA[accion.tipo];
  const nota = accion.indicaciones;

  if (esperaConfirmacion(accion)) {
    if (!onConfirmar) {
      return (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="mt-[5px] size-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden />
          <span>Propuse {tarjeta.titulo.toLowerCase()}. Quedó sin confirmar.</span>
        </p>
      );
    }
    return (
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-xs shadow-[0_1px_2px_rgb(15_23_42/0.04)] dark:border-white/10 dark:bg-white/5">
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <span className={esCompromiso(accion.tipo) ? "size-1.5 rounded-full bg-emerald-600" : "size-1.5 rounded-full bg-blue-600"} aria-hidden />
            {tarjeta.titulo}
          </p>
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">{tarjeta.efecto}</p>
        </div>
        {nota && (
          <div className="space-y-0.5">
            <p className="font-medium text-slate-500 dark:text-slate-400">{accion.tipo === "redactar" || accion.tipo === "idear" ? "Indicaciones" : "Nota de la revisión"}</p>
            <p className="max-h-40 overflow-y-auto leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-200">{nota}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onConfirmar}
            disabled={confirmando || ocupado}
            className={esCompromiso(accion.tipo) ? BOTON_AGENTE.aprobar : BOTON_AGENTE.primario}
          >
            {confirmando ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            {tarjeta.confirmar}
          </button>
          {onAjustar && (
            <button type="button" onClick={() => onAjustar(tarjeta.ajustar)} disabled={confirmando || ocupado} className={CHIP}>
              <PencilLine size={11} />
              Ajustar
            </button>
          )}
        </div>
      </div>
    );
  }

  const confirmacion = accion.confirmacion;
  const quien = confirmacion ? (confirmacion.por === usuarioId ? "Lo confirmaste" : "Lo confirmó el equipo") : null;

  if (accion.lanzada === false) {
    return (
      <LineaBloqueo
        bloqueo={{
          motivo: `${quien ? `${quien}, pero no se pudo` : "No se pudo"} ${tarjeta.titulo.toLowerCase()}. ${accion.motivo ?? "Ocurrió un error."}`,
          pedido: onAjustar ? `No se pudo ${tarjeta.titulo.toLowerCase()}. ¿Qué hay que resolver y cómo me ayudas?` : null,
        }}
        onPedir={onAjustar}
      />
    );
  }

  return (
    <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      {accion.lanzada === null ? (
        <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
      ) : (
        <CircleCheck size={12} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      )}
      <span className="flex flex-wrap gap-x-1.5">
        <span>{accion.lanzada === null ? `Confirmado. ${tarjeta.titulo}…` : HECHA[accion.tipo]}</span>
        {quien && confirmacion && (
          <span className="text-slate-400 dark:text-slate-500">
            {quien} <Hora en={new Date(confirmacion.en)} />
          </span>
        )}
      </span>
    </p>
  );
}
