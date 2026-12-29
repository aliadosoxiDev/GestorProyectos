"use client";

import { useState } from "react";
import { Check, CircleCheck, Loader2, PencilLine } from "lucide-react";
import type { AccionMensajeFase, CambioPropuesto } from "@/db/schema";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { CHIP, Hora } from "@/features/conversaciones/components/piezas-hilo";
import { LineaBloqueo } from "@/features/proyectos/components/pedirle-a-hugo";
import type { CorreccionPropuesta } from "../schemas";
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

const AVISO_ALCANCE: Record<NonNullable<AccionMensajeFase["alcance"]>, string> = {
  propuesto: "También hay un cambio de alcance por confirmar. Confírmalo antes en la carpeta Alcance, para que la idea salga con él.",
  "sin-proponer": "Esto cambia qué cubre el proyecto, pero falta el listado de sedes para actualizar el alcance. Solo lo sabrá la idea, no el presupuesto ni los certificados.",
};

/** Los datos que cambian, uno por fila. Tocar «Queda» lo corrige sin volver a pasar por Hugo. */
function TablaCambios({
  cambios,
  valores,
  onCambiar,
  bloqueada,
}: {
  cambios: readonly CambioPropuesto[];
  valores: Readonly<Record<number, string>>;
  onCambiar: (fila: number, valor: string) => void;
  bloqueada: boolean;
}) {
  return (
    <div className="space-y-1">
      <p className="font-medium text-slate-500 dark:text-slate-400">Qué cambia. Si un dato está mal, corrígelo aquí mismo.</p>
      <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 dark:border-white/10">
        <table className="w-full table-fixed text-left text-xs">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr className="border-b border-slate-200 dark:border-white/10">
              <th className="w-[34%] px-2.5 py-1.5 font-medium">Dato</th>
              <th className="w-[26%] px-2.5 py-1.5 font-medium">Hoy</th>
              <th className="px-2.5 py-1.5 font-medium">Queda</th>
            </tr>
          </thead>
          <tbody>
            {cambios.map((c, i) => (
              <tr key={i} className="border-b border-slate-100 align-top break-words last:border-0 dark:border-white/5">
                <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200">
                  {c.dato}
                  {c.fuente && <span className="block text-[11px] text-slate-400 dark:text-slate-500">{c.fuente}</span>}
                </td>
                <td className="px-2.5 py-1.5 text-slate-500 dark:text-slate-400">{c.antes ?? "Sin dato"}</td>
                <td className="px-1.5 py-1">
                  <textarea
                    aria-label={`Cómo queda ${c.dato}`}
                    value={valores[i] ?? c.despues}
                    onChange={(e) => onCambiar(i, e.target.value)}
                    disabled={bloqueada}
                    maxLength={400}
                    rows={1}
                    className="field-sizing-content w-full resize-none rounded-md border border-slate-200 bg-transparent px-1.5 py-1 font-medium text-slate-900 hover:border-slate-300 focus:border-blue-500 focus:outline-none dark:border-white/10 dark:text-slate-100 dark:hover:border-white/20"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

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
  onConfirmar?: (correcciones: CorreccionPropuesta[]) => void;
  /** Escribe en el compositor, sin mandarlo. */
  onAjustar?: (texto: string) => void;
  confirmando: boolean;
  /** Hay otra confirmación o acción en curso en el hilo. */
  ocupado?: boolean;
}) {
  const tarjeta = TARJETA_PROPUESTA[accion.tipo];
  const nota = accion.indicaciones;
  const cambios = accion.cambios ?? [];
  const [valores, setValores] = useState<Record<number, string>>({});
  const correcciones = cambios.flatMap((c, fila) => {
    const valor = valores[fila]?.trim();
    return valor && valor !== c.despues ? [{ fila, valor }] : [];
  });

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
        {accion.alcance && <p className="leading-relaxed text-amber-700 dark:text-amber-400">{AVISO_ALCANCE[accion.alcance]}</p>}
        {cambios.length > 0 && (
          <TablaCambios
            cambios={cambios}
            valores={valores}
            onCambiar={(fila, valor) => setValores((v) => ({ ...v, [fila]: valor }))}
            bloqueada={confirmando || ocupado}
          />
        )}
        {nota && cambios.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium text-slate-500 dark:text-slate-400">Indicaciones completas</summary>
            <p className="mt-1 max-h-40 overflow-y-auto leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-200">{nota}</p>
          </details>
        )}
        {nota && cambios.length === 0 && (
          <div className="space-y-0.5">
            <p className="font-medium text-slate-500 dark:text-slate-400">{accion.tipo === "redactar" || accion.tipo === "idear" ? "Indicaciones" : "Nota de la revisión"}</p>
            <p className="max-h-40 overflow-y-auto leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-200">{nota}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onConfirmar(correcciones)}
            disabled={confirmando || ocupado}
            className={esCompromiso(accion.tipo) ? BOTON_AGENTE.aprobar : BOTON_AGENTE.primario}
          >
            {confirmando ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            {correcciones.length > 0 ? `${tarjeta.confirmar} con ${correcciones.length === 1 ? "tu corrección" : "tus correcciones"}` : tarjeta.confirmar}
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
