"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { AlertTriangle, Check, Loader2, Sparkles, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { prepararSubidaBorrador, quitarArchivoBorrador } from "../actions";
import type { CampoLectura, EventoLectura, ValorLectura } from "../lectura-expediente";
import { archivoBorradorSchema, type archivoLeidoSchema, TIPOS_PERMITIDOS } from "../schemas";
import { IconoDocumento } from "./icono-documento";
import { archivosSoltados, esDeSistema } from "./subir-documentos";

export type ArchivoLeido = z.infer<typeof archivoLeidoSchema>;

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
  onArchivos,
  onLeyendo,
  onInicio,
  onCampo,
  propuestas,
  onUsarPropuesta,
  onDescartarPropuesta,
}: {
  archivos: ArchivoLeido[];
  onArchivos: (archivos: ArchivoLeido[]) => void;
  onLeyendo: (leyendo: boolean) => void;
  /** Empieza una lectura: las propuestas anteriores dejan de valer. */
  onInicio: () => void;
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
  const lecturaRef = useRef<AbortController | null>(null);
  /**
   * Carpeta de borrador de este formulario. Se crea con la primera subida y
   * no al renderizar: Next.js no admite valores aleatorios en el prerender.
   */
  const borradorRef = useRef<string | null>(null);
  const ocupado = estado.fase === "subiendo" || estado.fase === "leyendo";

  // Al salir de la página se corta la lectura en curso.
  useEffect(() => () => lecturaRef.current?.abort(), []);

  async function subirYLeer(seleccion: File[]) {
    const lista = seleccion.filter((a) => !esDeSistema(a.name));
    if (lista.length === 0 || ocupado) return;
    setErroresSubida([]);
    onLeyendo(true);
    borradorRef.current ??= crypto.randomUUID();
    const borradorId = borradorRef.current;

    const supabase = createClient();
    const subidos: ArchivoLeido[] = [];
    const fallos: string[] = [];
    for (const [i, archivo] of lista.entries()) {
      setEstado({ fase: "subiendo", texto: `Subiendo ${i + 1} de ${lista.length}: ${archivo.name}` });
      try {
        const validacion = archivoBorradorSchema.safeParse({
          borradorId,
          nombre: archivo.name,
          mimeType: archivo.type,
          tamanoBytes: archivo.size,
        });
        if (!validacion.success) throw new Error(validacion.error.issues[0]?.message ?? "Archivo no válido");
        const { nombre, mimeType, tamanoBytes } = validacion.data;
        const { bucket, storagePath, token } = await prepararSubidaBorrador(validacion.data);
        const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(storagePath, token, archivo, { contentType: mimeType });
        if (error) throw error;
        subidos.push({ nombre, mimeType, tamanoBytes, storagePath });
      } catch (e) {
        fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
      }
    }
    setErroresSubida(fallos);

    const todos = [...archivos, ...subidos];
    onArchivos(todos);
    if (subidos.length === 0) {
      setEstado({ fase: "inactivo" });
      onLeyendo(false);
      return;
    }
    await leer(todos);
  }

  async function leer(lista: ArchivoLeido[]) {
    lecturaRef.current?.abort();
    const control = new AbortController();
    lecturaRef.current = control;
    onLeyendo(true);
    onInicio();
    setSinTexto([]);
    setEstado({ fase: "leyendo", texto: "Hugo empieza a leer el expediente" });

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
          break;
      }
    };

    try {
      const res = await fetch("/api/proyectos/leer-expediente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivos: lista }),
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
    setEstado(error ? { fase: "error", texto: error } : { fase: "listo", llenados });
  }

  async function quitar(archivo: ArchivoLeido) {
    onArchivos(archivos.filter((a) => a.storagePath !== archivo.storagePath));
    // Si falla, el archivo queda huérfano en la carpeta de borradores: no vale la pena avisar.
    await quitarArchivoBorrador(archivo.storagePath).catch(() => undefined);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-azul-marca/20 bg-azul-marca/[0.04] p-4 dark:border-azul-claro-marca/25 dark:bg-azul-claro-marca/[0.06]">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-azul-marca/10 text-azul-marca dark:bg-azul-claro-marca/15 dark:text-azul-claro-marca">
          <Sparkles size={16} />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">¿Ya tienes el expediente? Hugo llena el formulario</h2>
          <p className="text-xs text-muted-foreground">
            Sube la ficha MGA, el documento técnico o las cartas. Hugo completa los campos que encuentre y tú los revisas. Los archivos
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
          if (ocupado) return;
          archivosSoltados(e.dataTransfer)
            .then(subirYLeer)
            .catch(() => setErroresSubida(["No se pudo leer la carpeta. Intenta elegir los archivos con el botón."]));
        }}
        className={cn(
          "flex items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 bg-white px-4 py-3 dark:border-white/15 dark:bg-[#121824]",
          ocupado ? "cursor-wait opacity-80" : "cursor-pointer hover:border-slate-400 dark:hover:border-white/30",
          arrastrando && "border-blue-400 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30",
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {ocupado ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">
            {ocupado ? estado.texto : archivos.length > 0 ? "Agrega más documentos" : "Selecciona o arrastra los documentos o la carpeta del expediente"}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
            {ocupado ? "Puedes revisar los campos mientras tanto" : "PDF, Word, Excel o texto. Máximo 50 MB por archivo"}
          </span>
        </span>
        <input
          type="file"
          multiple
          accept={TIPOS_PERMITIDOS.join(",")}
          disabled={ocupado}
          onChange={(e) => {
            void subirYLeer(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
          className="sr-only"
        />
      </label>

      {archivos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {archivos.map((a) => (
            <li
              key={a.storagePath}
              className="flex max-w-full items-center gap-x-1.5 rounded-full border border-border bg-white py-0.5 pl-2.5 pr-1 text-xs dark:bg-[#121824]"
            >
              <IconoDocumento nombre={a.nombre} />
              <span className="max-w-56 truncate">{a.nombre}</span>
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
        </ul>
      )}

      {estado.fase === "listo" && (
        <p className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
          <Check size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          {estado.llenados > 0
            ? `Hugo llenó ${estado.llenados} ${estado.llenados === 1 ? "campo" : "campos"}. Revísalos antes de crear el proyecto.`
            : "Hugo no encontró datos nuevos para el formulario."}
        </p>
      )}
      {estado.fase === "error" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} className="shrink-0" />
            {estado.texto}
          </span>
          {archivos.length > 0 && (
            <button type="button" onClick={() => void leer(archivos)} className="font-medium underline underline-offset-2 hover:no-underline">
              Volver a intentar
            </button>
          )}
        </div>
      )}
      {sinTexto.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Sin texto para Hugo (escaneos o imágenes): {sinTexto.join(", ")}. Igual pasan al expediente.
        </p>
      )}
      {erroresSubida.map((e) => (
        <p key={e} className="text-xs text-red-600 dark:text-red-400">
          {e}
        </p>
      ))}

      {propuestas.length > 0 && (
        <div className="space-y-2 border-t border-azul-marca/15 pt-3 dark:border-azul-claro-marca/20">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Hugo encontró otro valor en campos que ya llenaste</p>
          <ul className="space-y-1.5">
            {propuestas.map((p) => (
              <li key={p.campo} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-white px-3 py-2 text-xs dark:bg-[#121824]">
                <span className="min-w-0 flex-1">
                  <span className="text-muted-foreground">{p.etiqueta}: </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{p.texto}</span>
                  {p.fuente && <span className="ml-2 text-muted-foreground">{p.fuente}</span>}
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button size="xs" variant="outline" onClick={() => onUsarPropuesta(p)}>
                    Usar
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => onDescartarPropuesta(p)}>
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
