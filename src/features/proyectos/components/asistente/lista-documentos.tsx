import { useMemo, useState } from "react";
import { EyeIcon, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatoTamano } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { DocumentoVisor } from "@/features/expediente/types";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { QuitarDocumento } from "@/features/proyectos/components/expediente/quitar-documento";
import { VisorDocumentoModal } from "@/features/proyectos/components/expediente/visor-documento-modal";

export function ListaDocumentos({
  proyectoId,
  documentos,
  onQuitado,
  alturaMaxima = "max-h-96",
}: {
  proyectoId: string;
  documentos: DocumentoVisor[];
  onQuitado?: (id: string) => void;
  /** Limita el alto de la lista para que muchos archivos no empujen los botones del stepper. */
  alturaMaxima?: string;
}) {
  const [indiceAbierto, setIndiceAbierto] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const consulta = busqueda.trim().toLowerCase();
  const filtrados = useMemo(
    () =>
      consulta
        ? documentos
            .map((doc, indice) => ({ doc, indice }))
            .filter(({ doc }) => doc.nombre.toLowerCase().includes(consulta))
        : documentos.map((doc, indice) => ({ doc, indice })),
    [documentos, consulta],
  );

  if (documentos.length === 0) return null;
  return (
    <div className="space-y-2">
      {documentos.length > 6 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex min-w-52 flex-1 items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar documento por nombre…"
              aria-label="Buscar documento por nombre"
              className="h-8 bg-background pl-8 pr-8 text-xs"
            />
            {busqueda && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setBusqueda("")}
                className="absolute right-2 grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </div>
          {consulta && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {filtrados.length} de {documentos.length}
            </span>
          )}
        </div>
      )}

      {filtrados.length > 0 ? (
        <ul className={cn("scroll-sutil divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm", alturaMaxima)}>
          {filtrados.map(({ doc: d, indice }) => (
            <li key={d.id} className="flex items-center gap-x-2 px-3 py-2">
              <button
                type="button"
                onClick={() => setIndiceAbierto(indice)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-x-3 text-left hover:text-azul-marca dark:hover:text-azul-claro-marca"
              >
                <IconoDocumento nombre={d.nombre} />
                <span className="min-w-0 flex-1 truncate" title={d.nombre}>
                  {d.nombre}
                </span>
              </button>
              {d.origen === "drive" && (
                <span title="Viene de la carpeta de Google Drive." className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <IconoDrive className="size-3" />
                  Drive
                </span>
              )}
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatoTamano(d.tamanoBytes)}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Ver ${d.nombre}`}
                title="Ver documento"
                onClick={() => setIndiceAbierto(indice)}
                className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <EyeIcon />
              </Button>
              {onQuitado && <QuitarDocumento proyectoId={proyectoId} documentoId={d.id} nombre={d.nombre} onQuitado={() => onQuitado(d.id)} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
          Ningún documento coincide con «{busqueda.trim()}».
        </p>
      )}
      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indiceAbierto}
        onIndiceChange={setIndiceAbierto}
      />
    </div>
  );
}
