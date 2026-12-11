"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useRealtime } from "inngest/react";
import { MarkdownIA } from "@/components/markdown-ia";
import { ThoughtLine } from "@/components/ui/thought-line";
import { canalHiloIdea, listoEnVivoSchema, textoEnVivoSchema } from "../canal";
import { tokenHiloIdea } from "../actions";

const TOPICOS = ["texto", "listo"] as const;

/**
 * Lo que Hugo va escribiendo mientras contesta un mensaje del hilo. Cuando la
 * respuesta queda guardada, refresca la página para mostrarla como mensaje.
 * Si el canal no conecta, se queda en "contestando" y el refresco periódico
 * del hilo trae la respuesta.
 */
export function RespuestaEnVivo({ ideacionId, mensajeId }: { ideacionId: string; mensajeId: string }) {
  const router = useRouter();
  const canal = useMemo(() => canalHiloIdea(ideacionId), [ideacionId]);
  const token = useCallback(() => tokenHiloIdea(ideacionId), [ideacionId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 20 });

  // Solo cuenta lo que responde a este mensaje: el canal puede traer respuestas anteriores.
  let texto: string | undefined;
  let listo = false;
  for (const m of messages.all) {
    if (m.topic === "texto") {
      const dato = textoEnVivoSchema.safeParse(m.data);
      if (dato.success && dato.data.mensajeId === mensajeId) texto = dato.data.texto;
    } else if (m.topic === "listo") {
      listo ||= listoEnVivoSchema.safeParse(m.data).data?.mensajeId === mensajeId;
    }
  }

  useEffect(() => {
    if (listo) router.refresh();
  }, [listo, router]);

  if (!texto) {
    return <ThoughtLine label="Hugo está contestando…" working fontSize={13} showTimer={false} className="text-slate-500 dark:text-slate-400" />;
  }
  return (
    <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-200" aria-live="polite" aria-busy={!listo}>
      <MarkdownIA>{texto}</MarkdownIA>
    </div>
  );
}
