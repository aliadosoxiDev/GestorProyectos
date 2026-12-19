"use client";

import { NOMBRE_ETAPA_REQUISITO, NOMBRE_VERIFICACION } from "@/features/catalogos/exigencia-requisitos";
import { ArrowDownIcon, ArrowUpIcon, ClipboardList, EyeOffIcon, FileTextIcon, PencilIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { DocumentoRequisito } from "@/db/schema";
import type { Catalogo } from "@/features/catalogos/catalogo";
import { cambiarActivo, moverRequisito } from "../actions";
import { DOCUMENTOS, DOCUMENTOS_REQUISITO, plantillasDe } from "../domain/documentos";
import type { RequisitoCatalogo } from "../types";
import { useFuente } from "./espacio-requisitos";
import { FormularioRequisito } from "./formulario-requisito";

type Edicion = { requisito: RequisitoCatalogo | null; documento?: DocumentoRequisito; clave: number };

/**
 * La lista de verificación elegida, agrupada por el documento del expediente en
 * que se verifica cada requisito. Dentro de cada documento, los activos van en
 * el orden de la matriz. Los inactivos van aparte. Quien administra la edita; los demás solo la consultan.
 * Elegir un requisito lleva el visor al numeral de la lista de la ART de donde sale.
 */
export function CatalogoRequisitos({
  catalogo,
  nombreLista,
  requisitos,
  admin,
}: {
  catalogo: Catalogo;
  nombreLista: string;
  requisitos: RequisitoCatalogo[];
  admin: boolean;
}) {
  const activos = requisitos.filter((r) => r.activo);
  const inactivos = requisitos.filter((r) => !r.activo);
  const categorias = [...new Set(requisitos.map((r) => r.categoria))].sort((a, b) => a.localeCompare(b, "es"));
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [abierto, setAbierto] = useState(false);

  const grupos = DOCUMENTOS.map((documento) => ({
    documento,
    requisitos: activos.filter((r) => r.documento === documento),
  })).filter((g) => g.requisitos.length > 0);

  const editar = (requisito: RequisitoCatalogo | null, documento?: DocumentoRequisito) => {
    // Clave nueva en cada apertura: el formulario arranca con los datos del requisito.
    setEdicion({ requisito, documento, clave: Date.now() });
    setAbierto(true);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <ClipboardList size={15} className="shrink-0 text-slate-700 dark:text-slate-300" />
        <h2 className="min-w-0 flex-1 text-sm font-medium text-slate-800 dark:text-slate-100">{nombreLista}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
          {activos.length} {activos.length === 1 ? "activo" : "activos"}
        </span>
        {admin && (
          <Button size="sm" onClick={() => editar(null)}>
            <PlusIcon strokeWidth={3} />
            Nuevo requisito
          </Button>
        )}
      </div>

      {requisitos.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">Esta lista todavía no tiene requisitos.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {grupos.map((g) => (
            <li key={g.documento}>
              <EncabezadoDocumento
                documento={g.documento}
                plantillas={plantillasDe(g.documento, catalogo)}
                cantidad={g.requisitos.length}
                onAgregar={admin ? () => editar(null, g.documento) : undefined}
              />
              <ul className="divide-y divide-slate-100 dark:divide-white/10">
                {g.requisitos.map((r, i) => (
                  <Fila
                    key={r.id}
                    requisito={r}
                    admin={admin}
                    primero={i === 0}
                    ultimo={i === g.requisitos.length - 1}
                    onEditar={() => editar(r)}
                  />
                ))}
              </ul>
            </li>
          ))}
          {inactivos.length > 0 && (
            <li className="bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-white/3 dark:text-slate-400">
              Inactivos. No se evalúan ni se piden en el expediente
            </li>
          )}
          {inactivos.map((r, i) => (
            <Fila
              key={r.id}
              requisito={r}
              admin={admin}
              primero={i === 0}
              ultimo={i === inactivos.length - 1}
              onEditar={() => editar(r)}
            />
          ))}
        </ul>
      )}

      {admin && edicion && (
        <FormularioRequisito
          key={edicion.clave}
          abierto={abierto}
          onAbierto={setAbierto}
          catalogo={catalogo}
          requisito={edicion.requisito}
          documentoInicial={edicion.documento}
          categorias={categorias}
          nombreLista={nombreLista}
        />
      )}
    </section>
  );
}

function EncabezadoDocumento({
  documento,
  plantillas,
  cantidad,
  onAgregar,
}: {
  documento: DocumentoRequisito;
  plantillas: string[];
  cantidad: number;
  onAgregar?: () => void;
}) {
  return (
    <div className="flex items-center gap-x-3 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 dark:border-white/10 dark:bg-white/3">
      <FileTextIcon size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
      <div className="min-w-0 flex-1">
        <h3 className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{DOCUMENTOS_REQUISITO[documento].nombre}</h3>
        {plantillas.length > 0 && (
          <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Formato:</span>
            {plantillas.map((p) => (
              <span key={p}>{p}</span>
            ))}
          </p>
        )}
      </div>
      <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
        {cantidad} {cantidad === 1 ? "requisito" : "requisitos"}
      </span>
      {onAgregar && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Nuevo requisito en ${DOCUMENTOS_REQUISITO[documento].nombre}`}
          title="Nuevo requisito en este documento"
          onClick={onAgregar}
        >
          <PlusIcon />
        </Button>
      )}
    </div>
  );
}

function Fila({
  requisito: r,
  admin,
  primero,
  ultimo,
  onEditar,
}: {
  requisito: RequisitoCatalogo;
  admin: boolean;
  primero: boolean;
  ultimo: boolean;
  onEditar: () => void;
}) {
  const [pendiente, iniciar] = useTransition();
  const fuente = useFuente();
  const elegido = fuente?.seleccion?.codigo === r.codigo;
  const numeral = fuente ? (fuente.numerales[r.codigo] ?? null) : undefined;

  const ejecutar = (accion: () => Promise<void>, error: string) =>
    iniciar(async () => {
      try {
        await accion();
      } catch {
        window.alert(error);
      }
    });

  return (
    <li
      id={`requisito-${r.codigo}`}
      className={`grid scroll-my-4 grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3 transition-colors sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] ${
        r.activo ? "" : "opacity-60"
      } ${pendiente ? "animate-pulse" : ""} ${elegido ? "bg-blue-50 dark:bg-blue-500/10" : ""}`}
    >
      <button
        type="button"
        disabled={!fuente}
        aria-pressed={fuente ? elegido : undefined}
        title={numeral ? `Ver el numeral ${numeral} en la lista de la ART` : undefined}
        onClick={() => fuente?.seleccionar({ codigo: r.codigo, origen: "lista" })}
        className="col-span-2 grid cursor-pointer grid-cols-subgrid text-left disabled:cursor-default"
      >
        <span className="whitespace-nowrap pt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">{r.codigo}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">{r.nombre}</p>
            {!r.obligatorio && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                Opcional
              </span>
            )}
            <span
              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400"
              title={`${NOMBRE_VERIFICACION[r.verificaCon].nombre}. ${NOMBRE_VERIFICACION[r.verificaCon].descripcion}.`}
            >
              Desde {NOMBRE_ETAPA_REQUISITO[r.exigibleDesde]}
            </span>
            {r.verificaCon !== "expediente" && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                {r.verificaCon === "modelo" ? "Gestor" : "Tercero"}
              </span>
            )}
            {r.exceptuable && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                Admite excepción
              </span>
            )}
            {r.comprobaciones.length > 0 && (
              <span
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-500 dark:bg-white/10 dark:text-slate-400"
                title="El veredicto sale de las respuestas a estas preguntas"
              >
                {r.comprobaciones.length} {r.comprobaciones.length === 1 ? "comprobación" : "comprobaciones"}
              </span>
            )}
          </div>
          <p
            className={`mt-1 text-xs leading-snug text-slate-600 dark:text-slate-300 ${elegido ? "" : "line-clamp-2"}`}
            title={r.descripcion}
          >
            {r.descripcion}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
            {!r.activo && <span>{DOCUMENTOS_REQUISITO[r.documento].nombre}</span>}
            <span>{r.categoria}</span>
            {r.responsable && <span>Expide: {r.responsable}</span>}
            {numeral && <span className="text-blue-700 dark:text-blue-300">Numeral {numeral} de la lista ART</span>}
            {numeral === null && <span>Fuera de la lista ART, sale del Manual o el Decreto</span>}
          </p>
        </div>
      </button>

      {admin && (
        <div className="col-span-2 mt-2 flex items-start justify-end gap-0.5 sm:col-span-1 sm:mt-0">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Subir ${r.codigo}`}
            title="Subir"
            disabled={pendiente || primero}
            onClick={() => ejecutar(() => moverRequisito(r.id, "subir"), `No se pudo mover ${r.codigo}.`)}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Bajar ${r.codigo}`}
            title="Bajar"
            disabled={pendiente || ultimo}
            onClick={() => ejecutar(() => moverRequisito(r.id, "bajar"), `No se pudo mover ${r.codigo}.`)}
          >
            <ArrowDownIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Editar ${r.codigo}`} title="Editar" disabled={pendiente} onClick={onEditar}>
            <PencilIcon />
          </Button>
          {r.activo ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Desactivar ${r.codigo}`}
              title="Desactivar"
              disabled={pendiente}
              className="hover:text-red-600 dark:hover:text-red-400"
              onClick={() => {
                if (!window.confirm(`¿Desactivar ${r.codigo}? Deja de evaluarse en las próximas evaluaciones.`)) return;
                ejecutar(() => cambiarActivo(r.id, false), `No se pudo desactivar ${r.codigo}.`);
              }}
            >
              <EyeOffIcon />
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Reactivar ${r.codigo}`}
              title="Reactivar"
              disabled={pendiente}
              onClick={() => ejecutar(() => cambiarActivo(r.id, true), `No se pudo reactivar ${r.codigo}.`)}
            >
              <RotateCcwIcon />
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
