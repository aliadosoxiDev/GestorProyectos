"use client";

import { CargaDocumento } from "@/components/ui/skeleton";
import { EyeIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BloqueDocumento } from "@/components/documentos/bloque-documento";
import { GlideSelect } from "@/components/ui/glide-select";
import { RubberSegment } from "@/components/ui/rubber-segment";
import type { Bloque } from "@/lib/bloques-de-texto";
import type { ArchivoBiblioteca } from "../server/biblioteca";

/**
 * Visor amplio del documento: abre en el archivo original (PDF nativo o
 * Word/Excel convertido a vista previa) y permite cambiar al texto extraído
 * que leen los agentes. Se monta con `key` por archivo y página.
 */
export function VisorDocumento({
  archivo,
  bloques,
  pagina,
}: {
  archivo: ArchivoBiblioteca;
  bloques: Bloque[];
  /** Página en la que abre, en el PDF y en el texto. */
  pagina?: number;
}) {
  const [modo, setModo] = useState<"original" | "texto">("original");
  const [cargandoOriginal, setCargandoOriginal] = useState(true);
  const [seccionActiva, setSeccionActiva] = useState("");
  const contenedor = useRef<HTMLDivElement>(null);

  const irAPagina = (numero: number, behavior: ScrollBehavior = "auto") => {
    const marca = contenedor.current?.querySelector<HTMLElement>(`[data-pagina="${numero}"]`);
    if (marca) contenedor.current?.scrollTo({ top: marca.offsetTop - 12, behavior });
  };

  const seccionesOpciones = useMemo(
    () =>
      archivo.secciones.map((s) => ({
        value: s.id,
        label: `${s.titulo} (p. ${s.paginas[0]})`,
      })),
    [archivo.secciones],
  );

  const cambiarModo = (nuevo: "original" | "texto") => {
    setModo(nuevo);
    if (nuevo === "original") setCargandoOriginal(true);
  };

  const irASeccion = (id: string) => {
    setSeccionActiva(id);
    const sec = archivo.secciones.find((s) => s.id === id);
    if (sec) irAPagina(sec.paginas[0], "smooth");
  };

  useEffect(() => {
    if (modo === "texto" && pagina) irAPagina(pagina);
  }, [modo, pagina]);

  return (
    <section className="flex h-[76svh] min-h-[32rem] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <EyeIcon size={15} className="shrink-0 text-slate-500 dark:text-slate-400" />
          <div>
            <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">Vista previa del documento</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {modo === "original" ? "Archivo original de la fuente oficial" : "Texto extraído, el que leen los agentes"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {modo === "texto" && seccionesOpciones.length > 0 && (
            <div className="w-72 max-w-full">
              <GlideSelect
                ariaLabel="Ir a una sección"
                size="sm"
                fullWidth
                searchable
                placeholder="Ir a una línea de inversión o capítulo"
                searchPlaceholder="Buscar sección"
                options={seccionesOpciones}
                value={seccionActiva}
                onChange={irASeccion}
              />
            </div>
          )}

          <RubberSegment
            aria-label="Cómo ver el documento"
            size="sm"
            items={[
              { value: "original" as const, label: "Original" },
              { value: "texto" as const, label: "Texto IA" },
            ]}
            value={modo}
            onChange={cambiarModo}
          />
        </div>
      </div>

      {modo === "original" ? (
        <div className="relative min-h-0 flex-1 bg-white">
          {cargandoOriginal && <CargaDocumento etiqueta="Cargando vista previa" />}
          <iframe
            src={`/api/referencia/${archivo.id}/vista?v=${archivo.versionVista}${pagina && archivo.extension === ".pdf" ? `#page=${pagina}` : ""}`}
            title={`Original de ${archivo.titulo}`}
            onLoad={() => setCargandoOriginal(false)}
            className="h-full w-full bg-white"
          />
        </div>
      ) : (
        <div ref={contenedor} className="scroll-sutil relative min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {bloques.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Este archivo no tiene texto extraído. Míralo en el original.</p>
          ) : (
            bloques.map((b, i) => {
              const pagina = b.tipo === "pagina" ? /\d+/.exec(b.texto)?.[0] : undefined;
              return (
                <div key={i} data-pagina={pagina}>
                  <BloqueDocumento bloque={b} />
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}
