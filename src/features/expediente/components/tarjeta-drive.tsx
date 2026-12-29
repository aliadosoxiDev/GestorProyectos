"use client";

import { AlertTriangle, Check, ChevronDown, CircleCheck, Clock, Copy, EllipsisVerticalIcon, ExternalLink, FolderOpen, Loader2, Pause, RefreshCw, Unlink, type LucideIcon } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { DarAccesoDrive } from "./dar-acceso-drive";
import { IconoDrive } from "./icono-drive";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { desvincularCarpetaDrive, pausarCarpetaDrive, sincronizarCarpetaDrive, vincularCarpetaDrive, type ResultadoDrive } from "../actions";
import { avanceDrive, type PorAtender } from "../domain/avance-drive";
import { enlaceCarpeta } from "../domain/drive";
import { veredictoDrive, type VeredictoDrive } from "../domain/veredicto-drive";
import { useGoogleDrivePicker } from "../hooks/use-google-drive-picker";
import type { DocumentoVisor, DriveExpediente } from "../types";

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

const SENAL: Record<VeredictoDrive["senal"], { Icono: LucideIcon; color: string }> = {
  pausa: { Icono: Pause, color: "text-slate-500 dark:text-slate-400" },
  actividad: { Icono: Loader2, color: "text-blue-600 motion-safe:animate-spin dark:text-blue-400" },
  error: { Icono: AlertTriangle, color: "text-red-600 dark:text-red-400" },
  aviso: { Icono: Clock, color: "text-amber-600 dark:text-amber-400" },
  espera: { Icono: Clock, color: "text-slate-500 dark:text-slate-400" },
  vacia: { Icono: FolderOpen, color: "text-slate-500 dark:text-slate-400" },
  revisada: { Icono: Check, color: "text-slate-500 dark:text-slate-400" },
  al_dia: { Icono: CircleCheck, color: "text-emerald-600 dark:text-emerald-400" },
};

/**
 * La carpeta de Google Drive vinculada. Dos cosas con sitio fijo: cómo está la
 * carpeta, en una frase, y lo que el equipo tiene que atender, si hay algo. Las
 * cuentas van en el detalle: sueltas hacían parecer incompleta una carpeta al día.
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
  const [abierto, setAbierto] = useState(false);
  const idDetalle = useId();
  const menu = useRef<HTMLButtonElement>(null);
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
  const veredicto = veredictoDrive(carpeta, avance, sincronizandoManual && !copiandoPrimeraVez);
  const { Icono, color } = SENAL[veredicto.senal];
  const atender = avance.porAtender.length;
  const hayDetalle = avance.enDrive > 0 || atender > 0 || veredicto.errorOriginal !== null;

  const sincronizar = () =>
    ejecutar(
      () => sincronizarCarpetaDrive(proyectoId),
      () => setEsperandoDesde({ ultimaSincronizacion: carpeta.ultimaSincronizacion, ultimoError: carpeta.ultimoError, actualizadaEn: carpeta.actualizadaEn }),
    );
  // Reanudar borra el error anterior, así que cualquier error que llegue es de la corrida nueva.
  const reanudar = () =>
    ejecutar(
      () => pausarCarpetaDrive(proyectoId, false),
      () => setEsperandoDesde({ ultimaSincronizacion: carpeta.ultimaSincronizacion, ultimoError: null, actualizadaEn: null }),
    );

  const verDetalle = hayDetalle && (
    <button
      type="button"
      aria-expanded={abierto}
      aria-controls={abierto ? idDetalle : undefined}
      onClick={() => setAbierto(!abierto)}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm font-medium text-slate-600 outline-none hover:text-slate-900 focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-slate-400 dark:hover:text-slate-100"
    >
      {abierto ? "Ocultar" : atender > 0 ? "Ver cuáles" : "Ver detalle"}
      <ChevronDown size={12} aria-hidden className={cn("motion-safe:transition-transform", abierto && "rotate-180")} />
    </button>
  );

  return (
    <section className={cn(marco, "space-y-0 py-2 pr-2 pl-3")} aria-label="Carpeta de Google Drive">
      <AutoRefresco activo={sincronizando} cadaMs={2000} />
      {/* Más lento: la comprobación dura minutos y cada refresco repite las consultas de la página. */}
      <AutoRefresco activo={!sincronizando && !pausada && (carpeta.comprobando > 0 || carpeta.porCopiar > 0 || (avance.leyendo > 0 && carpeta.recienRevisada))} cadaMs={10_000} />
      <div className="flex items-center gap-2">
        <IconoDrive className="size-4 shrink-0" />
        <a
          href={carpeta.enlace}
          target="_blank"
          rel="noopener noreferrer"
          title={carpeta.nombre}
          className="group flex min-w-0 items-center gap-1.5 rounded-sm font-medium text-slate-900 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-slate-100"
        >
          <span className="truncate">{carpeta.nombre}</span>
          <ExternalLink size={12} aria-hidden className="shrink-0 text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300" />
          <span className="sr-only">, abrir en Drive</span>
        </a>
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={menu}
            render={<Button size="icon-sm" variant="ghost" aria-label="Acciones de la carpeta de Drive" disabled={pendiente} className="ml-auto text-slate-500 dark:text-slate-400" />}
          >
            {pendiente ? <Loader2 className="motion-safe:animate-spin" /> : <EllipsisVerticalIcon />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem render={<a href={carpeta.enlace} target="_blank" rel="noopener noreferrer" />}>
              <ExternalLink />
              Abrir en Drive
            </DropdownMenuItem>
            {/* En pausa, Reanudar está a la vista en la tarjeta. */}
            {!pausada && (
              <>
                <DropdownMenuItem disabled={sincronizando} onClick={sincronizar}>
                  <RefreshCw />
                  Sincronizar ahora
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => ejecutar(() => pausarCarpetaDrive(proyectoId, true), () => setEsperandoDesde(null))}>
                  <Pause />
                  Pausar la sincronización
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setDesvinculando(true)}>
              <Unlink />
              Desvincular la carpeta
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="space-y-1.5 pr-2 pb-0.5 pl-6 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
            <p role="status" className="flex items-start gap-1.5 font-medium text-slate-800 dark:text-slate-200">
              <Icono size={14} aria-hidden className={cn("mt-px shrink-0", color)} />
              {veredicto.titular}
            </p>
            {veredicto.apoyo && <span>{veredicto.apoyo}</span>}
            {carpeta.revisada && veredicto.senal !== "actividad" && veredicto.senal !== "revisada" && (
              <span className="text-slate-500 dark:text-slate-400">{veredicto.senal === "error" ? "Última revisión completa" : "Revisada"} {carpeta.revisada}</span>
            )}
          </div>
          {veredicto.accion ? (
            <Button size="xs" variant="outline" className="-my-1" disabled={pendiente} onClick={veredicto.accion === "reanudar" ? reanudar : sincronizar}>
              {veredicto.accion === "reanudar" ? "Reanudar" : "Revisar ahora"}
            </Button>
          ) : (
            atender === 0 && verDetalle
          )}
        </div>
        {(veredicto.ayuda || (veredicto.accion && atender === 0 && hayDetalle)) && (
          <div className="flex items-start justify-between gap-3">
            <p>{veredicto.ayuda}</p>
            {veredicto.accion && atender === 0 && verDetalle}
          </div>
        )}
        {carpeta.estado === "sin_acceso" && correo && veredicto.senal === "error" && <CorreoParaCompartir correo={correo} />}
        {atender > 0 && (
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-start gap-1.5 font-medium text-amber-800 dark:text-amber-300">
              <AlertTriangle size={14} aria-hidden className="mt-px shrink-0" />
              {atender === 1 ? "1 archivo requiere atención" : `${atender} archivos requieren atención`}
            </p>
            {verDetalle}
          </div>
        )}
        {hayDetalle && abierto && (
          <div id={idDetalle} className="space-y-3 border-t border-slate-100 pt-2.5 pb-1 dark:border-white/10">
            <ListaArchivos archivos={avance.porAtender} />
            <Cuentas avance={avance} conTotal={veredicto.totalConocido} />
            {veredicto.errorOriginal && <p className="wrap-anywhere">Detalle del error: {veredicto.errorOriginal}</p>}
          </div>
        )}
        {error && !desvinculando && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
      </div>

      <Dialog open={desvinculando} onOpenChange={setDesvinculando}>
        <DialogContent finalFocus={menu} className="max-w-md">
          <DialogHeader className="pr-12">
            <DialogTitle>¿Desvincular la carpeta de Drive?</DialogTitle>
            <DialogDescription>
              Decide qué pasa con los documentos que trajo. En Drive no se borra nada, y las versiones que leyó una evaluación se conservan siempre.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 p-4">
            <Button disabled={pendiente} onClick={() => ejecutar(() => desvincularCarpetaDrive(proyectoId, true))}>
              Desvincular y conservar los documentos
            </Button>
            <Button variant="destructive" disabled={pendiente} onClick={() => ejecutar(() => desvincularCarpetaDrive(proyectoId, false))}>
              Desvincular y quitarlos del expediente
            </Button>
            <Button variant="ghost" disabled={pendiente} onClick={() => setDesvinculando(false)}>
              Cancelar
            </Button>
            {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** A quién darle acceso para que el gestor vuelva a ver la carpeta. */
function CorreoParaCompartir({ correo }: { correo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>
        Dale acceso de lector a <span className="font-medium wrap-anywhere text-slate-800 select-all dark:text-slate-200">{correo}</span>
      </span>
      <Button
        size="xs"
        variant="ghost"
        onClick={() => void navigator.clipboard.writeText(correo).then(() => setCopiado(true), () => setCopiado(false))}
      >
        {copiado ? <Check /> : <Copy />}
        <span aria-live="polite">{copiado ? "Copiado" : "Copiar correo"}</span>
      </Button>
    </p>
  );
}

/** Cuántos archivos hay en cada punto. Las filas suman el total, que solo sale si ya se conoce. */
function Cuentas({ avance, conTotal }: { avance: ReturnType<typeof avanceDrive>; conTotal: boolean }) {
  const filas = [
    [avance.listos, "Listos para Hugo"],
    [avance.leyendo, "Pendientes de lectura"],
    [avance.imagenes, "Imágenes sin texto, no hay nada que corregir"],
    // Los que ya no están en Drive piden atención, pero no son archivos de la carpeta.
    [avance.porAtender.length - avance.eliminados, "Requieren atención"],
    [avance.sinImportancia.length, "Repetidos o de sistema, no hace falta copiarlos"],
  ] as const;
  if (avance.enDrive === 0) return null;
  return (
    <div className="space-y-1.5">
      <dl className="grid w-fit grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {filas.map(([cantidad, nombre]) =>
          cantidad > 0 ? <Cuenta key={nombre} cantidad={cantidad} nombre={nombre} /> : null,
        )}
        {conTotal && <Cuenta cantidad={avance.enDrive} nombre="En total" />}
      </dl>
      {avance.sinImportancia.length > 0 && (
        <details className="group">
          <summary className="w-fit cursor-pointer list-none rounded-sm font-medium outline-none hover:text-slate-900 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:text-slate-100 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Ver los que no se copian</span>
            <span className="hidden group-open:inline">Ocultar los que no se copian</span>
          </summary>
          <div className="mt-2">
            <ListaArchivos archivos={avance.sinImportancia} />
          </div>
        </details>
      )}
    </div>
  );
}

function Cuenta({ cantidad, nombre }: { cantidad: number; nombre: string }) {
  return (
    <div className="col-span-2 grid grid-cols-subgrid">
      <dt className="order-2">{nombre}</dt>
      <dd className="order-1 text-right font-medium text-slate-800 tabular-nums dark:text-slate-200">{cantidad}</dd>
    </div>
  );
}

/** Archivos con su motivo. Nada si no hay. */
function ListaArchivos({ archivos }: { archivos: readonly PorAtender[] }) {
  if (archivos.length === 0) return null;
  return (
    <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-2 wrap-anywhere">
      {archivos.map((a, i) => (
        // En Drive dos archivos pueden tener la misma ruta.
        <li key={`${a.nombre}-${i}`}>
          <span className="text-slate-800 dark:text-slate-200">{a.nombre}</span>. {a.motivo}
        </li>
      ))}
    </ul>
  );
}
