"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { z } from "zod";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { CategoriaBiblioteca, FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { actualizarDocumentoBiblioteca } from "../actions";
import { CATEGORIAS, LECTORES, ORDEN_CATEGORIAS, esCategoriaDeProyecto } from "../domain/categorias";
import { AGENTES_LECTORES, metadatosBibliotecaSchema, type ErroresBiblioteca } from "../schemas";
import type { ArchivoBiblioteca } from "../server/biblioteca";

type Campos = {
  titulo: string;
  descripcion: string;
  categoria: CategoriaBiblioteca;
  version: string;
  bpin: string;
  proyecto: string;
  modalidades: Modalidad[];
  opciones: OpcionVinculacion[];
  fases: FaseProyecto[];
  usos: AgenteLector[];
};

type AgenteLector = (typeof AGENTES_LECTORES)[number];

const esAgente = (u: string): u is AgenteLector => (AGENTES_LECTORES as readonly string[]).includes(u);

const OPCIONES_CATEGORIA = ORDEN_CATEGORIAS.map((c) => ({ value: c, label: CATEGORIAS[c].nombre }));
const OPCIONES_MODALIDAD = MODALIDADES.map((m) => ({ value: m, label: MODALIDADES_PROYECTO[m].nombre }));
const OPCIONES_OPCION = OPCIONES.map((o) => ({ value: o, label: OPCIONES_VINCULACION[o].nombre }));
const OPCIONES_FASE = FASES.map((f) => ({ value: f, label: FASES_PROYECTO[f].nombre }));
const OPCIONES_LECTOR = AGENTES_LECTORES.map((a) => ({ value: a, label: LECTORES[a] }));

/** Mientras no se marque ninguna, el disparador dice que aplica a todas. */
const resumen = (todas: string) => (marcadas: readonly { label: ReactNode }[], total: number) =>
  marcadas.length === 0 || marcadas.length === total ? todas : marcadas.map((m) => String(m.label)).join(", ");

/**
 * Ajusta los datos o la ubicación de un archivo ya subido a la biblioteca
 * (por ejemplo, si el equipo quiere afinar lo que Hugo clasificó). Se monta
 * con `key` por documento, así que cada apertura parte de sus datos.
 * `proyectos` son los nombres que ya tienen subcarpeta: se sugieren al
 * escribir el proyecto para que el archivo caiga en la misma.
 */
export function FormularioDocumento({
  abierto,
  onAbierto,
  documento,
  proyectos = [],
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  documento: ArchivoBiblioteca;
  proyectos?: string[];
}) {
  const idSugerencias = useId();
  const [campos, setCampos] = useState<Campos>({
    titulo: documento.titulo,
    descripcion: documento.descripcion,
    categoria: documento.subido?.categoria ?? documento.categoria,
    version: documento.subido?.version ?? documento.version ?? "",
    bpin: documento.subido?.bpin ?? documento.bpin ?? "",
    proyecto: documento.subido?.proyecto ?? documento.proyecto ?? "",
    modalidades: documento.subido?.modalidades ?? [],
    opciones: documento.subido?.opciones ?? [],
    fases: documento.subido?.fases ?? [],
    usos: (documento.subido?.usos ?? []).filter(esAgente),
  });
  const [errores, setErrores] = useState<ErroresBiblioteca>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const cambiar = <K extends keyof Campos>(campo: K, valor: Campos[K]) => {
    setCampos((c) => ({ ...c, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  };

  const guardar = () =>
    iniciar(async () => {
      setErrorGeneral(null);
      const validacion = metadatosBibliotecaSchema.safeParse(campos);
      if (!validacion.success) {
        setErrores(z.flattenError(validacion.error).fieldErrors);
        return;
      }
      try {
        const r = await actualizarDocumentoBiblioteca(documento.id, campos);
        if ("errores" in r) return setErrores(r.errores);
        onAbierto(false);
      } catch {
        setErrorGeneral("No se pudieron guardar los cambios. Inténtalo de nuevo.");
      }
    });

  return (
    <Sheet open={abierto} onOpenChange={onAbierto}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-slate-100 dark:border-white/10">
          <SheetTitle>Editar documento</SheetTitle>
          <SheetDescription>{documento.archivo}</SheetDescription>
        </SheetHeader>

        <form
          id="formulario-documento-biblioteca"
          className="scroll-sutil flex-1 space-y-4 overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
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

          {esCategoriaDeProyecto(campos.categoria) && (
            <Campo
              etiqueta="Proyecto"
              ayuda="Los archivos con el mismo proyecto quedan juntos en una subcarpeta. Sin proyecto, quedan sueltos en la carpeta."
              errores={errores.proyecto}
            >
              {(id) => (
                <>
                  <Input
                    id={id}
                    value={campos.proyecto}
                    maxLength={120}
                    list={idSugerencias}
                    autoComplete="off"
                    placeholder="Ej. Sede SENA Alto Oriente de Caldas en Pensilvania"
                    onChange={(e) => cambiar("proyecto", e.target.value)}
                    aria-invalid={errores.proyecto ? true : undefined}
                  />
                  <datalist id={idSugerencias}>
                    {proyectos.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </>
              )}
            </Campo>
          )}

          {(esCategoriaDeProyecto(campos.categoria) || campos.bpin) && (
            <Campo
              etiqueta="BPIN del proyecto"
              ayuda="Opcional. Hugo lo cita al aprender de este documento, para saber de qué proyecto salió cada criterio."
              errores={errores.bpin}
            >
              {(id) => (
                <Input
                  id={id}
                  value={campos.bpin}
                  maxLength={20}
                  inputMode="numeric"
                  placeholder="Ej. 20260214000011"
                  onChange={(e) => cambiar("bpin", e.target.value)}
                  aria-invalid={errores.bpin ? true : undefined}
                />
              )}
            </Campo>
          )}

          <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
            <legend className="px-1 text-sm font-medium">Dónde aplica</legend>
            <p className="-mt-1 flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <OrbeHugo className="mt-0.5 size-3.5" />
              <span>Sin marcar nada, aplica a todos los proyectos. Hugo solo lo ve en los proyectos que coinciden.</span>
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

          <Campo
            etiqueta="Quién lo lee además de Hugo"
            ayuda="Hugo lo consulta siempre en el chat. Los agentes marcados lo reciben como norma al evaluar, formular o idear un proyecto que coincida con dónde aplica."
            errores={errores.usos}
          >
            {(id) => (
              <GlideSelect
                id={id}
                multiple
                options={OPCIONES_LECTOR}
                value={campos.usos}
                onChange={(v) => cambiar("usos", v as AgenteLector[])}
                formatSummary={(marcadas) => (marcadas.length === 0 ? "Solo Hugo" : marcadas.map((m) => String(m.label)).join(", "))}
                placeholder="Solo Hugo"
                fullWidth
              />
            )}
          </Campo>
        </form>

        <SheetFooter className="flex-row items-center justify-end border-t border-slate-100 dark:border-white/10">
          {errorGeneral && <p className="mr-auto text-sm text-destructive">{errorGeneral}</p>}
          <Button variant="ghost" onClick={() => onAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button type="submit" form="formulario-documento-biblioteca" disabled={pendiente}>
            {pendiente ? "Guardando" : "Guardar"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function Campo({ etiqueta, ayuda, errores, children }: { etiqueta: string; ayuda?: string; errores?: string[]; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children(id)}
      {ayuda && (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <OrbeHugo className="mt-0.5 size-3.5" />
          <span>{ayuda}</span>
        </p>
      )}
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">
          {e}
        </p>
      ))}
    </div>
  );
}
