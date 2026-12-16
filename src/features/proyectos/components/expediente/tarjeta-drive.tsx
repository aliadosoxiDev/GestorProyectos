"use client";

import { AlertTriangle, ExternalLink, Loader2, Pause, Play, RefreshCw, Unlink } from "lucide-react";
import { useState, useTransition } from "react";
import { AutoRefresco } from "@/components/auto-refresco";
import { IconoDrive } from "@/components/icono-drive";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  desvincularCarpetaDrive,
  pausarCarpetaDrive,
  sincronizarCarpetaDrive,
  vincularCarpetaDrive,
  type ResultadoDrive,
} from "@/features/proyectos/actions";
import type { DriveExpediente } from "@/features/proyectos/types";

const fecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

const marco = "space-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-white/10 dark:bg-[#121824]";

/** Ejecuta una acción de Drive y muestra su error, si lo hay. */
function useAccionDrive() {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const ejecutar = (accion: () => Promise<ResultadoDrive>, alTerminar?: () => void) => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await accion();
        if (resultado) setError(resultado.error);
        else alTerminar?.();
      } catch {
        setError("No se pudo completar. Intenta de nuevo.");
      }
    });
  };
  return { pendiente, error, ejecutar };
}

/**
 * La carpeta de Google Drive del expediente: vincularla, ver cuándo se copió
 * por última vez y sincronizarla. Lo que cambia en Drive se copia al
 * expediente cada hora, en un solo sentido.
 */
export function TarjetaDrive({ proyectoId, drive }: { proyectoId: string; drive: DriveExpediente }) {
  if (!drive.carpeta) return drive.correo ? <VincularCarpeta proyectoId={proyectoId} correo={drive.correo} /> : null;
  return <CarpetaVinculada proyectoId={proyectoId} carpeta={drive.carpeta} correo={drive.correo} />;
}

function VincularCarpeta({ proyectoId, correo }: { proyectoId: string; correo: string }) {
  const [abierto, setAbierto] = useState(false);
  const [enlace, setEnlace] = useState("");
  const { pendiente, error, ejecutar } = useAccionDrive();

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 underline-offset-2 hover:underline dark:text-slate-400"
      >
        <IconoDrive className="size-3.5" />
        Vincular una carpeta de Google Drive
      </button>
    );
  }

  return (
    <form
      className={marco}
      onSubmit={(e) => {
        e.preventDefault();
        ejecutar(() => vincularCarpetaDrive({ proyectoId, enlace }), () => setAbierto(false));
      }}
    >
      <div className="flex items-start gap-2">
        <IconoDrive className="mt-0.5 size-4" />
        <div className="space-y-1">
          <p className="font-medium text-slate-900 dark:text-slate-100">Vincular una carpeta de Google Drive</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Comparte la carpeta con <span className="font-medium text-slate-800 select-all dark:text-slate-200">{correo}</span> como lector y
            pega aquí su enlace. Lo que tenga se copia al expediente y los cambios se traen cada hora.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          value={enlace}
          onChange={(e) => setEnlace(e.target.value)}
          placeholder="https://drive.google.com/drive/folders/…"
          aria-label="Enlace de la carpeta de Google Drive"
          className="min-w-64 flex-1"
          autoFocus
        />
        <Button type="submit" size="sm" disabled={pendiente || enlace.trim() === ""}>
          {pendiente && <Loader2 className="animate-spin" />}
          Vincular
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(false)}>
          Cancelar
        </Button>
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}

function CarpetaVinculada({
  proyectoId,
  carpeta,
  correo,
}: {
  proyectoId: string;
  carpeta: NonNullable<DriveExpediente["carpeta"]>;
  correo: string | null;
}) {
  const { pendiente, error, ejecutar } = useAccionDrive();
  const [desvinculando, setDesvinculando] = useState(false);
  /** Último estado visto al pedir sincronizar a mano: cuando cambia, la corrida terminó. */
  const [esperandoDesde, setEsperandoDesde] = useState<{ ultimaSincronizacion: string | null; ultimoError: string | null } | null>(null);
  const pausada = carpeta.estado === "pausada";
  const copiandoPrimeraVez = carpeta.estado === "activa" && !carpeta.ultimaSincronizacion && !carpeta.ultimoError;
  const sincronizandoManual =
    esperandoDesde !== null &&
    !pausada &&
    carpeta.ultimaSincronizacion === esperandoDesde.ultimaSincronizacion &&
    carpeta.ultimoError === esperandoDesde.ultimoError;
  const sincronizando = copiandoPrimeraVez || sincronizandoManual;

  const marcarEsperando = () =>
    setEsperandoDesde({ ultimaSincronizacion: carpeta.ultimaSincronizacion, ultimoError: carpeta.ultimoError });

  return (
    <section className={marco} aria-label="Carpeta de Google Drive">
      <AutoRefresco activo={sincronizando} cadaMs={2000} />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-2">
          <IconoDrive className="mt-0.5 size-4" />
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-slate-100" title={carpeta.nombre}>
              {carpeta.nombre}
            </p>
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500 dark:text-slate-400">
              <span>{carpeta.documentos === 1 ? "1 documento de Drive" : `${carpeta.documentos} documentos de Drive`}</span>
              {sincronizando ? (
                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <Loader2 size={12} className="animate-spin" />
                  {carpeta.ultimaSincronizacion ? "Sincronizando" : "Copiando por primera vez"}
                </span>
              ) : (
                <span>
                  {carpeta.ultimaSincronizacion
                    ? `Copiada el ${fecha.format(new Date(carpeta.ultimaSincronizacion))}`
                    : "Copiando por primera vez"}
                </span>
              )}
              {pausada && <span className="font-medium text-slate-700 dark:text-slate-300">Pausada</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            render={<a href={carpeta.enlace} target="_blank" rel="noopener noreferrer" />}
            nativeButton={false}
          >
            <ExternalLink />
            Abrir en Drive
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pendiente || pausada || sincronizando}
            onClick={() => ejecutar(() => sincronizarCarpetaDrive(proyectoId), marcarEsperando)}
          >
            {pendiente || sincronizando ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {sincronizando ? "Sincronizando" : "Sincronizar ahora"}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title={pausada ? "Reanudar la sincronización" : "Pausar la sincronización"}
            aria-label={pausada ? "Reanudar la sincronización" : "Pausar la sincronización"}
            disabled={pendiente}
            onClick={() => ejecutar(() => pausarCarpetaDrive(proyectoId, !pausada), pausada ? marcarEsperando : () => setEsperandoDesde(null))}
          >
            {pausada ? <Play /> : <Pause />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Desvincular la carpeta"
            aria-label="Desvincular la carpeta"
            disabled={pendiente}
            onClick={() => setDesvinculando(true)}
          >
            <Unlink />
          </Button>
        </div>
      </div>

      {carpeta.ultimoError && (
        <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-500/10 dark:text-red-200">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            {carpeta.ultimoError}
            {carpeta.estado === "sin_acceso" && correo && ` La carpeta tiene que estar compartida con ${correo}.`}
          </span>
        </p>
      )}

      {carpeta.omitidos.length > 0 && (
        <details className="text-xs text-slate-600 dark:text-slate-400">
          <summary className="cursor-pointer">
            {carpeta.omitidos.length === 1 ? "1 archivo no se copió" : `${carpeta.omitidos.length} archivos no se copiaron`}
          </summary>
          <ul className="mt-1.5 space-y-0.5 pl-4">
            {carpeta.omitidos.map((o) => (
              <li key={o.ruta}>
                <span className="text-slate-800 dark:text-slate-200">{o.ruta}</span>. {o.motivo}
              </li>
            ))}
          </ul>
        </details>
      )}

      {desvinculando && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/5">
          <p className="text-slate-800 dark:text-slate-200">¿Qué hacemos con los documentos que vinieron de la carpeta?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pendiente} onClick={() => ejecutar(() => desvincularCarpetaDrive(proyectoId, true))}>
              Conservarlos en el expediente
            </Button>
            <Button size="sm" variant="destructive" disabled={pendiente} onClick={() => ejecutar(() => desvincularCarpetaDrive(proyectoId, false))}>
              Quitarlos del expediente
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDesvinculando(false)}>
              Cancelar
            </Button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Las versiones que leyó una evaluación se conservan siempre.</p>
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}
