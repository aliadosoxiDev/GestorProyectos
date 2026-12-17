"use client";

import { BookOpen, ChevronDown, EyeIcon, Search } from "lucide-react";
import { useState, useTransition } from "react";
import { categoriaDocumento, normalizarNombre } from "../../domain/organizar-expediente";
import { buscarTextoExpediente, clasificarPendientes } from "../../actions";
import { extensionArchivo } from "@/lib/hojas-calculo";
import { AnimatedList } from "@/components/ui/animated-list";
import { Button } from "@/components/ui/button";
import { formatoTamano } from "@/lib/formato";
import type { DocumentoVisor } from "@/features/proyectos/types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { DecisionEliminadoDrive } from "./decision-eliminado-drive";
import { QuitarDocumento } from "./quitar-documento";
import { VisorDocumentoModal } from "./visor-documento-modal";

/**
 * Lista interactiva del expediente del proyecto. Al hacer clic en cualquier
 * documento (o en su icono de vista previa) se abre el visor modal.
 */
export function ListaExpediente({
  proyectoId,
  documentos,
  clasificacionDisponible,
}: {
  clasificacionDisponible: boolean;
  proyectoId: string;
  documentos: DocumentoVisor[];
}) {
  const [plegado, setPlegado] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [categoria, setCategoria] = useState("");
  const [municipio, setMunicipio] = useState("");
  const [formato, setFormato] = useState("");
  const [estado, setEstado] = useState("");
  const [resultado, setResultado] = useState<{ consulta: string; ids: Set<string> } | null>(null);
  const [buscando, iniciar] = useTransition();
  const [error, setError] = useState(false);
  const clave = normalizarNombre(consulta);
  const ids = resultado?.consulta === consulta ? resultado.ids : null;
  const categorias = new Map<string, number>();
  const municipios = new Set<string>();
  const clasificados = documentos.filter((d) => d.ficha).length;
  const pendientes = documentos.filter((d) => !d.esReferencia && !d.ficha && d.estadoTexto === "texto").length;
  const formatos = new Set<string>();
  for (const d of documentos) {
    for (const m of d.ficha?.municipios ?? []) municipios.add(m);
    const grupo = d.ficha?.categoria ?? categoriaDocumento(d.nombre);
    categorias.set(grupo, (categorias.get(grupo) ?? 0) + 1);
    formatos.add(extensionArchivo(d.nombre));
  }
  const visibles = documentos.filter((d) =>
    (!municipio || d.ficha?.municipios.includes(municipio)) &&
    (!categoria || (d.ficha?.categoria ?? categoriaDocumento(d.nombre)) === categoria) &&
    (!formato || extensionArchivo(d.nombre) === formato) &&
    (!estado || d.cobertura === estado) &&
    (!clave || normalizarNombre(d.nombre).includes(clave) || ids?.has(d.id)),
  );
  const control = "h-9 max-w-full rounded-lg border bg-background px-2 text-sm";
  const hayFiltros = consulta || municipio || categoria || formato || estado;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" aria-expanded={!plegado} onClick={() => setPlegado(!plegado)}>
          <ChevronDown className={plegado ? "-rotate-90" : ""} />
          {plegado ? "Mostrar archivos" : "Ocultar archivos"}
        </Button>
        <span aria-live="polite" className="text-xs text-muted-foreground">{visibles.length} de {documentos.length} archivos</span>
      </div>
      {!plegado && <>
        {(clasificados > 0 || (clasificacionDisponible && pendientes > 0)) && (
          <EstadoClasificacion proyectoId={proyectoId} clasificados={clasificados} pendientes={clasificacionDisponible ? pendientes : 0} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-[1_1_16rem]">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input type="search" maxLength={120} aria-label="Buscar por nombre" placeholder="Buscar por nombre" className={control + " w-full pl-9"}
              value={consulta} onChange={(e) => { setConsulta(e.target.value); setResultado(null); setError(false); }} />
          </div>
          {municipios.size > 0 && (
            <select aria-label="Municipio identificado por Hugo" className={control} value={municipio} onChange={(e) => setMunicipio(e.target.value)}>
              <option value="">Todos los municipios</option>
              {[...municipios].sort((a, b) => a.localeCompare(b, "es")).map((m) => <option key={m}>{m}</option>)}
            </select>
          )}
          <select aria-label="Categoría" className={control} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas las categorías</option>
            {[...categorias].sort(([a], [b]) => a.localeCompare(b, "es")).map(([grupo, n]) =>
              <option key={grupo} value={grupo}>{grupo} ({n})</option>)}
          </select>
          <select aria-label="Formato" className={control} value={formato} onChange={(e) => setFormato(e.target.value)}>
            <option value="">Todos los formatos</option>
            {[...formatos].filter(Boolean).sort().map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}
          </select>
          {documentos.some((d) => d.cobertura) && (
            <select aria-label="Cobertura en la última evaluación" className={control} value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="">Última evaluación</option>
              <option value="lotes">Revisados por lotes</option>
              <option value="recortado">Texto recortado</option>
              <option value="omitido">Omitidos</option>
              <option value="sin_texto">Sin texto legible</option>
              <option value="texto">Texto sin recorte adicional</option>
              <option value="archivo">Archivo original</option>
              <option value="referencia">Referencia</option>
            </select>
          )}
          {hayFiltros && <Button type="button" variant="ghost" size="sm" onClick={() => {
            setConsulta(""); setMunicipio(""); setCategoria(""); setFormato(""); setEstado(""); setResultado(null); setError(false);
          }}>Limpiar</Button>}
        </div>
        {consulta.trim().length >= 2 && <div className="text-xs text-muted-foreground" aria-live="polite">
          {ids ? "Resultados por nombre y texto extraído" :
            <Button type="button" size="sm" variant="outline" disabled={buscando} onClick={() => iniciar(async () => {
              setError(false);
              try {
                const encontrados = await buscarTextoExpediente(proyectoId, consulta);
                setResultado({ consulta, ids: new Set(encontrados) });
              } catch { setError(true); }
            })}>{buscando ? "Buscando…" : "Buscar también en el texto extraído"}</Button>}
          {error && <p>No se pudo consultar el texto. Intenta de nuevo.</p>}
        </div>}
        {visibles.length ? <Resultados key={JSON.stringify([consulta, municipio, categoria, formato, estado, Boolean(ids)])} proyectoId={proyectoId} documentos={visibles} />
          : <p className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">No hay archivos que coincidan con estos filtros.</p>}
      </>}
    </div>
  );
}

function Resultados({ proyectoId, documentos }: { proyectoId: string; documentos: DocumentoVisor[] }) {
  const [limite, setLimite] = useState(40);
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);

  return (
    <>
      <AnimatedList
        aria-label="Documentos del expediente"
        itemClassName="cursor-pointer"
        onItemSelect={(_, index) => setIndiceAbierto(index)}
        animation={documentos.length > 40 ? "none" : "pop"}
        items={documentos.slice(0, limite).map((d, index) => ({
          id: d.id,
          icono: <IconoDocumento nombre={d.nombre} />,
          titulo: d.nombre,
          descripcion: d.eliminadoEnDrive ? (
            <DecisionEliminadoDrive proyectoId={proyectoId} documentoId={d.id} />
          ) : d.esReferencia ? (
            <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300">
              <BookOpen size={12} className="shrink-0" />
              Documento de la biblioteca de referencia. El agente ya lo conoce y no lo cuenta como soporte, puedes quitarlo.
            </span>
          ) : d.ficha ? (
            <span className="line-clamp-2" title={d.ficha.resumen}>
              {d.ficha.categoria}. {d.ficha.resumen} {d.ficha.muestra && "(Muestra del texto)"}
            </span>
          ) : null,
          meta: (
            <span className="inline-flex items-center gap-x-2">
              {d.origen === "drive" && (
                <span title="Viene de la carpeta de Google Drive. Se cambia en Drive." className="inline-flex items-center gap-1">
                  <IconoDrive className="size-3" />
                  Drive
                </span>
              )}
              {d.numero !== undefined && d.numero > 1 && <span title="Versión actual">v{d.numero}</span>}
              <span>{formatoTamano(d.tamanoBytes)}</span>
            </span>
          ),
          accion: (
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Ver ${d.nombre}`}
                title="Ver documento"
                onClick={() => setIndiceAbierto(index)}
                className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <EyeIcon />
              </Button>
              <QuitarDocumento
                proyectoId={proyectoId}
                documentoId={d.id}
                nombre={d.nombre}
                onQuitado={() => setIndiceAbierto(null)}
              />
            </div>
          ),
        }))}
      />

      {limite < documentos.length && <Button type="button" className="w-full" variant="ghost" size="sm" onClick={() => setLimite(limite + 40)}>
        Mostrar más ({documentos.length - limite} restantes)
      </Button>}
      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indiceAbierto}
        onIndiceChange={setIndiceAbierto}
      />
    </>
  );
}

function EstadoClasificacion({ proyectoId, clasificados, pendientes }: {
  proyectoId: string; clasificados: number; pendientes: number;
}) {
  const [enviando, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>Hugo clasificó {clasificados} por contenido. Los demás se agrupan por nombre.</span>
      {pendientes > 0 && <>
        <Button type="button" variant="outline" size="sm" disabled={enviando} onClick={() => iniciar(async () => {
          try {
            const n = await clasificarPendientes(proyectoId);
            setMensaje(n ? `En cola para clasificar con DeepSeek (${n}). Actualiza la página para ver el avance.` : "No quedan archivos pendientes. Actualiza la página.");
          } catch {
            setMensaje("No se pudo completar el envío. Intenta de nuevo.");
          }
        })}>{enviando ? "Enviando…" : `Clasificar con DeepSeek (${pendientes})`}</Button>
        <span role="status">{mensaje}</span>
      </>}
    </div>
  );
}
