"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, FileUpIcon, FolderUp, Loader2, Search, X } from "lucide-react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ThoughtLine } from "@/components/ui/thought-line";
import { DarAccesoDrive } from "@/features/expediente/components/dar-acceso-drive";
import { IconoDrive } from "@/features/expediente/components/icono-drive";
import type { CarpetaDriveBorrador } from "@/features/expediente/schemas";
import { formatoTamano } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { ACEPTA_DOCUMENTOS } from "@/features/expediente/domain/archivos-admitidos";
import type { ArchivoLeido, Propuesta } from "./lector-expediente";

/**
 * Modal amplio para revisar, buscar y gestionar los documentos del borrador
 * sin recortarlos sobre la conversación con Hugo.
 */
export function ModalExpedienteBorrador({
  abierto,
  onAbiertoChange,
  archivos,
  carpetaDrive,
  onQuitarArchivo,
  onQuitarCarpetaDrive,
  onSubirArchivos,
  onSoltar,
  correoDrive,
  pickerDriveDisponible,
  abriendoPicker,
  revisandoDrive,
  puedeDarAcceso,
  dandoAcceso,
  onDarAcceso,
  onCopiarDeDrive,
  errorPicker,
  errorDrive,
  abiertoDrive,
  enlaceDrive,
  onEnlaceDriveChange,
  onAbrirDrive,
  onCerrarDrive,
  onVincularDrive,
  onElegirDriveConPicker,
  deshabilitado,
  estadoLectura,
  sinTexto,
  erroresSubida,
  avisosSubida,
  propuestas,
  onUsarPropuesta,
  onDescartarPropuesta,
}: {
  abierto: boolean;
  onAbiertoChange: (abierto: boolean) => void;
  archivos: ArchivoLeido[];
  carpetaDrive?: CarpetaDriveBorrador | null;
  onQuitarArchivo: (archivo: ArchivoLeido) => void;
  onQuitarCarpetaDrive?: () => void;
  onSubirArchivos: (archivos: File[]) => void;
  onSoltar: (transferencia: DataTransfer) => void;
  correoDrive?: string | null;
  pickerDriveDisponible?: boolean;
  abriendoPicker: boolean;
  revisandoDrive: boolean;
  puedeDarAcceso: boolean;
  dandoAcceso: boolean;
  onDarAcceso: () => void;
  onCopiarDeDrive: () => void;
  errorPicker: string | null;
  errorDrive: string | null;
  abiertoDrive: boolean;
  enlaceDrive: string;
  onEnlaceDriveChange: (valor: string) => void;
  onAbrirDrive: () => void;
  onCerrarDrive: () => void;
  onVincularDrive: () => void;
  onElegirDriveConPicker: (cambiarCuenta?: boolean) => void;
  deshabilitado: boolean;
  estadoLectura: string | null;
  sinTexto: string[];
  erroresSubida: string[];
  avisosSubida: string[];
  propuestas: Propuesta[];
  onUsarPropuesta: (propuesta: Propuesta) => void;
  onDescartarPropuesta: (propuesta: Propuesta) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [arrastrando, setArrastrando] = useState(false);

  const totalDocumentos = archivos.length + (carpetaDrive?.archivos ?? 0);
  const tamanoTotal = useMemo(() => archivos.reduce((acc, a) => acc + a.tamanoBytes, 0), [archivos]);

  const consulta = busqueda.trim().toLowerCase();
  const filtrados = useMemo(
    () => (consulta ? archivos.filter((a) => a.nombre.toLowerCase().includes(consulta)) : archivos),
    [archivos, consulta],
  );

  const puedeVincularDrive = Boolean(correoDrive && onQuitarCarpetaDrive);

  return (
    <Dialog
      open={abierto}
      onOpenChange={(next) => {
        onAbiertoChange(next);
        if (!next) setBusqueda("");
      }}
    >
      <DialogContent
        className="max-h-[85dvh] max-w-2xl"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          if (!deshabilitado) setArrastrando(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastrando(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setArrastrando(false);
          if (!deshabilitado) onSoltar(e.dataTransfer);
        }}
      >
        <DialogHeader className="relative isolate shrink-0 overflow-hidden pr-12">
          <HaloHugo className="opacity-35 dark:opacity-75" />
          <div className="flex flex-wrap items-center gap-2">
            <MarcaHugo />
            <DialogTitle className="rounded-full border border-slate-200/80 bg-slate-100/80 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
              Expediente
            </DialogTitle>
            {totalDocumentos > 0 && (
              <span className="rounded-full border border-slate-200/80 bg-white/85 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700 backdrop-blur-xs dark:border-white/10 dark:bg-white/10 dark:text-slate-200">
                {totalDocumentos === 1 ? "1 documento" : `${totalDocumentos} documentos`}
              </span>
            )}
            {tamanoTotal > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground">{formatoTamano(tamanoTotal)}</span>
            )}
          </div>
          <DialogDescription>
            Hugo lee estos archivos para completar la ficha. Todos pasan al expediente al crear el proyecto.
          </DialogDescription>
        </DialogHeader>

        <div className="shrink-0 space-y-3 border-b border-border bg-slate-50/70 px-4 py-3 dark:bg-white/[0.02]">
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground shadow-2xs transition-colors",
                deshabilitado ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted",
              )}
            >
              <FileUpIcon size={14} />
              Agregar archivos
              <input
                type="file"
                multiple
                accept={ACEPTA_DOCUMENTOS}
                disabled={deshabilitado}
                onChange={(e) => {
                  onSubirArchivos(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            <label
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground shadow-2xs transition-colors",
                deshabilitado ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-muted",
              )}
            >
              <FolderUp size={14} />
              Agregar carpeta
              <input
                type="file"
                ref={(el) => el?.setAttribute("webkitdirectory", "")}
                disabled={deshabilitado}
                onChange={(e) => {
                  onSubirArchivos(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>

            {puedeVincularDrive && !carpetaDrive && !abiertoDrive && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={deshabilitado}
                  onClick={() => {
                    if (pickerDriveDisponible) onElegirDriveConPicker(false);
                    else onAbrirDrive();
                  }}
                >
                  {abriendoPicker ? <Loader2 className="size-3.5 animate-spin" /> : <IconoDrive className="size-3.5" />}
                  {abriendoPicker ? "Abriendo Drive…" : "Carpeta de Drive"}
                </Button>
                {pickerDriveDisponible && (
                  <>
                    <button
                      type="button"
                      disabled={deshabilitado}
                      onClick={() => onElegirDriveConPicker(true)}
                      className="cursor-pointer px-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                    >
                      Cambiar cuenta
                    </button>
                    <button
                      type="button"
                      disabled={deshabilitado}
                      onClick={onAbrirDrive}
                      className="cursor-pointer px-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                    >
                      Pegar enlace
                    </button>
                  </>
                )}
              </>
            )}
            {pickerDriveDisponible && !abiertoDrive && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={deshabilitado}
                title="Se copian una sola vez, sin sincronizar"
                onClick={onCopiarDeDrive}
              >
                <IconoDrive className="size-3.5" />
                Archivos de Drive
              </Button>
            )}
          </div>

          {!abiertoDrive && errorPicker && <p className="text-xs text-red-600 dark:text-red-400">{errorPicker}</p>}

          {puedeVincularDrive && !carpetaDrive && abiertoDrive && (
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#1e2027]">
              <div className="flex items-start gap-2">
                <IconoDrive className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-1">
                  <p className="font-medium text-foreground">Vincular una carpeta de Google Drive</p>
                  <p className="text-muted-foreground">
                    Comparte la carpeta con <span className="font-medium text-foreground select-all">{correoDrive}</span> como lector y pega aquí
                    su enlace.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input
                  value={enlaceDrive}
                  onChange={(e) => onEnlaceDriveChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onVincularDrive();
                    }
                  }}
                  placeholder="https://drive.google.com/drive/folders/…"
                  aria-label="Enlace de la carpeta de Google Drive"
                  className="min-w-56 flex-1"
                  autoFocus
                />
                <Button type="button" size="sm" disabled={deshabilitado || enlaceDrive.trim() === ""} onClick={onVincularDrive}>
                  {revisandoDrive && <Loader2 className="animate-spin" />}
                  Vincular
                </Button>
                {pickerDriveDisponible && (
                  <>
                    <Button type="button" size="sm" variant="outline" disabled={deshabilitado} onClick={() => onElegirDriveConPicker(false)}>
                      {abriendoPicker ? <Loader2 className="animate-spin" /> : <IconoDrive className="size-3.5" />}
                      Elegir en Drive
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={deshabilitado} onClick={() => onElegirDriveConPicker(true)}>
                      Cambiar cuenta
                    </Button>
                  </>
                )}
                <Button type="button" size="sm" variant="ghost" disabled={revisandoDrive || abriendoPicker} onClick={onCerrarDrive}>
                  Cancelar
                </Button>
              </div>
              {(errorPicker || errorDrive) && <p className="text-xs text-red-600 dark:text-red-400">{errorPicker ?? errorDrive}</p>}
              {puedeDarAcceso && <DarAccesoDrive ocupado={deshabilitado} dandoAcceso={dandoAcceso} onDarAcceso={onDarAcceso} />}
            </div>
          )}

          {archivos.length > 6 && (
            <div className="relative flex items-center">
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
          )}
        </div>

        <div
          className={cn(
            "scroll-sutil min-h-0 flex-1 space-y-3 overflow-y-auto p-4",
            arrastrando && "bg-blue-50/60 dark:bg-blue-950/30",
          )}
        >
          {carpetaDrive && onQuitarCarpetaDrive && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-slate-50/70 px-3 py-2.5 text-xs dark:bg-white/[0.03]">
              <div className="flex min-w-0 items-center gap-2.5">
                <IconoDrive className="size-4 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground" title={carpetaDrive.nombre}>
                    {carpetaDrive.nombre}
                  </p>
                  <p className="flex flex-wrap gap-x-2.5 text-muted-foreground">
                    <span>{carpetaDrive.archivos === 1 ? "1 archivo en Drive" : `${carpetaDrive.archivos} archivos en Drive`}</span>
                    <span>Se vinculará al crear el proyecto</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deshabilitado}
                aria-label={`Quitar carpeta ${carpetaDrive.nombre}`}
                onClick={onQuitarCarpetaDrive}
                className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {propuestas.length > 0 && (
            <div className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/50 p-3 dark:border-blue-500/25 dark:bg-blue-950/25">
              <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <OrbeHugo className="size-3.5" />
                <span>Hugo encontró otro valor en campos que ya llenaste</span>
              </p>
              <ul className="space-y-1.5">
                {propuestas.map((p) => (
                  <li
                    key={p.campo}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-background px-3 py-2 text-xs"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="text-muted-foreground">{p.etiqueta}: </span>
                      <span className="font-medium text-foreground">{p.texto}</span>
                      {p.fuente && <span className="ml-2 text-muted-foreground">{p.fuente}</span>}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Button size="xs" variant="outline" className="rounded-full" onClick={() => onUsarPropuesta(p)}>
                        Usar
                      </Button>
                      <Button size="xs" variant="ghost" className="rounded-full" onClick={() => onDescartarPropuesta(p)}>
                        Descartar
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sinTexto.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-border bg-slate-50/70 px-3 py-2 text-xs text-muted-foreground dark:bg-white/[0.03]">
              <OrbeHugo className="mt-0.5 size-3.5 shrink-0" />
              <span>Sin texto para Hugo (escaneos o imágenes): {sinTexto.join(", ")}. Igual pasan al expediente.</span>
            </p>
          )}

          {avisosSubida.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-300">
              {avisosSubida.map((a) => (
                <p key={a} className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>{a}</span>
                </p>
              ))}
            </div>
          )}

          {erroresSubida.length > 0 && (
            <div className="space-y-1 rounded-xl border border-red-200/80 bg-red-50/70 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
              {erroresSubida.map((e) => (
                <p key={e} className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>{e}</span>
                </p>
              ))}
            </div>
          )}

          {archivos.length > 0 ? (
            <div className="space-y-2">
              {consulta && (
                <p className="text-xs text-muted-foreground">
                  Mostrando {filtrados.length} de {archivos.length} documentos
                </p>
              )}
              {filtrados.length > 0 ? (
                <ul className="divide-y divide-border rounded-xl border border-border text-xs">
                  {filtrados.map((a) => (
                    <li key={a.storagePath} className="flex items-center gap-x-2.5 px-3 py-2">
                      <IconoDocumento nombre={a.nombre} />
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground" title={a.nombre}>
                        {a.nombre}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{formatoTamano(a.tamanoBytes)}</span>
                      <button
                        type="button"
                        disabled={deshabilitado}
                        aria-label={`Quitar ${a.nombre}`}
                        onClick={() => onQuitarArchivo(a)}
                        className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                  Ningún documento coincide con «{busqueda.trim()}».
                </p>
              )}
            </div>
          ) : (
            !carpetaDrive && (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground">
                Aún no has cargado documentos. Arrástralos aquí o usa los botones de arriba.
              </div>
            )
          )}
        </div>

        <DialogFooter className="gap-3">
          <div className="mr-auto min-w-0 flex-1">
            {estadoLectura ? (
              <div className="flex items-center gap-2">
                <OrbeHugo className="size-3.5 shrink-0" />
                <ThoughtLine label={estadoLectura} working glyph="none" showTimer unaLinea collapsible={false} fontSize={12} className="text-foreground" />
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">PDF, Word, PowerPoint, Excel, texto o capas de mapa (shapefile). Máximo 50 MB por archivo.</span>
            )}
          </div>
          <DialogClose render={<Button size="sm" />}>Listo</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
