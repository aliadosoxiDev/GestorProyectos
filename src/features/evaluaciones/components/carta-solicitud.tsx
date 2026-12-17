"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Mail } from "lucide-react";
import { textoPlano } from "../domain/texto-plano";
import { TextoIA } from "./texto-ia";

type EstadoCopia = "inactivo" | "copiado" | "error";

/** Borrador de carta a la entidad, plegable y con opción de copiar. */
export function CartaSolicitud({ id, texto }: { id: string; texto: string }) {
  const [abierta, setAbierta] = useState(false);
  const [copia, setCopia] = useState<EstadoCopia>("inactivo");
  const temporizador = useRef<number | null>(null);

  useEffect(() => () => {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
  }, []);

  // Quien llega desde el enlace del resumen viene a leerla: se despliega sola.
  useEffect(() => {
    const abrirSiEsDestino = () => {
      if (window.location.hash === `#${id}`) setAbierta(true);
    };
    abrirSiEsDestino();
    window.addEventListener("hashchange", abrirSiEsDestino);
    return () => window.removeEventListener("hashchange", abrirSiEsDestino);
  }, [id]);

  const copiar = async () => {
    let resultado: EstadoCopia;
    try {
      // Sin marcas de Markdown: la carta se pega en un correo o un documento.
      await navigator.clipboard.writeText(textoPlano(texto));
      resultado = "copiado";
    } catch {
      resultado = "error";
      // Muestra el texto completo para que se pueda copiar a mano.
      setAbierta(true);
    }
    setCopia(resultado);
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setCopia("inactivo"), resultado === "error" ? 4000 : 2000);
  };

  return (
    <section id={id} className="scroll-mt-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <Mail size={15} className="text-slate-700 dark:text-slate-300" />
          <h3>Borrador de carta a la entidad</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copiar}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {copia === "copiado" ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={13} />}
            <span>{copia === "copiado" ? "Copiado" : "Copiar"}</span>
          </button>
          <button
            type="button"
            aria-expanded={abierta}
            onClick={() => setAbierta((valor) => !valor)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            <span>{abierta ? "Ocultar" : "Mostrar"}</span>
            {abierta ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>
      <p role="status" className="text-xs text-red-700 empty:hidden dark:text-red-400">
        {copia === "error" ? "No se pudo copiar. Selecciona el texto y cópialo manualmente." : ""}
      </p>
      {abierta ? (
        <TextoIA texto={texto} className="rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 dark:bg-white/[0.04] dark:text-slate-200" />
      ) : (
        <p className="line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{textoPlano(texto)}</p>
      )}
    </section>
  );
}
