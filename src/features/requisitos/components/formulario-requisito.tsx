"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { GlideSelect } from "@/components/ui/glide-select";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { DocumentoRequisito, EtapaRequisito, VerificacionRequisito } from "@/db/schema";
import { ETAPAS_REQUISITO, NOMBRE_ETAPA_REQUISITO, NOMBRE_VERIFICACION, VERIFICACIONES } from "@/features/catalogos/exigencia-requisitos";
import type { Catalogo } from "@/features/catalogos/catalogo";
import { actualizarRequisito, crearRequisito, type ResultadoRequisito } from "../actions";
import { DOCUMENTOS, DOCUMENTOS_REQUISITO } from "../domain/documentos";
import type { ErroresRequisito } from "../schemas";
import type { RequisitoCatalogo } from "../types";
import type { Tipologia } from "@/features/catalogos/tipologias";
import { EditorComprobaciones, type ComprobacionEditable } from "./editor-comprobaciones";

type Campos = {
  codigo: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  /** Vacío hasta que se elige, en un requisito nuevo. */
  documento: DocumentoRequisito | "";
  responsable: string;
  obligatorio: boolean;
  exigibleDesde: EtapaRequisito;
  verificaCon: VerificacionRequisito;
  exceptuable: boolean;
  comprobaciones: ComprobacionEditable[];
};

const VACIO: Campos = {
  codigo: "",
  nombre: "",
  descripcion: "",
  categoria: "",
  documento: "",
  responsable: "",
  obligatorio: true,
  exigibleDesde: "estructuracion",
  verificaCon: "expediente",
  exceptuable: false,
  comprobaciones: [],
};

/** Un requisito guardado como se edita en el formulario. */
function camposDe(requisito: RequisitoCatalogo): Campos {
  return {
    ...requisito,
    responsable: requisito.responsable ?? "",
    comprobaciones: requisito.comprobaciones.map((c) => ({
      pregunta: c.pregunta,
      fuente: c.fuente,
      condicion: c.condicion ?? "",
      tipologias: c.tipologias as Tipologia[],
    })),
  };
}

const OPCIONES_DOCUMENTO = DOCUMENTOS.map((d) => ({ value: d, label: DOCUMENTOS_REQUISITO[d].nombre }));
const OPCIONES_ETAPA = ETAPAS_REQUISITO.map((e) => ({ value: e, label: NOMBRE_ETAPA_REQUISITO[e] }));
const OPCIONES_VERIFICACION = VERIFICACIONES.map((v) => ({ value: v, label: NOMBRE_VERIFICACION[v].nombre }));

/**
 * Crea un requisito en la lista elegida o edita uno existente. Se monta con
 * `key` por requisito, así que cada apertura parte de sus datos.
 */
export function FormularioRequisito({
  abierto,
  onAbierto,
  catalogo,
  requisito,
  documentoInicial,
  categorias,
  nombreLista,
}: {
  abierto: boolean;
  onAbierto: (abierto: boolean) => void;
  catalogo: Catalogo;
  /** Sin requisito, crea uno nuevo. */
  requisito: RequisitoCatalogo | null;
  /** Documento con que arranca un requisito nuevo, si se creó desde su grupo. */
  documentoInicial?: DocumentoRequisito;
  /** Las categorías que ya usa la lista, como sugerencias. */
  categorias: string[];
  nombreLista: string;
}) {
  const [campos, setCampos] = useState<Campos>(
    requisito ? camposDe(requisito) : { ...VACIO, documento: documentoInicial ?? "" },
  );
  const [errores, setErrores] = useState<ErroresRequisito>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const idCategorias = useId();

  const cambiar = <K extends keyof Campos>(campo: K, valor: Campos[K]) => setCampos((c) => ({ ...c, [campo]: valor }));

  const guardar = () =>
    iniciar(async () => {
      setErrorGeneral(null);
      // Sin documento elegido, el esquema del servidor devuelve el error del campo.
      const datos = { ...campos, documento: campos.documento as DocumentoRequisito };
      try {
        const resultado: ResultadoRequisito = requisito
          ? await actualizarRequisito(requisito.id, datos)
          : await crearRequisito(catalogo, datos);
        if ("errores" in resultado) {
          setErrores(resultado.errores);
          return;
        }
        onAbierto(false);
      } catch {
        setErrorGeneral("No se pudo guardar el requisito. Inténtalo de nuevo.");
      }
    });

  return (
    <Sheet open={abierto} onOpenChange={onAbierto}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-slate-100 dark:border-white/10">
          <SheetTitle>{requisito ? `Editar ${requisito.codigo}` : "Nuevo requisito"}</SheetTitle>
          <SheetDescription>{nombreLista}</SheetDescription>
        </SheetHeader>

        <form
          id="formulario-requisito"
          className="scroll-sutil flex-1 space-y-4 overflow-y-auto p-4"
          onSubmit={(e) => {
            e.preventDefault();
            guardar();
          }}
        >
          <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3">
            <Campo etiqueta="Código" errores={errores.codigo}>
              {(id) => (
                <Input
                  id={id}
                  value={campos.codigo}
                  onChange={(e) => cambiar("codigo", e.target.value.toUpperCase())}
                  placeholder="OXIR-04A"
                  aria-invalid={errores.codigo ? true : undefined}
                  className="font-mono"
                />
              )}
            </Campo>
            <Campo etiqueta="Categoría" errores={errores.categoria}>
              {(id) => (
                <>
                  <Input
                    id={id}
                    list={idCategorias}
                    value={campos.categoria}
                    onChange={(e) => cambiar("categoria", e.target.value)}
                    aria-invalid={errores.categoria ? true : undefined}
                  />
                  <datalist id={idCategorias}>
                    {categorias.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </>
              )}
            </Campo>
          </div>

          <Campo etiqueta="Documento en que se verifica" errores={errores.documento}>
            {(id) => (
              <GlideSelect
                id={id}
                options={OPCIONES_DOCUMENTO}
                value={campos.documento}
                onChange={(v) => cambiar("documento", v as DocumentoRequisito)}
                placeholder="Elige el documento"
                menuWidth={300}
                fullWidth
                ariaInvalid={errores.documento ? true : undefined}
              />
            )}
          </Campo>

          <Campo etiqueta="Nombre" errores={errores.nombre}>
            {(id) => (
              <Input
                id={id}
                value={campos.nombre}
                onChange={(e) => cambiar("nombre", e.target.value)}
                aria-invalid={errores.nombre ? true : undefined}
              />
            )}
          </Campo>

          <Campo
            etiqueta="Qué debe verificar el evaluador"
            ayuda="El agente lee este texto para decidir si el expediente cumple."
            errores={errores.descripcion}
          >
            {(id) => (
              <Textarea
                id={id}
                value={campos.descripcion}
                onChange={(e) => cambiar("descripcion", e.target.value)}
                aria-invalid={errores.descripcion ? true : undefined}
                className="min-h-40"
              />
            )}
          </Campo>

          <Campo etiqueta="Quién lo expide" ayuda="Opcional. Por ejemplo, el municipio o la UNGRD." errores={errores.responsable}>
            {(id) => (
              <Input
                id={id}
                value={campos.responsable}
                onChange={(e) => cambiar("responsable", e.target.value)}
                aria-invalid={errores.responsable ? true : undefined}
              />
            )}
          </Campo>

          <label className="flex items-center gap-x-2 text-sm">
            <input
              type="checkbox"
              checked={campos.obligatorio}
              onChange={(e) => cambiar("obligatorio", e.target.checked)}
              className="size-4 accent-azul-claro-marca"
            />
            Obligatorio
          </label>

          <div className="grid grid-cols-2 gap-x-3">
            <Campo
              etiqueta="Se exige desde"
              ayuda="En un proyecto propio, antes de esta etapa lo que falta queda pendiente."
              errores={errores.exigibleDesde}
            >
              {(id) => (
                <GlideSelect
                  id={id}
                  options={OPCIONES_ETAPA}
                  value={campos.exigibleDesde}
                  onChange={(v) => cambiar("exigibleDesde", v as EtapaRequisito)}
                  fullWidth
                  ariaInvalid={errores.exigibleDesde ? true : undefined}
                />
              )}
            </Campo>
            <Campo etiqueta="Cómo se verifica" ayuda={NOMBRE_VERIFICACION[campos.verificaCon].descripcion} errores={errores.verificaCon}>
              {(id) => (
                <GlideSelect
                  id={id}
                  options={OPCIONES_VERIFICACION}
                  value={campos.verificaCon}
                  onChange={(v) => cambiar("verificaCon", v as VerificacionRequisito)}
                  menuWidth={260}
                  fullWidth
                  ariaInvalid={errores.verificaCon ? true : undefined}
                />
              )}
            </Campo>
          </div>

          <label className="flex items-start gap-x-2 text-sm">
            <input
              type="checkbox"
              checked={campos.exceptuable}
              onChange={(e) => cambiar("exceptuable", e.target.checked)}
              className="mt-0.5 size-4 accent-azul-claro-marca"
            />
            <span>
              Admite excepción interna
              <span className="block text-xs text-muted-foreground">
                Solo si la norma no lo exige. Con una excepción justificada no impide declarar el proyecto listo.
              </span>
            </span>
          </label>

          <EditorComprobaciones
            codigo={campos.codigo}
            comprobaciones={campos.comprobaciones}
            onCambio={(lista) => cambiar("comprobaciones", lista)}
            errores={errores.comprobaciones}
          />
        </form>

        <SheetFooter className="flex-row items-center justify-end border-t border-slate-100 dark:border-white/10">
          {errorGeneral && <p className="mr-auto text-sm text-destructive">{errorGeneral}</p>}
          <Button variant="ghost" onClick={() => onAbierto(false)} disabled={pendiente}>
            Cancelar
          </Button>
          <Button type="submit" form="formulario-requisito" disabled={pendiente}>
            {pendiente ? "Guardando" : "Guardar"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function Campo({
  etiqueta,
  ayuda,
  errores,
  children,
}: {
  etiqueta: string;
  ayuda?: string;
  errores?: string[];
  children: (id: string) => ReactNode;
}) {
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
