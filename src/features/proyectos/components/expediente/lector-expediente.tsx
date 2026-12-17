"use client";

import { useImperativeHandle, type Ref, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { AlertTriangle, Check, FileUpIcon, FolderUp, Loader2, X } from "lucide-react";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { IconoDrive } from "@/features/proyectos/components/icono-drive";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThoughtLine } from "@/components/ui/thought-line";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { inspeccionarCarpetaDrive, prepararSubidaBorrador, quitarArchivoBorrador } from "@/features/proyectos/actions";
import { enlaceCarpeta } from "@/features/proyectos/domain/drive";
import { useGoogleDrivePicker } from "@/features/proyectos/hooks/use-google-drive-picker";
import { archivosParaLectura, type CampoLectura, type EventoLectura, type ValorLectura } from "@/features/proyectos/lectura-expediente";
import { enParalelo } from "@/lib/en-paralelo";
import { ACEPTA_DOCUMENTOS, tipoDeArchivo } from "@/features/proyectos/domain/archivos-admitidos";
import { archivoBorradorSchema, type archivoLeidoSchema, type CarpetaDriveBorrador } from "@/features/proyectos/schemas";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { esDeSistema } from "@/features/proyectos/domain/archivos-ignorados";
import { archivosSoltados, SUBIDAS_SIMULTANEAS } from "./subir-documentos";

export type ArchivoLeido = z.infer<typeof archivoLeidoSchema>;

/** Archivos que se muestran antes de "Y N más": un expediente puede traer cientos. */
const ARCHIVOS_VISIBLES = 12;

/** Un valor que Hugo encontró para un campo que ya tenía otro: se ofrece sin aplicarlo. */
export type Propuesta = { campo: CampoLectura; etiqueta: string; texto: string; valor: ValorLectura; fuente: string | null };

type Estado =
  | { fase: "inactivo" }
  | { fase: "subiendo"; texto: string }
  | { fase: "leyendo"; texto: string }
  | { fase: "listo"; llenados: number }
  | { fase: "error"; texto: string };

/**
 * Tarjeta para subir el expediente antes de crear el proyecto: los archivos
 * van a la carpeta de borradores del usuario, Hugo los lee y cada campo que
 * encuentra llega por `onCampo` apenas lo termina. Cada vez que se agregan
 * archivos se vuelve a leer todo el expediente.
 */
export function LectorExpediente({
  archivos,
  correoDrive,
  pickerDriveDisponible,
  carpetaDrive,
  onCarpetaDrive,
  soltarRef,
  bloqueado,
  onArchivos,
  onLeyendo,
  onInicio,
  onLeido,
  onCampo,
  propuestas,
  onUsarPropuesta,
  onDescartarPropuesta,
}: {
  soltarRef?: Ref<(transferencia: DataTransfer) => void>;
  bloqueado?: boolean;
  archivos: ArchivoLeido[];
  /** Correo de la cuenta de servicio de Drive. Sin él, no se ofrece vincular carpeta. */
  correoDrive?: string | null;
  /** True cuando el Google Picker está configurado para elegir la carpeta desde Drive. */
  pickerDriveDisponible?: boolean;
  carpetaDrive?: CarpetaDriveBorrador | null;
  onCarpetaDrive?: (carpeta: CarpetaDriveBorrador | null) => void;
  onArchivos: (archivos: ArchivoLeido[]) => void;
  onLeyendo: (leyendo: boolean) => void;
  /** Empieza una lectura: las propuestas anteriores dejan de valer. */
  onInicio: () => void;
  onLeido?: (dudas: string[]) => void;
  /** Devuelve si el campo se llenó (y no quedó como propuesta). */
  onCampo: (campo: CampoLectura, valor: ValorLectura, fuente: string | null) => boolean;
  propuestas: Propuesta[];
  onUsarPropuesta: (propuesta: Propuesta) => void;
  onDescartarPropuesta: (propuesta: Propuesta) => void;
}) {
  const [estado, setEstado] = useState<Estado>({ fase: "inactivo" });
  const [sinTexto, setSinTexto] = useState<string[]>([]);
  const [erroresSubida, setErroresSubida] = useState<string[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [verTodos, setVerTodos] = useState(false);
  const [abiertoDrive, setAbiertoDrive] = useState(false);
  const [enlaceDrive, setEnlaceDrive] = useState("");
  const [revisandoDrive, setRevisandoDrive] = useState(false);
  const [errorDrive, setErrorDrive] = useState<string | null>(null);
  const { elegirCarpeta, abriendoPicker, errorPicker, limpiarErrorPicker } = useGoogleDrivePicker(Boolean(pickerDriveDisponible && correoDrive && onCarpetaDrive));
  const lecturaRef = useRef<AbortController | null>(null);
  /**
   * Carpeta de borrador de este formulario. Se crea con la primera subida y
   * no al renderizar: Next.js no admite valores aleatorios en el prerender.
   */
  const borradorRef = useRef<string | null>(null);
  const ocupado = estado.fase === "subiendo" || estado.fase === "leyendo" || revisandoDrive || abriendoPicker;

  // Al salir de la página se corta la lectura en curso.
  useEffect(() => () => lecturaRef.current?.abort(), []);

  function soltar(transferencia: DataTransfer) {
    if (ocupado || bloqueado) return;
    archivosSoltados(transferencia)
      .then(subirYLeer)
      .catch(() => setErroresSubida(["No se pudo leer la carpeta. Intenta elegir los archivos con el botón."]));
  }
  useImperativeHandle(soltarRef, () => soltar);

  async function subirYLeer(seleccion: File[]) {
    const lista = seleccion.filter((a) => !esDeSistema(a.name));
    if (lista.length === 0 || ocupado) return;
    setErroresSubida([]);
    onLeyendo(true);
    borradorRef.current ??= crypto.randomUUID();
    const borradorId = borradorRef.current;

    const supabase = createClient();
    const fallos: string[] = [];
    let terminados = 0;
    setEstado({ fase: "subiendo", texto: `Subiendo 0 de ${lista.length}` });
    const resultados = await enParalelo(lista, SUBIDAS_SIMULTANEAS, async (archivo): Promise<ArchivoLeido | null> => {
      try {
        const validacion = archivoBorradorSchema.safeParse({
          borradorId,
          nombre: archivo.name,
          mimeType: tipoDeArchivo(archivo.name, archivo.type),
          tamanoBytes: archivo.size,
        });
        if (!validacion.success) throw new Error(validacion.error.issues[0]?.message ?? "Archivo no válido");
        const { nombre, mimeType, tamanoBytes } = validacion.data;
        const { bucket, storagePath, token } = await prepararSubidaBorrador(validacion.data);
        const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(storagePath, token, archivo, { contentType: mimeType });
        if (error) throw error;
        return { nombre, mimeType, tamanoBytes, storagePath };
      } catch (e) {
        fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
        return null;
      } finally {
        terminados++;
        setEstado({ fase: "subiendo", texto: `Subiendo ${terminados} de ${lista.length}: ${archivo.name}` });
      }
    });
    const subidos = resultados.filter((a) => a !== null);
    setErroresSubida(fallos);

    const todos = [...archivos, ...subidos];
    onArchivos(todos);
    if (subidos.length === 0) {
      setEstado({ fase: "inactivo" });
      onLeyendo(false);
      return;
    }
    await leer(todos, carpetaDrive ?? null);
  }

  async function vincularDrive(enlaceObjetivo = enlaceDrive, desdePicker = false) {
    if (ocupado || bloqueado || enlaceObjetivo.trim() === "") return;
    setErrorDrive(null);
    limpiarErrorPicker();
    setRevisandoDrive(true);
    try {
      const resultado = await inspeccionarCarpetaDrive(enlaceObjetivo);
      if ("error" in resultado) {
        if (desdePicker) {
          setEnlaceDrive(enlaceObjetivo);
          setAbiertoDrive(true);
        }
        setErrorDrive(resultado.error);
        return;
      }
      onCarpetaDrive?.(resultado.carpeta);
      setAbiertoDrive(false);
      setEnlaceDrive("");
      setRevisandoDrive(false);
      await leer(archivos, resultado.carpeta);
    } catch {
      if (desdePicker) {
        setEnlaceDrive(enlaceObjetivo);
        setAbiertoDrive(true);
      }
      setErrorDrive("No se pudo revisar la carpeta en Drive. Intenta de nuevo.");
    } finally {
      setRevisandoDrive(false);
    }
  }

  async function elegirDriveConPicker(cambiarCuenta = false) {
    if (ocupado || bloqueado) return;
    setErrorDrive(null);
    const elegida = await elegirCarpeta({ cambiarCuenta });
    if (!elegida) return;
    await vincularDrive(enlaceCarpeta(elegida.id), true);
  }

  async function leer(lista: ArchivoLeido[], drive: CarpetaDriveBorrador | null = carpetaDrive ?? null) {
    lecturaRef.current?.abort();
    const control = new AbortController();
    lecturaRef.current = control;
    onLeyendo(true);
    onInicio();
    setSinTexto([]);
    const elegidos = archivosParaLectura(lista);
    if (elegidos.length === 0 && !drive) {
      lecturaRef.current = null;
      onLeyendo(false);
      setEstado({ fase: "error", texto: "Hugo solo lee documentos con texto. Sube la ficha MGA o el documento técnico." });
      return;
    }
    setEstado({
      fase: "leyendo",
      texto: drive
        ? `Hugo revisa los documentos clave de ${drive.nombre}`
        : elegidos.length < lista.length
          ? `Hugo lee los ${elegidos.length} documentos principales de ${lista.length}`
          : "Hugo empieza a leer el expediente",
    });

    let dudas: string[] = [];
    let llenados = 0;
    let error: string | null = null;
    const procesar = (evento: EventoLectura) => {
      switch (evento.tipo) {
        case "leyendo":
          setEstado({ fase: "leyendo", texto: `Leyendo ${evento.archivo}, ${evento.indice} de ${evento.total}` });
          break;
        case "sin-texto":
          setSinTexto((s) => [...s, evento.archivo]);
          break;
        case "analizando":
          setEstado({ fase: "leyendo", texto: "Hugo está llenando el formulario" });
          break;
        case "campo":
          if (onCampo(evento.campo, evento.valor, evento.fuente)) llenados++;
          break;
        case "error":
          error = evento.mensaje;
          break;
        case "fin":
          dudas = evento.dudas;
          break;
      }
    };

    try {
      const res = await fetch("/api/proyectos/leer-expediente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivos: elegidos, ...(drive ? { carpetaDriveId: drive.carpetaId } : {}) }),
        signal: control.signal,
      });
      if (!res.ok || !res.body) throw new Error((await res.text().catch(() => "")) || "No se pudo leer el expediente.");

      const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let pendiente = "";
      for (;;) {
        const { value, done } = await lector.read();
        if (done) break;
        pendiente += value;
        const lineas = pendiente.split("\n");
        pendiente = lineas.pop() ?? "";
        for (const linea of lineas) if (linea.trim()) procesar(JSON.parse(linea) as EventoLectura);
      }
      if (pendiente.trim()) procesar(JSON.parse(pendiente) as EventoLectura);
    } catch (e) {
      if (control.signal.aborted) return;
      error = e instanceof Error ? e.message : "No se pudo leer el expediente.";
    }
    if (control.signal.aborted) return;
    lecturaRef.current = null;
    onLeyendo(false);
    if (!error) onLeido?.(dudas);
    setEstado(error ? { fase: "error", texto: error } : { fase: "listo", llenados });
  }

  async function quitar(archivo: ArchivoLeido) {
    onArchivos(archivos.filter((a) => a.storagePath !== archivo.storagePath));
    // Si falla, el archivo queda huérfano en la carpeta de borradores: no vale la pena avisar.
    await quitarArchivoBorrador(archivo.storagePath).catch(() => undefined);
  }

  return (
    <section className="relative isolate space-y-3.5 overflow-hidden rounded-[22px] border border-slate-200/90 bg-white p-4 shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.06)] dark:border-white/10 dark:bg-[#0d0e12] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.08),0_16px_40px_rgb(0_0_0/0.4)]">
      <HaloHugo className="opacity-35 dark:opacity-75" />
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <MarcaHugo />
          <span className="rounded-full border border-slate-200/80 bg-slate-100/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
            Expediente
          </span>
        </div>
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Comparte los documentos que tengas
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Sube la ficha MGA, el documento técnico o las cartas. Completaré lo que encuentre y revisaremos las dudas juntos. Los archivos
            pasan al expediente al crear el proyecto.
          </p>
        </div>
      </div>

      <label
        // Sin estos manejadores el navegador abre el archivo soltado en vez de subirlo.
        onDragOver={(e) => {
          e.preventDefault();
          if (!ocupado) setArrastrando(true);
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastrando(false);
          soltar(e.dataTransfer);
        }}
        className={cn(
          "flex items-center gap-3 rounded-2xl border border-dashed border-slate-300/90 bg-white/85 px-4 py-3 shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_8px_24px_rgb(15_23_42/0.05)] backdrop-blur-xs transition-all dark:border-white/15 dark:bg-[#1e2027]/85 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.06),0_12px_32px_rgb(0_0_0/0.35)]",
          ocupado
            ? "cursor-wait opacity-75"
            : "cursor-pointer hover:border-blue-400/70 hover:bg-white dark:hover:border-blue-400/50 dark:hover:bg-[#1e2027]",
          arrastrando &&
            "border-blue-500 bg-blue-50/70 shadow-[0_0_0_1px_rgb(37_99_235/0.25),0_12px_32px_rgb(29_78_216/0.12)] dark:border-blue-400 dark:bg-blue-950/35",
        )}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
          <FileUpIcon size={16} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">
            {ocupado
              ? estado.fase === "subiendo"
                ? "Subiendo el expediente"
                : revisandoDrive
                  ? "Revisando la carpeta de Google Drive"
                  : "Hugo está revisando el expediente"
              : archivos.length > 0 || carpetaDrive
                ? "Agrega más documentos"
                : "Selecciona o arrastra los documentos o la carpeta del expediente"}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
            {ocupado ? "Puedes revisar los campos mientras tanto" : "PDF, Word, Excel o texto. Máximo 50 MB por archivo"}
          </span>
        </span>
        <input
          type="file"
          multiple
          accept={ACEPTA_DOCUMENTOS}
          disabled={ocupado}
          onChange={(e) => {
            void subirYLeer(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <label
          className={cn(
            "inline-flex items-center gap-1.5 text-xs text-slate-600 underline-offset-2 dark:text-slate-400",
            ocupado ? "opacity-50" : "cursor-pointer hover:underline",
          )}
        >
          <FolderUp size={13} />
          O elige una carpeta completa
          <input
            type="file"
            // React no tipa `webkitdirectory`: se pone a mano para elegir carpetas.
            ref={(el) => el?.setAttribute("webkitdirectory", "")}
            disabled={ocupado}
            onChange={(e) => {
              void subirYLeer(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
            className="sr-only"
          />
        </label>
        {correoDrive && onCarpetaDrive && !carpetaDrive && !abiertoDrive && (
          <>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => {
                setErrorDrive(null);
                if (pickerDriveDisponible) {
                  void elegirDriveConPicker();
                } else {
                  setAbiertoDrive(true);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 underline-offset-2 hover:underline disabled:opacity-50 dark:text-slate-400"
            >
              {abriendoPicker ? <Loader2 className="size-3.5 animate-spin" /> : <IconoDrive className="size-3.5" />}
              {abriendoPicker ? "Abriendo Google Drive…" : "Vincular una carpeta de Google Drive"}
            </button>
            {pickerDriveDisponible && (
              <>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void elegirDriveConPicker(true)}
                  className="cursor-pointer text-xs text-slate-500 underline-offset-2 hover:underline disabled:opacity-50 dark:text-slate-500"
                >
                  Cambiar cuenta de Drive
                </button>
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => {
                    setErrorDrive(null);
                    limpiarErrorPicker();
                    setAbiertoDrive(true);
                  }}
                  className="cursor-pointer text-xs text-slate-500 underline-offset-2 hover:underline disabled:opacity-50 dark:text-slate-500"
                >
                  O pegar enlace
                </button>
              </>
            )}
          </>
        )}
      </div>

      {!abiertoDrive && errorPicker && <p className="text-xs text-red-600 dark:text-red-400">{errorPicker}</p>}

      {correoDrive && onCarpetaDrive && !carpetaDrive && abiertoDrive && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-3 text-sm dark:border-white/10 dark:bg-[#1e2027]/90">
          <div className="flex items-start gap-2">
            <IconoDrive className="mt-0.5 size-4" />
            <div className="space-y-1">
              <p className="font-medium text-slate-900 dark:text-slate-100">Vincular una carpeta de Google Drive</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Comparte la carpeta con <span className="font-medium text-slate-800 select-all dark:text-slate-200">{correoDrive}</span> como lector y
                pega aquí su enlace. Hugo leerá los documentos clave y la carpeta quedará vinculada al crear el proyecto.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              value={enlaceDrive}
              onChange={(e) => setEnlaceDrive(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void vincularDrive();
                }
              }}
              placeholder="https://drive.google.com/drive/folders/…"
              aria-label="Enlace de la carpeta de Google Drive"
              className="min-w-64 flex-1"
              autoFocus
            />
            <Button type="button" size="sm" disabled={ocupado || enlaceDrive.trim() === ""} onClick={() => void vincularDrive()}>
              {revisandoDrive && <Loader2 className="animate-spin" />}
              Vincular y leer
            </Button>
            {pickerDriveDisponible && (
              <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => void elegirDriveConPicker()}>
                {abriendoPicker ? <Loader2 className="animate-spin" /> : <IconoDrive className="size-3.5" />}
                Elegir en Drive
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={revisandoDrive || abriendoPicker}
              onClick={() => {
                setAbiertoDrive(false);
                setErrorDrive(null);
                limpiarErrorPicker();
              }}
            >
              Cancelar
            </Button>
          </div>
          {(errorPicker || errorDrive) && <p className="text-xs text-red-600 dark:text-red-400">{errorPicker ?? errorDrive}</p>}
        </div>
      )}

      {carpetaDrive && onCarpetaDrive && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-2 text-xs dark:border-white/10 dark:bg-[#1e2027]/90">
          <div className="flex min-w-0 items-center gap-2">
            <IconoDrive className="size-4" />
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-900 dark:text-slate-100" title={carpetaDrive.nombre}>
                {carpetaDrive.nombre}
              </p>
              <p className="flex flex-wrap gap-x-2.5 text-slate-500 dark:text-slate-400">
                <span>{carpetaDrive.archivos === 1 ? "1 archivo en Drive" : `${carpetaDrive.archivos} archivos en Drive`}</span>
                <span>Se vinculará al crear el proyecto</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={ocupado}
            aria-label={`Quitar carpeta ${carpetaDrive.nombre}`}
            onClick={() => onCarpetaDrive(null)}
            className="grid size-6 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {archivos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {(verTodos ? archivos : archivos.slice(0, ARCHIVOS_VISIBLES)).map((a) => (
            <li
              key={a.storagePath}
              className="flex max-w-full items-center gap-x-1.5 rounded-full border border-slate-200/80 bg-white/90 py-0.5 pr-1 pl-2.5 text-xs shadow-2xs backdrop-blur-xs dark:border-white/10 dark:bg-[#1e2027]/90"
            >
              <IconoDocumento nombre={a.nombre} />
              <span className="max-w-56 truncate text-slate-800 dark:text-slate-100">{a.nombre}</span>
              <button
                type="button"
                disabled={ocupado}
                aria-label={`Quitar ${a.nombre}`}
                onClick={() => void quitar(a)}
                className="grid size-5 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X size={12} />
              </button>
            </li>
          ))}
          {archivos.length > ARCHIVOS_VISIBLES && (
            <li>
              <button
                type="button"
                onClick={() => setVerTodos((v) => !v)}
                className="rounded-full px-2.5 py-0.5 text-xs font-medium text-slate-600 underline underline-offset-2 hover:no-underline dark:text-slate-300"
              >
                {verTodos ? "Ver menos" : `Y ${archivos.length - ARCHIVOS_VISIBLES} más`}
              </button>
            </li>
          )}
        </ul>
      )}

      {(estado.fase === "subiendo" || estado.fase === "leyendo") && (
        <div className="flex items-center gap-2 px-1">
          <OrbeHugo className="size-4" />
          <ThoughtLine
            label={estado.texto}
            working
            glyph="none"
            showTimer
            collapsible={false}
            fontSize={13}
            className="text-slate-700 dark:text-slate-200"
          />
        </div>
      )}
      {estado.fase === "listo" && (
        <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
          <Check size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            {estado.llenados > 0
              ? `Hugo llenó ${estado.llenados} ${estado.llenados === 1 ? "campo" : "campos"}. Revísalos antes de crear el proyecto.`
              : "Hugo no encontró datos nuevos para el formulario."}
          </span>
        </p>
      )}
      {estado.fase === "error" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} className="shrink-0" />
            {estado.texto}
          </span>
          {(archivos.length > 0 || carpetaDrive) && (
            <button type="button" onClick={() => void leer(archivos, carpetaDrive ?? null)} className="font-medium underline underline-offset-2 hover:no-underline">
              Volver a intentar
            </button>
          )}
        </div>
      )}
      {sinTexto.length > 0 && (
        <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <OrbeHugo className="mt-0.5 size-3.5" />
          <span>Sin texto para Hugo (escaneos o imágenes): {sinTexto.join(", ")}. Igual pasan al expediente.</span>
        </p>
      )}
      {erroresSubida.map((e) => (
        <p key={e} className="text-xs text-red-600 dark:text-red-400">
          {e}
        </p>
      ))}

      {propuestas.length > 0 && (
        <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            <OrbeHugo className="size-3.5" />
            <span>Hugo encontró otro valor en campos que ya llenaste</span>
          </p>
          <ul className="space-y-1.5">
            {propuestas.map((p) => (
              <li
                key={p.campo}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs shadow-2xs dark:border-white/10 dark:bg-[#1e2027]/90"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground">{p.etiqueta}: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{p.texto}</span>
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
    </section>
  );
}
