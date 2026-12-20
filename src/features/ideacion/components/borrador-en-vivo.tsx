"use client";

import { useCallback, useMemo } from "react";
import { useRealtime } from "inngest/react";
import { borradorEnVivoSchema, canalCorridaIdea } from "../canal";
import { tokenCorridaIdea } from "../actions";
import { seccionesBorrador } from "../domain/borrador";

const TOPICOS = ["borrador"] as const;

/**
 * El perfil que Hugo va escribiendo en una ronda de la ideación, campo por
 * campo, para que el equipo vea que avanza. Solo cuenta el borrador de esta
 * ronda. Al terminar, el perfil guardado aparece en la ficha y esto se quita.
 * Si el canal no conecta, no muestra nada y la línea de trabajo sigue igual.
 */
export function BorradorEnVivo({ ideacionId, ronda }: { ideacionId: string; ronda: number }) {
  const canal = useMemo(() => canalCorridaIdea(ideacionId), [ideacionId]);
  const token = useCallback(() => tokenCorridaIdea(ideacionId), [ideacionId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 1 });

  let borrador: unknown = null;
  for (const m of messages.all) {
    const dato = borradorEnVivoSchema.safeParse(m.data);
    if (dato.success && dato.data.ronda === ronda) borrador = dato.data.borrador;
  }
  const secciones = seccionesBorrador(borrador);
  if (secciones.length === 0) return null;

  return (
    <div
      className="space-y-3 rounded-xl border border-slate-200 bg-white/70 p-4 text-sm leading-relaxed text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
      aria-live="polite"
      aria-busy
    >
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />
        {ronda === 1 ? "Hugo está escribiendo el perfil" : `Hugo está escribiendo la versión ${ronda}`}
      </p>
      <dl className="space-y-2.5">
        {secciones.map((s, i) => {
          const ultima = i === secciones.length - 1;
          return (
            <div key={s.titulo}>
              <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">{s.titulo}</dt>
              {s.textos.length === 1 ? (
                <dd>
                  {s.textos[0]}
                  {ultima && <Cursor />}
                </dd>
              ) : (
                <dd>
                  <ul className="list-disc space-y-1 ps-5">
                    {s.textos.map((t, j) => (
                      <li key={j}>
                        {t}
                        {ultima && j === s.textos.length - 1 && <Cursor />}
                      </li>
                    ))}
                  </ul>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function Cursor() {
  return <span className="ms-0.5 inline-block h-3.5 w-px animate-pulse bg-slate-500 align-middle dark:bg-slate-400" aria-hidden />;
}
