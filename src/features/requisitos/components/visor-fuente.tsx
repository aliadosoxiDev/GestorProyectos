"use client";

import { DownloadIcon, FileSearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { RubberSegment } from "@/components/ui/rubber-segment";
import type { Catalogo } from "@/features/proyectos/catalogo";
import type { Bloque } from "../fuente";
import type { FuenteVisor } from "../server/fuentes";
import { useFuente, type Seleccion } from "./espacio-requisitos";
import { hrefCatalogo } from "./selector-catalogo";

/**
 * El documento de la ART de donde sale la lista: la lista de verificación y
 * la normativa de la modalidad. Muestra el texto extraído o el archivo
 * original tal cual, y ofrece descargarlo. Cada numeral del texto de la lista
 * lleva los códigos de los requisitos que salen de él.
 */
export function VisorFuente({
  catalogo,
  fuentes,
  listaId,
  actual,
  bloques,
}: {
  catalogo: Catalogo;
  fuentes: FuenteVisor[];
  listaId: string | null;
  actual: string | null;
  bloques: Bloque[];
}) {
  const router = useRouter();
  const [cargando, startTransition] = useTransition();
  // Mientras llega el documento nuevo, la pestaña se queda en lo elegido.
  const [abierta, setAbierta] = useOptimistic(actual);
  const contexto = useFuente();
  const contenedor = useRef<HTMLDivElement>(null);
  /** Numeral al que hay que llevar el visor cuando la lista esté abierta. */
  const pendiente = useRef<string | null>(null);

  const codigosPorNumeral = useMemo(() => {
    const mapa = new Map<string, string[]>();
    for (const [codigo, numeral] of Object.entries(contexto?.numerales ?? {})) {
      if (numeral) mapa.set(numeral, [...(mapa.get(numeral) ?? []), codigo]);
    }
    return mapa;
  }, [contexto?.numerales]);

  const abrir = (id: string) =>
    startTransition(() => {
      setAbierta(id);
      router.replace(`${hrefCatalogo(catalogo)}&${new URLSearchParams({ fuente: id })}`, { scroll: false });
    });

  const seleccion = contexto?.seleccion ?? null;
  const numeralElegido = seleccion ? contexto?.numerales[seleccion.codigo] : null;

  // El texto enlaza los numerales con los requisitos. El original se ve como lo
  // publicó la ART y se queda abierto hasta que se elige otro requisito en la
  // lista, que vuelve al texto para mostrar su numeral.
  const [originalDesde, setOriginalDesde] = useState<{ seleccion: Seleccion | null } | null>(null);
  const modo = originalDesde && originalDesde.seleccion === seleccion ? "original" : "texto";
  const cambiarModo = (m: "texto" | "original") => setOriginalDesde(m === "original" ? { seleccion } : null);

  // Elegir un requisito en la lista abre la lista de la ART en su numeral.
  useEffect(() => {
    if (!seleccion || seleccion.origen !== "lista" || !numeralElegido) return;
    pendiente.current = numeralElegido;
    if (actual !== listaId && listaId) abrir(listaId);
    // `abrir` cambia en cada render y no debe volver a disparar el efecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);

  useEffect(() => {
    const numeral = pendiente.current;
    if (!numeral || actual !== listaId || !contenedor.current) return;
    const fila = contenedor.current.querySelector<HTMLElement>(`[data-numeral="${numeral}"]`);
    if (fila) contenedor.current.scrollTo({ top: fila.offsetTop - 12, behavior: "smooth" });
    pendiente.current = null;
  }, [seleccion, actual, listaId, bloques, modo]);

  const documento = fuentes.find((f) => f.id === abierta);

  if (!documento) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500 shadow-sm dark:border-white/10 dark:bg-[#121824] dark:text-slate-400">
        La biblioteca de referencia no tiene los documentos de esta lista.
      </section>
    );
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100svh-4rem)] dark:border-white/10 dark:bg-[#121824]">
      <div className="space-y-3 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {fuentes.length > 1 ? (
            <RubberSegment
              aria-label="Documento fuente"
              size="sm"
              items={fuentes.map((f) => ({ value: f.id, label: f.etiqueta }))}
              value={documento.id}
              onChange={abrir}
            />
          ) : (
            <span />
          )}
          <RubberSegment
            aria-label="Cómo ver el documento"
            size="sm"
            items={[
              { value: "texto" as const, label: "Texto" },
              { value: "original" as const, label: "Original" },
            ]}
            value={modo}
            onChange={cambiarModo}
          />
        </div>
        <div className="flex items-start gap-x-3">
          <FileSearchIcon size={15} className="mt-0.5 shrink-0 text-slate-700 dark:text-slate-300" />
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">{documento.titulo}</h2>
            <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
              {documento.version && <span>Versión {documento.version}</span>}
              <span>{modo === "texto" ? "Texto extraído del original" : "Archivo original"}</span>
            </p>
          </div>
          <Button variant="outline" size="sm" render={<a href={`/api/referencia/${documento.id}`} />} nativeButton={false}>
            <DownloadIcon />
            Original {documento.extension}
          </Button>
        </div>
      </div>

      {modo === "original" ? (
        <iframe
          key={documento.id}
          src={`/api/referencia/${documento.id}/vista`}
          title={`Original de ${documento.titulo}`}
          className={`h-[70svh] w-full flex-1 bg-white lg:h-auto ${cargando ? "opacity-60 transition-opacity" : ""}`}
        />
      ) : (
        <div
          ref={contenedor}
          className={`scroll-sutil relative max-h-[70svh] flex-1 space-y-2 overflow-y-auto px-4 py-4 lg:max-h-none ${
            cargando ? "opacity-60 transition-opacity" : ""
          }`}
        >
          {bloques.map((b, i) => (
            <BloqueFuente
              key={i}
              bloque={b}
              codigos={b.tipo === "fila" && b.numeral && documento.id === listaId ? (codigosPorNumeral.get(b.numeral) ?? []) : []}
              resaltado={b.tipo === "fila" && !!b.numeral && b.numeral === numeralElegido && documento.id === listaId}
              elegido={seleccion?.codigo ?? null}
              onCodigo={(codigo) => {
                contexto?.seleccionar({ codigo, origen: "visor" });
                document.getElementById(`requisito-${codigo}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function BloqueFuente({
  bloque: b,
  codigos,
  resaltado,
  elegido,
  onCodigo,
}: {
  bloque: Bloque;
  codigos: string[];
  resaltado: boolean;
  elegido: string | null;
  onCodigo: (codigo: string) => void;
}) {
  if (b.tipo === "titulo") {
    return <h3 className="pt-2 text-[13px] font-semibold text-slate-800 dark:text-slate-100">{b.texto}</h3>;
  }
  if (b.tipo === "pagina") {
    return (
      <p className="pt-3 text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{b.texto}</p>
    );
  }
  if (b.tipo === "parrafo") {
    return <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">{b.texto}</p>;
  }

  const [principal, ...resto] = b.celdas;
  return (
    <div
      data-numeral={b.numeral ?? undefined}
      className={`rounded-lg px-3 py-2 transition-colors ${
        resaltado ? "bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-500/10 dark:ring-blue-400/30" : b.numeral ? "bg-slate-50 dark:bg-white/3" : ""
      }`}
    >
      {codigos.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {codigos.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onCodigo(c)}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                c === elegido
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 dark:bg-white/10 dark:text-slate-300 dark:ring-white/10 dark:hover:text-white"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">{principal}</p>
      {resto.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
          {resto.map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </p>
      )}
    </div>
  );
}
