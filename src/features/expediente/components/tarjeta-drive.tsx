"use client";

import { AlertTriangle, EllipsisVerticalIcon, ExternalLink, Loader2, Pause, Play, RefreshCw, Unlink } from "lucide-react";
import { useState, useTransition } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { DarAccesoDrive } from "./dar-acceso-drive";
import { IconoDrive } from "./icono-drive";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { desvincularCarpetaDrive, pausarCarpetaDrive, sincronizarCarpetaDrive, vincularCarpetaDrive, type ResultadoDrive } from "../actions";
import { avanceDrive, type PorAtender } from "../domain/avance-drive";
import { enlaceCarpeta } from "../domain/drive";
import { useGoogleDrivePicker } from "../hooks/use-google-drive-picker";
import type { DocumentoVisor, DriveExpediente } from "../types";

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

export type VinculoDrive = ReturnType<typeof useVincularDrive>;

/** Vincular una carpeta desde el menú de agregar: con el selector de Google o pegando su enlace. */
export function useVincularDrive(proyectoId: string, drive: DriveExpediente | undefined) {
  const correo = drive && !drive.carpeta ? drive.correo : null;
  const pickerDisponible = Boolean(correo && drive?.pickerDisponible);
  const [abierto, setAbierto] = useState(false);
  const [enlace, setEnlace] = useState("");
  const { pendiente, error, ejecutar } = useAccionDrive();
  /** El enlace que el gestor no pudo ver: para ese se ofrece darle acceso. */
  const [sinAcceso, setSinAcceso] = useState<string | null>(null);
  const { elegirCarpeta, elegirArchivos, darAcceso, dandoAcceso, abriendoPicker, errorPicker, limpiarErrorPicker } = useGoogleDrivePicker(Boolean(drive?.pickerDisponible));
  const ocupado = pendiente || abriendoPicker || dandoAcceso;

  function vincular(objetivo: string) {
    limpiarErrorPicker();
    ejecutar(async () => {
      const resultado = await vincularCarpetaDrive({ proyectoId, enlace: objetivo });
      if (resultado) {
        // El formulario queda abierto con el enlace, para dar acceso o compartirla a mano.
        setEnlace(objetivo);
        setAbierto(true);
      }
      setSinAcceso(resultado?.darAcceso ? objetivo : null);
      return resultado;
    }, () => setAbierto(false));
  }

  async function elegirConPicker(cambiarCuenta = false) {
    if (ocupado) return;
    const elegida = await elegirCarpeta({ cambiarCuenta });
    if (!elegida) return;
    vincular(enlaceCarpeta(elegida.id));
  }

  async function darAccesoYVincular() {
    if (ocupado) return;
    if (await darAcceso(enlace)) vincular(enlace);
  }

  function mostrarEnlace(mostrar: boolean) {
    limpiarErrorPicker();
    setAbierto(mostrar);
  }

  return {
    /** Con quién se comparte la carpeta. Null: no se puede vincular o ya hay una. */
    correo,
    pickerDisponible,
    /** Copiar archivos sueltos se puede aunque ya haya una carpeta vinculada. */
    archivosDisponibles: Boolean(drive?.pickerDisponible),
    elegirArchivos,
    abierto: abierto && correo !== null,
    mostrarEnlace,
    enlace,
    setEnlace,
    ocupado,
    pendiente,
    abriendoPicker,
    error: errorPicker ?? error,
    elegirConPicker,
    puedeDarAcceso: pickerDisponible && sinAcceso !== null && sinAcceso === enlace,
    dandoAcceso,
    darAcceso: () => void darAccesoYVincular(),
    vincular: () => vincular(enlace),
  };
}

/** El formulario para pegar el enlace de la carpeta, o solo el error del selector si está cerrado. */
export function VincularCarpeta({ vinculo }: { vinculo: VinculoDrive }) {
  const { correo, pickerDisponible, abierto, mostrarEnlace, enlace, setEnlace, ocupado, pendiente, abriendoPicker, error, elegirConPicker } = vinculo;
  if (!abierto) return error ? <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p> : null;

  return (
    <form
      className={marco}
      onSubmit={(e) => {
        e.preventDefault();
        vinculo.vincular();
      }}
    >
      <div className="flex items-start gap-2">
        <IconoDrive className="mt-0.5 size-4" />
        <div className="space-y-1">
          <p className="font-medium text-slate-900 dark:text-slate-100">Vincular una carpeta de Google Drive</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Comparte la carpeta con <span className="font-medium text-slate-800 select-all dark:text-slate-200">{correo}</span> como lector y
            pega aquí su enlace. Lo que tenga se copia al expediente y los cambios se traen solos.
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
        <Button type="submit" size="sm" disabled={ocupado || enlace.trim() === ""}>
          {pendiente && <Loader2 className="animate-spin" />}
          Vincular
        </Button>
        {pickerDisponible && (
          <>
            <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => void elegirConPicker()}>
              {abriendoPicker ? <Loader2 className="animate-spin" /> : <IconoDrive className="size-3.5" />}
              Elegir en Drive
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={ocupado} onClick={() => void elegirConPicker(true)}>
              Cambiar cuenta
            </Button>
          </>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={ocupado}
          onClick={() => mostrarEnlace(false)}
        >
          Cancelar
        </Button>
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      {vinculo.puedeDarAcceso && <DarAccesoDrive ocupado={ocupado} dandoAcceso={vinculo.dandoAcceso} onDarAcceso={vinculo.darAcceso} />}
    </form>
  );
}

/**
 * La carpeta de Google Drive vinculada, en una línea: cuándo se copió por
 * última vez y sus acciones en un menú. Lo que cambia en Drive se copia al
 * expediente solo, en un solo sentido, y se ve cuánto de eso ya puede leer Hugo.
 */
export function CarpetaVinculada({
  proyectoId,
  carpeta,
  correo,
  documentos,
}: {
  proyectoId: string;
  carpeta: NonNullable<DriveExpediente["carpeta"]>;
  correo: string | null;
  documentos: readonly DocumentoVisor[];
}) {
  const { pendiente, error, ejecutar } = useAccionDrive();
  const [desvinculando, setDesvinculando] = useState(false);
  /** Último estado visto al pedir sincronizar a mano: cuando cambia, la corrida terminó. */
  const [esperandoDesde, setEsperandoDesde] = useState<{
    ultimaSincronizacion: string | null;
    ultimoError: string | null;
    /** Null al reanudar: ese cambio también mueve la fecha y no quiere decir que la corrida terminó. */
    actualizadaEn: string | null;
  } | null>(null);
  const avance = avanceDrive(documentos, carpeta.omitidos);
  const pausada = carpeta.estado === "pausada";
  const copiandoPrimeraVez = carpeta.estado === "activa" && !carpeta.ultimaSincronizacion && !carpeta.ultimoError;
  const sincronizandoManual =
    esperandoDesde !== null &&
    !pausada &&
    carpeta.ultimaSincronizacion === esperandoDesde.ultimaSincronizacion &&
    carpeta.ultimoError === esperandoDesde.ultimoError &&
    (esperandoDesde.actualizadaEn === null || carpeta.actualizadaEn === esperandoDesde.actualizadaEn);
  const sincronizando = copiandoPrimeraVez || sincronizandoManual;

  const marcarEsperando = () =>
    setEsperandoDesde({ ultimaSincronizacion: carpeta.ultimaSincronizacion, ultimoError: carpeta.ultimoError, actualizadaEn: pausada ? null : carpeta.actualizadaEn });

  return (
    <section className={cn(marco, "py-1.5 pr-2 pl-3")} aria-label="Carpeta de Google Drive">
      <AutoRefresco activo={sincronizando} cadaMs={2000} />
      {/* Más lento: la comprobación dura minutos y cada refresco repite las consultas de la página. */}
      <AutoRefresco activo={!sincronizando && !pausada && (carpeta.comprobando > 0 || carpeta.porCopiar > 0 || (avance.leyendo > 0 && carpeta.recienRevisada))} cadaMs={10_000} />
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <IconoDrive className="size-4 shrink-0" />
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
            <p className="max-w-full truncate font-medium text-slate-900 dark:text-slate-100" title={carpeta.nombre}>
              {carpeta.nombre}
            </p>
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500 dark:text-slate-400">
              {sincronizando ? (
                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <Loader2 size={12} className="animate-spin" />
                  {carpeta.ultimaSincronizacion ? "Sincronizando" : "Copiando por primera vez"}
                </span>
              ) : (
                <span>
                  {carpeta.ultimaSincronizacion
                    ? `Revisada el ${fecha.format(new Date(carpeta.ultimaSincronizacion))}`
                    : "Copiando por primera vez"}
                </span>
              )}
              {pausada && <span className="font-medium text-slate-700 dark:text-slate-300">Pausada</span>}
            </p>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="icon-sm" variant="ghost" aria-label="Acciones de la carpeta de Drive" disabled={pendiente} className="text-slate-500 dark:text-slate-400" />}
          >
            {pendiente ? <Loader2 className="animate-spin" /> : <EllipsisVerticalIcon />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem render={<a href={carpeta.enlace} target="_blank" rel="noopener noreferrer" />}>
              <ExternalLink />
              Abrir en Drive
            </DropdownMenuItem>
            <DropdownMenuItem disabled={pausada || sincronizando} onClick={() => ejecutar(() => sincronizarCarpetaDrive(proyectoId), marcarEsperando)}>
              <RefreshCw />
              Sincronizar ahora
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => ejecutar(() => pausarCarpetaDrive(proyectoId, !pausada), pausada ? marcarEsperando : () => setEsperandoDesde(null))}
            >
              {pausada ? <Play /> : <Pause />}
              {pausada ? "Reanudar la sincronización" : "Pausar la sincronización"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setDesvinculando(true)}>
              <Unlink />
              Desvincular la carpeta
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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

      {carpeta.ultimaSincronizacion && avance.enDrive > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 pl-6 text-xs text-slate-600 dark:text-slate-400">
          <span>{avance.enDrive} en Drive</span>
          <span>{avance.listos === 1 ? "1 listo para Hugo" : `${avance.listos} listos para Hugo`}</span>
          {avance.leyendo > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden />
              {avance.leyendo} por leer
            </span>
          )}
          {avance.imagenes > 0 && <span>{avance.imagenes === 1 ? "1 imagen sin texto" : `${avance.imagenes} imágenes sin texto`}</span>}
        </p>
      )}
      {carpeta.porCopiar > 0 && (
        <p role="status" className="flex items-center gap-1.5 pl-6 text-xs text-slate-600 dark:text-slate-400">
          <Loader2 size={12} className="shrink-0 motion-safe:animate-spin" aria-hidden />
          {carpeta.porCopiar === 1 ? "Falta 1 archivo por copiar" : `Faltan ${carpeta.porCopiar} archivos por copiar`}
        </p>
      )}
      {carpeta.comprobando > 0 && !pausada && (
        <p role="status" className="flex items-center gap-1.5 pl-6 text-xs text-slate-600 dark:text-slate-400">
          <Loader2 size={12} className="shrink-0 motion-safe:animate-spin" aria-hidden />
          {carpeta.comprobando === 1
            ? "1 archivo ya no aparece en Drive. Comprobando antes de avisarte"
            : `${carpeta.comprobando} archivos ya no aparecen en Drive. Comprobando antes de avisarte`}
        </p>
      )}
      <ArchivosPlegados
        titulo={avance.porAtender.length === 1 ? "1 archivo requiere atención" : `${avance.porAtender.length} archivos requieren atención`}
        archivos={avance.porAtender}
        destacado
      />
      <ArchivosPlegados
        titulo={avance.sinImportancia.length === 1 ? "1 repetido o de sistema, no se copia" : `${avance.sinImportancia.length} repetidos o de sistema, no se copian`}
        archivos={avance.sinImportancia}
      />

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

/** Una lista de archivos con su motivo, plegada. Nada si está vacía. */
function ArchivosPlegados({ titulo, archivos, destacado = false }: { titulo: string; archivos: readonly PorAtender[]; destacado?: boolean }) {
  if (archivos.length === 0) return null;
  return (
    <details className="group pb-1 text-xs text-slate-500 dark:text-slate-400">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-x-2 pl-6 [&::-webkit-details-marker]:hidden">
        <span className={cn(destacado && "text-amber-800 dark:text-amber-300")}>{titulo}</span>
        <span className="font-medium text-blue-700 hover:underline dark:text-blue-300">
          <span className="group-open:hidden">Ver</span>
          <span className="hidden group-open:inline">Ocultar</span>
        </span>
      </summary>
      <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-2 pl-6 wrap-anywhere">
        {archivos.map((a, i) => (
          // En Drive dos archivos pueden tener la misma ruta.
          <li key={`${a.nombre}-${i}`}>
            <span className="text-slate-800 dark:text-slate-200">{a.nombre}</span>. {a.motivo}
          </li>
        ))}
      </ul>
    </details>
  );
}
