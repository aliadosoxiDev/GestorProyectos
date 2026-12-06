"use client";

import { FileUpIcon } from "lucide-react";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { CategoriaBiblioteca, FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { FASES, FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { createClient } from "@/lib/supabase/client";
import { actualizarDocumentoBiblioteca, prepararSubidaBiblioteca, registrarDocumentoBiblioteca } from "../actions";
import { CATEGORIAS, ORDEN_CATEGORIAS } from "../categorias";
import { ACEPTA_BIBLIOTECA, archivoBibliotecaSchema, metadatosBibliotecaSchema, type ErroresBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";

type Campos = {
  titulo: string;
  descripcion: string;
  categoria: CategoriaBiblioteca | "";
  version: string;
  modalidades: Modalidad[];
  opciones: OpcionVinculacion[];
  fases: FaseProyecto[];
};

const VACIO: Campos = { titulo: "", descripcion: "", categoria: "", version: "", modalidades: [], opciones: [], fases: [] };

const OPCIONES_CATEGORIA = ORDEN_CATEGORIAS.map((c) => ({ value: c, label: CATEGORIAS[c].nombre }));
const OPCIONES_MODALIDAD = MODALIDADES.map((m) => ({ value: m, label: MODALIDADES_PROYECTO[m].nombre }));
const OPCIONES_OPCION = OPCIONES.map((o) => ({ value: o, label: OPCIONES_VINCULACION[o].nombre }));
const OPCIONES_FASE = FASES.map((f) => ({ value: f, label: FASES_PROYECTO[f].nombre }));

/** Mientras no se marque ninguna, el disparador dice que aplica a todas. */
const resumen = (todas: string) => (marcadas: readonly { label: ReactNode }[], total: number) =>
  marcadas.length === 0 || marcadas.length === total ? todas : marcadas.map((m) => String(m.label)).join(", ");

/** "Concepto tributario OXI-R.pdf" → "Concepto tributario OXI-R": un punto de partida para el título. */
const tituloDeArchivo = (nombre: string) => nombre.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();

/**
 * Sube un archivo a la biblioteca o corrige los datos de uno ya subido. Se
 * monta con `key` por documento, así que cada apertura parte de sus datos.
 * Primero valida los campos, luego sube el original directo a Storage y al
 * final lo registra: así un formulario incompleto no deja archivos sueltos.
 */
export function FormularioDocumento({
  abierto,
  onAbierto,
  documento,
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  /** Sin documento, sube uno nuevo. */
  documento?: ArchivoBiblioteca;
}) {
  const [campos, setCampos] = useState<Campos>(
    documento?.subido
      ? {
          titulo: documento.titulo,
          descripcion: documento.descripcion,
          categoria: documento.subido.categoria,
          version: documento.subido.version,
          modalidades: documento.subido.modalidades,
          opciones: documento.subido.opciones,
          fases: documento.subido.fases,
        }
      : VACIO,
  );
  const [archivo, setArchivo] = useState<File | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [errores, setErrores] = useState<ErroresBiblioteca>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);
  const idArchivo = useId();

  const cambiar = <K extends keyof Campos>(campo: K, valor: Campos[K]) => {
    setCampos((c) => ({ ...c, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  };

  function elegirArchivo(nuevo: File | null) {
    setErrorArchivo(null);
    setArchivo(nuevo);
    if (!nuevo) return;
    const validacion = archivoBibliotecaSchema.safeParse({ nombre: nuevo.name, mimeType: tipoDe(nuevo), tamanoBytes: nuevo.size });
    if (!validacion.success) setErrorArchivo(validacion.error.issues[0].message);
    if (!campos.titulo) cambiar("titulo", tituloDeArchivo(nuevo.name));
  }

  const guardar = () =>
    iniciar(async () => {
      setErrorGeneral(null);
      const metadatos = { ...campos, categoria: campos.categoria as CategoriaBiblioteca };
      // Mismas reglas que el servidor, para no subir el archivo si falta algo.
      const validacion = metadatosBibliotecaSchema.safeParse(metadatos);
      if (!validacion.success) {
        setErrores(z.flattenError(validacion.error).fieldErrors);
        if (!documento && !archivo) setErrorArchivo("Elige el archivo");
        return;
      }
      try {
        if (documento) {
          const r = await actualizarDocumentoBiblioteca(documento.id, metadatos);
          if ("errores" in r) return setErrores(r.errores);
          onAbierto(false);
          return;
        }

        if (!archivo) return setErrorArchivo("Elige el archivo");
        const datos = archivoBibliotecaSchema.safeParse({ nombre: archivo.name, mimeType: tipoDe(archivo), tamanoBytes: archivo.size });
        if (!datos.success) return setErrorArchivo(datos.error.issues[0].message);

        setProgreso("Subiendo el archivo");
        const { bucket, storagePath, token } = await prepararSubidaBiblioteca(datos.data);
        const { error } = await createClient()
          .storage.from(bucket)
          .uploadToSignedUrl(storagePath, token, archivo, { contentType: datos.data.mimeType });
        if (error) throw error;

        setProgreso("Registrando");
        const r = await registrarDocumentoBiblioteca({ ...datos.data, storagePath }, metadatos);
        if ("errores" in r) return setErrores(r.errores);
        onAbierto(false);
      } catch {
        setErrorGeneral(documento ? "No se pudieron guardar los cambios. Inténtalo de nuevo." : "No se pudo subir el archivo. Inténtalo de nuevo.");
      } finally {
        setProgreso(null);
      }
    });

  return (
    <Sheet open={abierto} onOpenChange={onAbierto}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-slate-100 dark:border-white/10">
          <SheetTitle>{documento ? "Editar documento" : "Subir a la biblioteca"}</SheetTitle>
          <SheetDescription>
            {documento
              ? documento.archivo
              : "Hugo lo podrá consultar en todas las conversaciones apenas termine de leerlo, en unos segundos."}
          </SheetDescription>
        </SheetHeader>

        <form
          id="formulario-documento-biblioteca"
          className="scroll-sutil flex-1 space-y-4 overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
          {!documento && (
            <div className="space-y-1">
              <label htmlFor={idArchivo} className="text-sm font-medium">
                Archivo
              </label>
              <button
                type="button"
                onClick={() => entrada.current?.click()}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 bg-white px-4 py-3 text-left hover:border-slate-400 dark:border-white/15 dark:bg-[#121824] dark:hover:border-white/30"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {archivo ? <IconoDocumento nombre={archivo.name} className="size-4" /> : <FileUpIcon size={15} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{archivo ? archivo.name : "Elige el archivo"}</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                    PDF, Word, Excel o texto. Máximo 50 MB
                  </span>
                </span>
              </button>
              <input
                ref={entrada}
                id={idArchivo}
                type="file"
                accept={ACEPTA_BIBLIOTECA}
                className="sr-only"
                onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
              />
              {errorArchivo && <p className="text-sm text-destructive">{errorArchivo}</p>}
            </div>
          )}

          <Campo etiqueta="Título" errores={errores.titulo}>
            {(id) => (
              <Input
                id={id}
                value={campos.titulo}
                maxLength={200}
                placeholder="Ej. Concepto tributario sobre autorretención en OXI-R"
                onChange={(e) => cambiar("titulo", e.target.value)}
                aria-invalid={errores.titulo ? true : undefined}
              />
            )}
          </Campo>

          <Campo
            etiqueta="Para qué sirve"
            ayuda="Hugo lee esta frase en el índice para decidir cuándo abrir el documento. Nombra los temas que cubre."
            errores={errores.descripcion}
          >
            {(id) => (
              <Textarea
                id={id}
                value={campos.descripcion}
                maxLength={600}
                placeholder="Ej. Concepto del tributarista sobre anticipo del impuesto, autorretención y retención en la fuente en OXI-R."
                onChange={(e) => cambiar("descripcion", e.target.value)}
                aria-invalid={errores.descripcion ? true : undefined}
                className="min-h-24"
              />
            )}
          </Campo>

          <div className="grid grid-cols-[minmax(0,1fr)_9rem] gap-x-3">
            <Campo etiqueta="Categoría" errores={errores.categoria}>
              {(id) => (
                <GlideSelect
                  id={id}
                  options={OPCIONES_CATEGORIA}
                  value={campos.categoria}
                  onChange={(v) => cambiar("categoria", v as CategoriaBiblioteca)}
                  placeholder="Elige la categoría"
                  menuWidth={340}
                  fullWidth
                  ariaInvalid={errores.categoria ? true : undefined}
                />
              )}
            </Campo>
            <Campo etiqueta="Versión" errores={errores.version}>
              {(id) => (
                <Input
                  id={id}
                  value={campos.version}
                  maxLength={60}
                  placeholder="Ej. dic. 2026"
                  onChange={(e) => cambiar("version", e.target.value)}
                />
              )}
            </Campo>
          </div>

          <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
            <legend className="px-1 text-sm font-medium">Dónde aplica</legend>
            <p className="-mt-1 text-xs text-slate-500 dark:text-slate-400">
              Sin marcar nada, aplica a todos los proyectos. Hugo solo lo ve en los proyectos que coinciden.
            </p>
            <Campo etiqueta="Modalidades" errores={errores.modalidades}>
              {(id) => (
                <GlideSelect
                  id={id}
                  multiple
                  options={OPCIONES_MODALIDAD}
                  value={campos.modalidades}
                  onChange={(v) => cambiar("modalidades", v as Modalidad[])}
                  formatSummary={resumen("Todas las modalidades")}
                  placeholder="Todas las modalidades"
                  menuWidth={340}
                  fullWidth
                />
              )}
            </Campo>
            <div className="grid grid-cols-2 gap-x-3">
              <Campo etiqueta="Opciones de vinculación" errores={errores.opciones}>
                {(id) => (
                  <GlideSelect
                    id={id}
                    multiple
                    options={OPCIONES_OPCION}
                    value={campos.opciones}
                    onChange={(v) => cambiar("opciones", v as OpcionVinculacion[])}
                    formatSummary={resumen("Fiducia y Convenio")}
                    placeholder="Fiducia y Convenio"
                    fullWidth
                  />
                )}
              </Campo>
              <Campo etiqueta="Fases" errores={errores.fases}>
                {(id) => (
                  <GlideSelect
                    id={id}
                    multiple
                    options={OPCIONES_FASE}
                    value={campos.fases}
                    onChange={(v) => cambiar("fases", v as FaseProyecto[])}
                    formatSummary={resumen("Todas las fases")}
                    placeholder="Todas las fases"
                    fullWidth
                  />
                )}
              </Campo>
            </div>
          </fieldset>
        </form>

        <SheetFooter className="flex-row items-center justify-end border-t border-slate-100 dark:border-white/10">
          {errorGeneral && <p className="mr-auto text-sm text-destructive">{errorGeneral}</p>}
          <Button variant="ghost" onClick={() => onAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button type="submit" form="formulario-documento-biblioteca" disabled={pendiente}>
            {pendiente ? (progreso ?? "Guardando") : documento ? "Guardar" : "Subir"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Algunos navegadores no reconocen `.md` y lo entregan sin tipo. */
function tipoDe(archivo: File) {
  if (archivo.type) return archivo.type;
  return archivo.name.toLowerCase().endsWith(".md") ? "text/markdown" : "";
}

function Campo({ etiqueta, ayuda, errores, children }: { etiqueta: string; ayuda?: string; errores?: string[]; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children(id)}
      {ayuda && <p className="text-xs text-slate-500 dark:text-slate-400">{ayuda}</p>}
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">
          {e}
        </p>
      ))}
    </div>
  );
}
