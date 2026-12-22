"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useRealtime } from "inngest/react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { ThoughtLine } from "@/components/ui/thought-line";
import { SigueTrabajando } from "@/features/conversaciones/components/sigue-trabajando";
import { listoEnVivoSchema, textoEnVivoSchema, trabajoEnVivoSchema } from "@/features/conversaciones/canal";
import { canalHiloIdea } from "../canal";
import { tokenHiloIdea } from "../actions";

const TOPICOS = ["texto", "trabajo", "listo"] as const;

/**
 * Lo que Hugo va buscando, leyendo y escribiendo mientras contesta un mensaje
 * del hilo. Cuando la respuesta queda guardada, refresca la página para
 * mostrarla como mensaje.
 * Si el canal no conecta, se queda en "contestando" y el refresco periódico
 * del hilo trae la respuesta.
 */
export function RespuestaEnVivo({ canalId, mensajeId }: { canalId: string; mensajeId: string }) {
  const router = useRouter();
  const canal = useMemo(() => canalHiloIdea(canalId), [canalId]);
  const token = useCallback(() => tokenHiloIdea(canalId), [canalId]);
  const { messages } = useRealtime({ channel: canal, topics: TOPICOS, token, historyLimit: 20 });

  // Solo cuenta lo que responde a este mensaje: el canal puede traer respuestas anteriores.
  let texto: string | undefined;
  let pasos: string[] = [];
  let listo = false;
  for (const m of messages.all) {
    if (m.topic === "texto") {
      const dato = textoEnVivoSchema.safeParse(m.data);
      if (dato.success && dato.data.mensajeId === mensajeId) texto = dato.data.texto;
    } else if (m.topic === "trabajo") {
      const dato = trabajoEnVivoSchema.safeParse(m.data);
      if (dato.success && dato.data.mensajeId === mensajeId) pasos = dato.data.pasos;
    } else if (m.topic === "listo") {
      listo ||= listoEnVivoSchema.safeParse(m.data).data?.mensajeId === mensajeId;
    }
  }

  useEffect(() => {
    if (listo) router.refresh();
  }, [listo, router]);

  const linea = (
    <ThoughtLine
      label={pasos.length > 0 ? `${pasos.at(-1)}…` : "Hugo está contestando…"}
      doneLabel={pasos.length === 1 ? "1 paso" : `${pasos.length} pasos`}
      steps={pasos}
      working={!texto}
      defaultOpen={false}
      fontSize={14}
      showTimer={false}
      className="text-slate-500 dark:text-slate-400"
    />
  );
  if (!texto) return linea;
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100" aria-live="polite" aria-busy={!listo}>
      {pasos.length > 0 && linea}
      <MarkdownIA>{texto}</MarkdownIA>
      {!listo && <SigueTrabajando />}
    </div>
  );
}
