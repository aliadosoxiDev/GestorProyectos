"use client";

import { ArrowDownIcon, ArrowUpIcon, ClipboardList, EyeOffIcon, PencilIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { Catalogo } from "@/features/proyectos/catalogo";
import { cambiarActivo, moverRequisito } from "../actions";
import type { RequisitoCatalogo } from "../types";
import { FormularioRequisito } from "./formulario-requisito";

type Edicion = { requisito: RequisitoCatalogo | null; clave: number };

/**
 * La lista de verificación elegida: activos en el orden de la matriz y los
 * inactivos aparte. Quien administra la edita; los demás solo la consultan.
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

  const editar = (requisito: RequisitoCatalogo | null) => {
    // Clave nueva en cada apertura: el formulario arranca con los datos del requisito.
    setEdicion({ requisito, clave: Date.now() });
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
          {activos.map((r, i) => (
            <Fila
              key={r.id}
              requisito={r}
              admin={admin}
              primero={i === 0}
              ultimo={i === activos.length - 1}
              onEditar={() => editar(r)}
            />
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
          categorias={categorias}
          nombreLista={nombreLista}
        />
      )}
    </section>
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
      className={`grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] ${
        r.activo ? "" : "opacity-60"
      } ${pendiente ? "animate-pulse" : ""}`}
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
        </div>
        <p className="mt-1 line-clamp-2 text-xs leading-snug text-slate-600 dark:text-slate-300" title={r.descripcion}>
          {r.descripcion}
        </p>
        <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span>{r.categoria}</span>
          {r.responsable && <span>Expide: {r.responsable}</span>}
        </p>
      </div>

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
