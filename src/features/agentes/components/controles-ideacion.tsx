"use client";

import type { ReactNode } from "react";
import { BookmarkPlus, ChevronDown, Loader2, MessagesSquare, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import type { MensajeFase } from "@/db/schema";
import { CHIP } from "@/features/conversaciones/components/piezas-hilo";
import { cn } from "@/lib/utils";
import type { ModoChat } from "../hilo";

const SUGERENCIAS = ["Enfocarse en la zona rural", "Priorizar el componente de dotación", "Revisar qué modalidad aplica"] as const;

/** Desde este largo, lo escrito parecen indicaciones para idear y no una pregunta. */
const TEXTO_LARGO = 200;

/** Suma una sugerencia a lo escrito, sin repetirla. */
export function sumarSugerencia(escrito: string, sugerencia: string): string {
  const base = escrito.trim();
  if (!base) return sugerencia;
  if (base.toLowerCase().includes(sugerencia.toLowerCase())) return escrito;
  return `${base}. ${sugerencia}`;
}

/** Lo que se puede hacer con la idea además de escribirle a Hugo: lanzarla, dejar que decida o ver los formatos. */
export function BotonesIdeacion({
  modo,
  textoIdear,
  pendiente,
  accionFormatos,
  onIdear,
  onQueDecida,
  onSugerencia,
}: {
  modo: ModoChat;
  textoIdear: string;
  pendiente: boolean;
  accionFormatos?: ReactNode;
  onIdear: () => void;
  onQueDecida: () => void;
  onSugerencia: (sugerencia: string) => void;
}) {
  if (modo === "preguntas") {
    return (
      <button type="button" onClick={onQueDecida} disabled={pendiente} className={CHIP}>
        <Sparkles size={11} />
        Que Hugo decida
      </button>
    );
  }
  if (modo === "conversar") return accionFormatos;
  if (modo !== "idear") return null;
  return (
    <>
      <button
        type="button"
        onClick={onIdear}
        disabled={pendiente}
        className="boton-marca inline-flex cursor-pointer items-center gap-1 px-3 py-1 text-[11px] font-semibold disabled:opacity-60"
      >
        <Sparkles size={12} />
        {textoIdear}
      </button>
      {SUGERENCIAS.map((s) => (
        <button key={s} type="button" disabled={pendiente} onClick={() => onSugerencia(s)} className={CHIP}>
          + {s}
        </button>
      ))}
    </>
  );
}

/** Lo que conviene saber antes de escribir: que Hugo trabaja en otro chat, que el expediente sigue en lectura o que Enviar no idea. */
export function AvisosIdeacion({
  modo,
  otroChat,
  avisoExpediente,
  escrito,
  textoIdear,
  centrado,
}: {
  modo: ModoChat;
  /** El chat donde está la corrida, si no es este. */
  otroChat: { titulo: string; abrir: () => void } | null;
  avisoExpediente: string | null;
  escrito: string;
  textoIdear: string;
  /** En la bienvenida a pantalla completa. */
  centrado: boolean;
}) {
  const linea = "px-1 text-[11px] text-slate-600 dark:text-slate-300";
  return (
    <>
      {otroChat && (modo === "trabajando" || modo === "preguntas_en_otro_hilo") && (
        <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", linea, centrado && "order-4 justify-center")}>
          <MessagesSquare size={12} className="shrink-0" aria-hidden />
          <span>
            {modo === "trabajando" ? "Hugo está ideando una versión nueva" : "Hugo espera tus respuestas"} en «{otroChat.titulo}».
          </span>
          <button
            type="button"
            onClick={otroChat.abrir}
            className="cursor-pointer font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
          >
            Ir al chat
          </button>
        </p>
      )}
      {avisoExpediente && (
        <p role="status" className={cn("flex items-start gap-2", linea, centrado && "order-4")}>
          <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin" aria-hidden />
          {avisoExpediente}
        </p>
      )}
      {modo === "idear" && escrito.trim().length > TEXTO_LARGO && (
        <p className={cn(linea, centrado && "order-4 text-center")}>
          Enviar solo le escribe a Hugo. Para armar la idea con este texto, pulsa «{textoIdear}».
        </p>
      )}
    </>
  );
}

/** Lo que una respuesta dejó en la idea además de cambiar la ficha: datos para la investigación y el dictamen del validador. */
export function NotasDeIdea({ mensaje: { hallazgos, validacion } }: { mensaje: Pick<MensajeFase, "hallazgos" | "validacion"> }) {
  const pasa = validacion?.dictamen.pasa;
  const Icono = pasa ? ShieldCheck : ShieldAlert;
  return (
    <>
      {hallazgos && hallazgos.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <BookmarkPlus size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden />
          <span>Sumé {hallazgos.length === 1 ? "un dato" : `${hallazgos.length} datos`} con su fuente a la investigación de la idea.</span>
        </p>
      )}
      {validacion && (
        // Con observaciones graves sale abierto. Si pasó, nadie tiene que leerlo para seguir.
        <details open={!pasa} className="group">
          <summary className="flex cursor-pointer list-none items-start gap-1.5 [&::-webkit-details-marker]:hidden">
            <Icono
              size={15}
              className={cn("mt-[3px] shrink-0", pasa ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}
              aria-hidden
            />
            <span>
              {pasa ? "El validador revisó la ficha y la dio por buena." : "El validador revisó la ficha y dejó observaciones graves."}{" "}
              <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                Dictamen
                <ChevronDown size={13} className="ml-0.5 inline-block align-[-2px] transition-transform group-open:rotate-180" aria-hidden />
              </span>
            </span>
          </summary>
          <p className="mt-1.5 pl-[21px] text-slate-600 dark:text-slate-300">{validacion.dictamen.resumen}</p>
        </details>
      )}
    </>
  );
}
