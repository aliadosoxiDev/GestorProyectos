"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useRealtime } from "inngest/react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { CLASE_TARJETA_HUGO, HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ESTILO_CAMPO_VIVO, OrbeViajero } from "@/components/hugo/orbe-viajero";
import { cn } from "@/lib/utils";
import { avanceEnVivoSchema, borradorEnVivoSchema, canalCorridaIdea, extraccionEnVivoSchema } from "../canal";
import { tokenCorridaIdea } from "../actions";
import { quitarCitas } from "../domain/citas";
import { BORRADOR_VACIO, caracteresBorrador, describirAvance, describirExtraccion, leerBorrador, recortarBorrador, type Borrador } from "../domain/borrador";
import { TARJETA_INTERNA } from "./estilos-perfil";

const TOPICOS = ["borrador", "avance", "extraccion"] as const;

/** Letras por segundo como mínimo, y en cuánto alcanza lo que ya llegó. */
const VELOCIDAD_MINIMA = 60;
const ALCANCE_S = 1.5;

/** Color de las tarjetas que en la ficha final lo tienen. Las demás van neutras. */
const TARJETA_DE: Record<string, { caja: string; titulo: string }> = {
  problema: {
    caja: "rounded-xl border border-amber-200/80 bg-amber-50/45 p-4 dark:border-amber-500/20 dark:bg-amber-950/15",
    titulo: "text-amber-800 dark:text-amber-300",
  },
  objetivoGeneral: {
    caja: "rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/15",
    titulo: "text-emerald-800 dark:text-emerald-300",
  },
  vinculoEmergencia: {
    caja: "rounded-xl border border-violet-200/80 bg-violet-50/45 p-4 dark:border-violet-500/20 dark:bg-violet-950/20",
    titulo: "text-violet-800 dark:text-violet-300",
  },
};
const ANCHO_COMPLETO = new Set(["problema", "alternativa", "vinculoEmergencia", "vacios"]);

/**
 * La idea mientras Hugo trabaja: el estado arriba y, cuando empieza a escribir
 * el perfil, la ficha llenándose campo por campo con su orbe como cursor, como
 * cuando edita un campo desde el hilo. `ronda` es null mientras no escribe.
 * Si el canal no conecta, queda solo el estado, como antes.
 */
export function FichaEnCurso({
  ideacionId,
  ronda,
  escribiendo,
  etiqueta,
}: {
  ideacionId: string;
  ronda: number | null;
  /** Si sigue escribiendo. En la validación el borrador queda quieto, sin orbe. */
  escribiendo: boolean;
  etiqueta: string;
}) {
  const canal = useMemo(() => canalCorridaIdea(ideacionId), [ideacionId]);
  const token = useCallback(() => tokenCorridaIdea(ideacionId), [ideacionId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 2, enabled: escribiendo || ronda !== null });

  // Lo último de cada tema, si es de esta ronda: el canal trae también lo de rondas anteriores.
  const ultimoBorrador = borradorEnVivoSchema.safeParse(messages.byTopic.borrador?.data);
  const crudo = ultimoBorrador.success && ultimoBorrador.data.ronda === ronda ? ultimoBorrador.data.borrador : null;
  const ultimoAvance = avanceEnVivoSchema.safeParse(messages.byTopic.avance?.data);
  const ultimaExtraccion = extraccionEnVivoSchema.safeParse(messages.byTopic.extraccion?.data);
  // Antes de la primera ronda Hugo espera el texto del expediente. Después cuenta lo que hace el modelo.
  const avance = !escribiendo ? null
    : ronda === null ? (ultimaExtraccion.success ? describirExtraccion(ultimaExtraccion.data) : null)
    : ultimoAvance.success && ultimoAvance.data.ronda === ronda ? describirAvance(ultimoAvance.data) : null;
  const borrador = useMemo(() => (crudo === null ? BORRADOR_VACIO : leerBorrador(crudo)), [crudo]);
  const visible = useEscritura(borrador);
  const hayBorrador = ronda !== null && caracteresBorrador(borrador) > 0;

  return (
    <div className="space-y-4">
      <div className={cn(CLASE_TARJETA_HUGO, "space-y-2 p-5")}>
        <AutoRefresco activo />
        <HaloHugo className="opacity-35 dark:opacity-75" />
        <div className="flex items-start gap-3">
          <OrbeHugo className="mt-0.5 size-6 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              <Loader2 size={14} className="animate-spin text-blue-600 dark:text-blue-400" />
              {etiqueta}
            </p>
            {hayBorrador || !avance ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {hayBorrador
                  ? "Hugo escribe el perfil aquí abajo. Al terminar, el validador lo revisa antes de dejarlo para tu revisión."
                  : "Al terminar la investigación y la validación verás aquí el perfil MGA completo. También puedes seguir cada paso en el panel de Hugo."}
              </p>
            ) : (
              <div className="space-y-1.5" aria-live="polite">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-slate-600 dark:text-slate-300">
                  <span>{avance.texto}</span>
                  {avance.detalle && <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500">{avance.detalle}</span>}
                </p>
                <div
                  role="progressbar"
                  aria-label={avance.porcentaje !== null ? avance.texto : "Hugo está procesando el siguiente paso"}
                  {...(avance.porcentaje !== null ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": avance.porcentaje } : {})}
                  className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10"
                >
                  {avance.porcentaje !== null ? (
                    <div
                      className="h-full rounded-full bg-blue-500 transition-[width] duration-700 ease-out dark:bg-blue-400"
                      style={{ width: `${avance.porcentaje}%` }}
                    />
                  ) : (
                    <div className="h-full w-full animate-pulse rounded-full bg-blue-500/45 dark:bg-blue-400/45" />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {hayBorrador && <FichaBorrador borrador={visible} escribiendo={escribiendo} />}
    </div>
  );
}

/**
 * Escribe el borrador de a poco aunque llegue a saltos: avanza más rápido
 * cuanto más le falta, para alcanzar lo recibido en `ALCANCE_S`.
 */
function useEscritura(borrador: Borrador): Borrador {
  const reducir = useReducedMotion();
  const [mostrados, setMostrados] = useState(0);
  const objetivo = useRef(0);
  const total = caracteresBorrador(borrador);
  useEffect(() => {
    objetivo.current = total;
  }, [total]);

  useEffect(() => {
    if (reducir) return;
    let antes = performance.now();
    let id = requestAnimationFrame(function paso(ahora) {
      const dt = (ahora - antes) / 1000;
      antes = ahora;
      setMostrados((m) => {
        const meta = objetivo.current;
        // Una versión nueva arranca más corta: se reescribe desde donde alcance.
        if (m >= meta) return Math.min(m, meta);
        return Math.min(meta, m + Math.max(VELOCIDAD_MINIMA, (meta - m) / ALCANCE_S) * dt);
      });
      id = requestAnimationFrame(paso);
    });
    return () => cancelAnimationFrame(id);
  }, [reducir]);

  return reducir ? borrador : recortarBorrador(borrador, Math.floor(mostrados));
}

/** El texto donde va Hugo: resaltado, con cursor y el ancla que sigue el orbe. */
function Texto({ texto, ultimo, escribiendo }: { texto: string; ultimo: boolean; escribiendo: boolean }) {
  if (!ultimo || !escribiendo) return <>{quitarCitas(texto)}</>;
  return (
    <span className={cn("rounded-sm box-decoration-clone", ESTILO_CAMPO_VIVO.escribiendo)}>
      {quitarCitas(texto)}
      <span aria-hidden="true" className="ml-px inline-block h-[1.05em] w-[1.5px] translate-y-[0.18em] bg-blue-500 dark:bg-blue-400" />
      <span data-ancla-hugo="" aria-hidden="true" className="inline-block w-0" />
    </span>
  );
}

function FichaBorrador({ borrador, escribiendo }: { borrador: Borrador; escribiendo: boolean }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const { nombre, resumen, preguntas, campos } = borrador;
  // Dónde va escribiendo: el último texto en el orden de la ficha.
  const ultimoCampo = campos.at(-1)?.clave ?? null;
  const ultimo = ultimoCampo ? "campo" : preguntas.length > 0 ? "preguntas" : resumen ? "resumen" : "nombre";

  return (
    <div ref={contenedor} className="relative space-y-6" aria-live="polite" aria-busy={escribiendo}>
      <OrbeViajero contenedor={contenedor} visible={escribiendo} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            <Sparkles size={12} />
            Perfil MGA
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
            {escribiendo && <span className="size-1.5 animate-pulse rounded-full bg-blue-500" aria-hidden="true" />}
            {escribiendo ? "Borrador en escritura" : "Borrador en validación"}
          </span>
        </div>
        <div className="space-y-1.5">
          {nombre ? (
            <h3 className="text-lg leading-snug font-semibold text-slate-900 dark:text-slate-100">
              <Texto texto={nombre} ultimo={ultimo === "nombre"} escribiendo={escribiendo} />
            </h3>
          ) : (
            <div className="h-6 w-2/3 animate-pulse rounded-md bg-slate-200/70 dark:bg-white/10" />
          )}
          {resumen && (
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <Texto texto={resumen} ultimo={ultimo === "resumen"} escribiendo={escribiendo} />
            </p>
          )}
        </div>
      </div>

      {preguntas.length > 0 && (
        <div className={TARJETA_INTERNA}>
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Preguntas para el equipo</h4>
          <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {preguntas.map((p, i) => (
              <li key={i}>
                <Texto texto={p} ultimo={ultimo === "preguntas" && i === preguntas.length - 1} escribiendo={escribiendo} />
              </li>
            ))}
          </ol>
        </div>
      )}

      {campos.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {campos.map((c) => {
            const estilo = TARJETA_DE[c.clave];
            const esUltimo = c.clave === ultimoCampo;
            return (
              <div key={c.clave} className={cn(estilo?.caja ?? TARJETA_INTERNA, ANCHO_COMPLETO.has(c.clave) && "md:col-span-2")}>
                <h4
                  className={cn(
                    "text-xs font-semibold tracking-wide uppercase",
                    estilo?.titulo ?? "text-slate-500 dark:text-slate-400",
                  )}
                >
                  {c.titulo}
                </h4>
                {c.lista ? (
                  <ol className="mt-2 space-y-2">
                    {c.textos.map((t, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-semibold tabular-nums text-slate-500 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
                          {i + 1}
                        </span>
                        <span>
                          <Texto texto={t} ultimo={esUltimo && i === c.textos.length - 1} escribiendo={escribiendo} />
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    <Texto texto={c.textos[0]} ultimo={esUltimo} escribiendo={escribiendo} />
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {escribiendo && <div className={cn(TARJETA_INTERNA, "h-20 animate-pulse")} aria-hidden="true" />}
    </div>
  );
}
