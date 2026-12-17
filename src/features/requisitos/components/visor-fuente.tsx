"use client";

import { DownloadIcon, FileSearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { BloqueDocumento } from "@/components/documentos/bloque-documento";
import { CargaDocumento } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RubberSegment } from "@/components/ui/rubber-segment";
import type { Catalogo } from "@/features/catalogos/catalogo";
import type { Bloque } from "@/lib/bloques-de-texto";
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
        <Original key={documento.id} documento={documento} cargando={cargando} />
      ) : (
        <div
          ref={contenedor}
          className={`scroll-sutil relative max-h-[70svh] flex-1 space-y-2 overflow-y-auto px-4 py-4 lg:max-h-none ${
            cargando ? "opacity-60 transition-opacity" : ""
          }`}
        >
          {bloques.map((bloque, i) => {
            const numeral = bloque.tipo === "fila" && documento.id === listaId ? bloque.numeral : null;
            const codigos = numeral ? (codigosPorNumeral.get(numeral) ?? []) : [];

            return (
              <BloqueDocumento
                key={i}
                bloque={bloque}
                resaltado={Boolean(numeral && numeral === numeralElegido)}
                encabezadoFila={codigos.length > 0 && (
                  <div className="mb-1 flex flex-wrap gap-1">
                    {codigos.map((codigo) => (
                      <button
                        key={codigo}
                        type="button"
                        onClick={() => {
                          contexto?.seleccionar({ codigo, origen: "visor" });
                          document.getElementById(`requisito-${codigo}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                          codigo === seleccion?.codigo
                            ? "bg-blue-600 text-white"
                            : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 dark:bg-white/10 dark:text-slate-300 dark:ring-white/10 dark:hover:text-white"
                        }`}
                      >
                        {codigo}
                      </button>
                    ))}
                  </div>
                )}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

function Original({ documento, cargando }: { documento: FuenteVisor; cargando: boolean }) {
  const [listo, setListo] = useState(false);
  return (
    <div className="relative h-[70svh] lg:h-auto lg:min-h-0 lg:flex-1">
      {!listo && <CargaDocumento />}
      <iframe
        src={`/api/referencia/${documento.id}/vista`}
        title={`Original de ${documento.titulo}`}
        onLoad={() => setListo(true)}
        className={`block h-[70svh] w-full bg-white lg:h-full ${cargando ? "opacity-60 transition-opacity" : ""}`}
      />
    </div>
  );
}
