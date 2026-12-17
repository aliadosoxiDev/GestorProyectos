"use client";

import { ArrowUpIcon, FileUpIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { CLASE_COMPOSITOR_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ThoughtLine } from "@/components/ui/thought-line";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { prepararSubidaBiblioteca, registrarDocumentoBiblioteca, type DuplicadoBiblioteca } from "../actions";
import { CATEGORIAS } from "../domain/categorias";
import { ACEPTA_BIBLIOTECA, archivoBibliotecaSchema, hrefDocumentoBiblioteca, type DestinoSubida } from "../schemas";

type ElementoSubida = {
  clave: string;
  archivo: File;
  mimeType: string;
  error: string | null;
  duplicado: DuplicadoBiblioteca | null;
};

/** Algunos navegadores no reconocen `.md` y lo entregan sin tipo. */
function tipoDe(archivo: File) {
  if (archivo.type) return archivo.type;
  return archivo.name.toLowerCase().endsWith(".md") ? "text/markdown" : "";
}

function tamanoLegible(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function huellaDe(archivo: File): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const resumen = await globalThis.crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, "0")).join("");
}

function validarElemento(archivo: File): ElementoSubida {
  const mimeType = tipoDe(archivo);
  const validacion = archivoBibliotecaSchema.safeParse({
    nombre: archivo.name,
    mimeType,
    tamanoBytes: archivo.size,
  });
  return {
    clave: `${archivo.name}-${archivo.size}-${archivo.lastModified}`,
    archivo,
    mimeType,
    error: validacion.success ? null : validacion.error.issues[0].message,
    duplicado: null,
  };
}

/**
 * Formulario simple de subida a la biblioteca: solo pide el o los archivos
 * (y una nota opcional para darle contexto a Hugo). Si el archivo ya existe
 * (mismo SHA-256), avisa antes de subirlo y enlaza al existente. Si es nuevo,
 * Hugo lo lee en segundo plano y lo ubica donde aplica. Con `destino` (se
 * abrió dentro de una carpeta), los archivos quedan en ella.
 */
export function SubirDocumento({
  abierto,
  onAbierto,
  destino,
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  destino?: DestinoSubida;
}) {
  const [elementos, setElementos] = useState<ElementoSubida[]>([]);
  const [nota, setNota] = useState("");
  const [arrastrando, setArrastrando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);
  const idArchivo = useId();
  const idNota = useId();

  function agregarArchivos(lista: FileList | File[]) {
    setErrorGeneral(null);
    const nuevos = Array.from(lista).map(validarElemento);
    setElementos((actual) => {
      const claves = new Set(actual.map((e) => e.clave));
      return [...actual, ...nuevos.filter((n) => !claves.has(n.clave))];
    });
  }

  function quitar(clave: string) {
    setElementos((actual) => actual.filter((e) => e.clave !== clave));
    setErrorGeneral(null);
  }

  const porSubir = elementos.filter((e) => e.error === null && e.duplicado === null);
  const hayErroresArchivo = elementos.some((e) => e.error !== null);

  const subir = () =>
    iniciar(async () => {
      setErrorGeneral(null);
      if (elementos.length === 0) {
        setErrorGeneral("Elige al menos un archivo para subir.");
        return;
      }
      if (hayErroresArchivo || porSubir.length === 0) return;

      const supabase = createClient();
      const fallidos = new Set<string>();
      const duplicados = new Map<string, DuplicadoBiblioteca>();

      for (const [i, item] of porSubir.entries()) {
        setProgreso(porSubir.length > 1 ? `Subiendo ${i + 1} de ${porSubir.length}` : "Subiendo");
        try {
          const datos = archivoBibliotecaSchema.parse({
            nombre: item.archivo.name,
            mimeType: item.mimeType,
            tamanoBytes: item.archivo.size,
          });
          const sha256 = await huellaDe(item.archivo);
          const preparacion = await prepararSubidaBiblioteca({ ...datos, sha256 });
          if ("duplicado" in preparacion) {
            duplicados.set(item.clave, preparacion.duplicado);
            continue;
          }

          const { error } = await supabase.storage
            .from(preparacion.bucket)
            .uploadToSignedUrl(preparacion.storagePath, preparacion.token, item.archivo, { contentType: datos.mimeType });
          if (error) throw error;

          const registro = await registrarDocumentoBiblioteca(
            { ...datos, storagePath: preparacion.storagePath, sha256 },
            nota,
            destino,
          );
          if ("duplicado" in registro) {
            duplicados.set(item.clave, registro.duplicado);
          }
        } catch {
          fallidos.add(item.clave);
        }
      }

      setProgreso(null);
      if (fallidos.size > 0 || duplicados.size > 0) {
        setElementos((actual) =>
          actual
            .filter((e) => fallidos.has(e.clave) || duplicados.has(e.clave) || e.duplicado !== null)
            .map((e) => (duplicados.has(e.clave) ? { ...e, duplicado: duplicados.get(e.clave)! } : e)),
        );
        if (fallidos.size > 0 && duplicados.size > 0) {
          setErrorGeneral("Algunos archivos no se pudieron subir y otros ya estaban en la biblioteca.");
        } else if (duplicados.size > 0) {
          setErrorGeneral(
            duplicados.size === 1
              ? "Este archivo ya estaba en la biblioteca."
              : "Estos archivos ya estaban en la biblioteca.",
          );
        } else {
          setErrorGeneral(
            fallidos.size === 1
              ? "No se pudo subir este archivo. Inténtalo de nuevo."
              : "No se pudieron subir estos archivos. Inténtalo de nuevo.",
          );
        }
        return;
      }
      onAbierto(false);
    });

  return (
    <Sheet open={abierto} onOpenChange={onAbierto}>
      <SheetContent className="isolate gap-0 overflow-hidden bg-white text-slate-900 data-[side=right]:w-full data-[side=right]:sm:max-w-md dark:bg-[#0d0e12] dark:text-slate-100">
        <HaloHugo />
        <SheetHeader className="gap-2 border-b border-slate-200/70 px-4 pt-3.5 pb-4 dark:border-white/10">
          <div className="flex items-center gap-2 pr-8">
            <MarcaHugo />
            <span className="rounded-full border border-slate-200/80 bg-slate-100/80 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
              Biblioteca
            </span>
          </div>
          <SheetTitle className="mt-1 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Subir a la biblioteca
          </SheetTitle>
          <SheetDescription className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {destino
              ? `Se guardan en la carpeta ${destino.nombre ?? CATEGORIAS[destino.categoria].nombre}. Hugo los lee y les pone título y descripción.`
              : "Elige los archivos y Hugo se encarga de leerlos, clasificarlos y ubicarlos donde aplican."}
          </SheetDescription>
        </SheetHeader>

        <form
          id="formulario-subir-biblioteca"
          className="scroll-sutil min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            subir();
          }}
        >
          <div className="space-y-2">
            <label htmlFor={idArchivo} className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Archivo
            </label>
            <button
              type="button"
              disabled={pendiente}
              onClick={() => entrada.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!pendiente) setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastrando(false);
                if (!pendiente && e.dataTransfer.files.length > 0) agregarArchivos(e.dataTransfer.files);
              }}
              className={cn(
                "flex w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[22px] border border-dashed border-slate-300/90 bg-white/85 px-4 py-7 text-center shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.06)] backdrop-blur-xs transition-all hover:border-blue-400/70 hover:bg-white disabled:cursor-default disabled:opacity-70 dark:border-white/15 dark:bg-[#1e2027]/85 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.06),0_14px_36px_rgb(0_0_0/0.35)] dark:hover:border-blue-400/50 dark:hover:bg-[#1e2027]",
                arrastrando &&
                  "border-blue-500 bg-blue-50/70 shadow-[0_0_0_1px_rgb(37_99_235/0.25),0_12px_32px_rgb(29_78_216/0.12)] dark:border-blue-400 dark:bg-blue-950/35",
              )}
            >
              <span className="grid size-10 place-items-center rounded-full bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-200 dark:ring-white/10">
                <FileUpIcon size={18} />
              </span>
              <span>
                <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">Elige o arrastra los archivos</span>
                <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                  PDF, Word, Excel o texto. Máximo 50 MB
                </span>
              </span>
            </button>
            <input
              ref={entrada}
              id={idArchivo}
              type="file"
              multiple
              accept={ACEPTA_BIBLIOTECA}
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) agregarArchivos(e.target.files);
                e.target.value = "";
              }}
            />

            {elementos.length > 0 && (
              <ul className="space-y-2 pt-1">
                {elementos.map((item) => (
                  <li
                    key={item.clave}
                    className={cn(
                      "rounded-2xl border px-3.5 py-2.5 text-sm",
                      item.error
                        ? "border-destructive/40 bg-destructive/5"
                        : item.duplicado
                          ? "border-amber-300/80 bg-amber-50/70 dark:border-amber-400/25 dark:bg-amber-500/10"
                          : "border-slate-200/80 bg-slate-100/90 dark:border-white/10 dark:bg-white/10",
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <IconoDocumento nombre={item.archivo.name} className="size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-900 dark:text-slate-100">{item.archivo.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{tamanoLegible(item.archivo.size)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={pendiente}
                        onClick={() => quitar(item.clave)}
                        aria-label={`Quitar ${item.archivo.name}`}
                        className="cursor-pointer rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                      >
                        <XIcon size={14} />
                      </button>
                    </div>
                    {item.error && <p className="mt-1 text-xs text-destructive">{item.error}</p>}
                    {item.duplicado && (
                      <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-200">
                        Ya está en la biblioteca como{" "}
                        <Link
                          href={hrefDocumentoBiblioteca(item.duplicado.id)}
                          onClick={() => onAbierto(false)}
                          className="font-medium underline underline-offset-2 hover:text-amber-950 dark:hover:text-white"
                        >
                          {item.duplicado.titulo}
                        </Link>
                        .
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div
            className={cn(
              CLASE_COMPOSITOR_HUGO,
              "space-y-2 p-3.5 transition-shadow focus-within:shadow-[0_0_0_1px_rgb(37_99_235/0.45),0_12px_32px_rgb(29_78_216/0.12)] dark:focus-within:shadow-[0_0_0_1px_rgb(96_165_250/0.45),0_16px_40px_rgb(0_0_0/0.5)]",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={idNota} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <OrbeHugo className="size-4" />
                <span>Nota para Hugo</span>
              </label>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">Opcional</span>
            </div>
            <textarea
              id={idNota}
              rows={3}
              value={nota}
              maxLength={600}
              disabled={pendiente}
              placeholder="Cuéntale en una línea qué es o en qué proyectos aplica. Ej. Concepto del tributarista sobre autorretención, dic. 2026"
              onChange={(e) => setNota(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && porSubir.length > 0 && !hayErroresArchivo && !pendiente) {
                  e.preventDefault();
                  subir();
                }
              }}
              className="block w-full resize-none bg-transparent text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 disabled:opacity-60 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
              <span>Hugo usa esta pista para clasificar y ubicar el archivo.</span>
              {nota.length > 0 && <span className="shrink-0 tabular-nums">{nota.length} / 600</span>}
            </div>
          </div>

          {pendiente && (
            <div className="px-1">
              <ThoughtLine
                label={progreso ? `${progreso} para Hugo…` : "Entregando a Hugo…"}
                working
                fontSize={13}
                showTimer
                collapsible={false}
                className="text-slate-600 dark:text-slate-300"
              />
            </div>
          )}
        </form>

        <SheetFooter className="flex-row items-center justify-end border-t border-slate-200/70 bg-white/80 backdrop-blur-xs dark:border-white/10 dark:bg-[#0d0e12]/80">
          {errorGeneral && <p className="mr-auto text-sm text-destructive">{errorGeneral}</p>}
          <Button variant="ghost" className="rounded-full" onClick={() => onAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="formulario-subir-biblioteca"
            disabled={pendiente || porSubir.length === 0 || hayErroresArchivo}
            className="rounded-full bg-slate-900 px-4 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <ArrowUpIcon className="size-4" />
            {pendiente
              ? (progreso ?? "Enviando")
              : porSubir.length > 1
                ? `Enviar ${porSubir.length} a Hugo`
                : "Enviar a Hugo"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
