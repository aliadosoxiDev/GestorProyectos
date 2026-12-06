"use client";

import { FileUpIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { prepararSubidaBiblioteca, registrarDocumentoBiblioteca, type DuplicadoBiblioteca } from "../actions";
import { ACEPTA_BIBLIOTECA, archivoBibliotecaSchema, hrefDocumentoBiblioteca } from "../schemas";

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
 * Hugo lo lee en segundo plano y lo ubica donde aplica.
 */
export function SubirDocumento({ abierto, onAbierto }: { abierto: boolean; onAbierto: (abierto: boolean) => void }) {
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
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b border-slate-100 dark:border-white/10">
          <SheetTitle>Subir a la biblioteca</SheetTitle>
          <SheetDescription>
            Elige el archivo y Hugo se encarga de leerlo, clasificarlo y ubicarlo donde aplica.
          </SheetDescription>
        </SheetHeader>

        <form
          id="formulario-subir-biblioteca"
          className="scroll-sutil flex-1 space-y-4 overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            subir();
          }}
        >
          <div className="space-y-2">
            <label htmlFor={idArchivo} className="text-sm font-medium">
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
                "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center transition-colors hover:border-slate-400 dark:border-white/15 dark:bg-[#121824] dark:hover:border-white/30",
                arrastrando && "border-blue-400 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30",
              )}
            >
              <span className="grid size-9 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                <FileUpIcon size={17} />
              </span>
              <span>
                <span className="block text-sm font-medium">Elige o arrastra los archivos</span>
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
              <ul className="space-y-1.5">
                {elementos.map((item) => (
                  <li
                    key={item.clave}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm",
                      item.error
                        ? "border-destructive/40 bg-destructive/5"
                        : item.duplicado
                          ? "border-amber-300/80 bg-amber-50/70 dark:border-amber-400/25 dark:bg-amber-500/10"
                          : "border-slate-200 bg-slate-50/60 dark:border-white/10 dark:bg-white/5",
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
                        className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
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

          <div className="space-y-1">
            <div className="flex items-baseline justify-between">
              <label htmlFor={idNota} className="text-sm font-medium">
                Nota para Hugo
              </label>
              <span className="text-xs text-slate-400 dark:text-slate-500">Opcional</span>
            </div>
            <Input
              id={idNota}
              value={nota}
              maxLength={600}
              disabled={pendiente}
              placeholder="Ej. Concepto del tributarista sobre autorretención, dic. 2026"
              onChange={(e) => setNota(e.target.value)}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Si quieres, cuéntale en una línea qué es o en qué proyectos aplica.
            </p>
          </div>
        </form>

        <SheetFooter className="flex-row items-center justify-end border-t border-slate-100 dark:border-white/10">
          {errorGeneral && <p className="mr-auto text-sm text-destructive">{errorGeneral}</p>}
          <Button variant="ghost" onClick={() => onAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="formulario-subir-biblioteca"
            disabled={pendiente || porSubir.length === 0 || hayErroresArchivo}
          >
            {pendiente ? (progreso ?? "Subiendo") : porSubir.length > 1 ? `Subir ${porSubir.length} archivos` : "Subir"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
