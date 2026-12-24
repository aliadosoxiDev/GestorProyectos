"use client";

import { ArrowLeftIcon, ArrowUpRightIcon, ChevronRightIcon, DatabaseIcon } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FuenteHugo } from "../server/fuentes-hugo";

function Tabla({ filas }: { filas: string[] }) {
  const [cabecera, ...datos] = filas.map((fila) => fila.slice(1, -1).split("|").map((v) => v.trim()));
  return (
    <div className="max-h-96 overflow-auto rounded-lg border">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800">
          <tr>{cabecera.map((c, i) => <th key={i} className="px-3 py-2 font-medium">{c}</th>)}</tr>
        </thead>
        <tbody className="divide-y">
          {datos.map((fila, i) => (
            <tr key={i} className="even:bg-slate-500/5">
              {fila.map((v, j) => (
                <td key={j} className="min-w-24 px-3 py-2 align-top">
                  {/^https:\/\/community\.secop\.gov\.co\//i.test(v)
                    ? <a href={v} target="_blank" rel="noreferrer" className="underline">Ver proceso</a>
                    : v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Las herramientas intercalan texto y tablas sin separador Markdown. */
function Informe({ texto }: { texto: string }) {
  const bloques: string[][] = [];
  for (const linea of texto.split("\n")) {
    const ultimo = bloques.at(-1);
    if (linea.startsWith("|") && ultimo?.[0].startsWith("|")) ultimo.push(linea);
    else bloques.push([linea]);
  }
  return (
    <div className="space-y-2 border-t pt-3 text-sm">
      {bloques.map((b, i) => b[0].startsWith("|") ? <Tabla key={i} filas={b} /> : <p key={i}>{b[0]}</p>)}
    </div>
  );
}

function Consulta({ fuente }: { fuente: FuenteHugo }) {
  const [cargando, setCargando] = useState(false);
  const [textos, setTextos] = useState<string[]>([]);
  const cargo = fuente.id === "honorarios";

  async function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const parametros = new URLSearchParams({ fuente: fuente.id });
    new FormData(evento.currentTarget).forEach((v, k) => parametros.set(k, String(v)));
    setCargando(true);
    setTextos([]);
    try {
      const respuesta = await fetch(`/api/biblioteca/fuentes?${parametros}`);
      const datos = await respuesta.json();
      setTextos(datos.error ? [datos.error] : datos.textos.length ? datos.textos : ["Sin coincidencias. Prueba con otras palabras o con el código."]);
    } catch {
      setTextos(["No se pudo completar la consulta. Vuelve a intentarlo."]);
    } finally {
      setCargando(false);
    }
  }

  return (
    <>
      <form onSubmit={consultar} onChange={() => setTextos([])}>
        <fieldset disabled={cargando} className="flex flex-wrap items-end gap-3 text-sm">
          {fuente.departamentos && (
            <label className="grid min-w-0 gap-1">Departamento
              <select name="departamento" defaultValue="Risaralda" className="h-9 w-full max-w-60 rounded-lg border bg-background px-2">
                {fuente.departamentos.map((d) => <option key={d}>{d}</option>)}
              </select>
            </label>
          )}
          {fuente.id === "dotacion" && (
            <label className="grid gap-1">Municipio de entrega
              <Input className="h-9" name="municipio" required maxLength={80} placeholder="Pereira" />
            </label>
          )}
          {fuente.ejemplo && (
            <label className="grid gap-1">{cargo ? "Cargo (opcional)" : "Nombre o código"}
              <Input className="h-9" name="consulta" required={!cargo} maxLength={80} placeholder={fuente.ejemplo} />
            </label>
          )}
          <Button type="submit" className="h-9">{cargando ? "Consultando…" : "Consultar"}</Button>
        </fieldset>
      </form>
      <div className="space-y-4 empty:hidden" aria-live="polite">
        {textos.map((texto, i) => <Informe texto={texto} key={i} />)}
      </div>
    </>
  );
}

/** Fichas de las fuentes. Cada una abre su consulta en la pestaña Consultas. */
export function TarjetasFuentes({ fuentes, onAbrir }: { fuentes: FuenteHugo[]; onAbrir: (id: string) => void }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {fuentes.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onAbrir(f.id)}
          className="flex cursor-pointer items-start gap-3 rounded-xl border bg-background px-3.5 py-3 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <DatabaseIcon className="mt-0.5 size-5 shrink-0 text-teal-700 dark:text-teal-400" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-medium">{f.nombre}</span>
            <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{f.resumen}</span>
            <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">{f.estado}</span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 self-center text-slate-400" />
        </button>
      ))}
    </div>
  );
}

const CLASE_ENLACE = "text-teal-800 hover:underline dark:text-teal-300";

/** Una fuente abierta: qué cubre, de dónde sale y su formulario de consulta. */
function FichaFuente({ fuente, onVolver }: { fuente: FuenteHugo; onVolver: () => void }) {
  return (
    <div className="min-w-0 space-y-4">
      <button
        type="button"
        onClick={onVolver}
        className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeftIcon size={15} />
        Todas las consultas
      </button>
      <section aria-labelledby="titulo-fuente" className="min-w-0 space-y-4 rounded-xl border bg-background p-5 text-sm">
        <div className="space-y-1">
          <h2 id="titulo-fuente" className="text-lg font-semibold">{fuente.nombre}</h2>
          <p>{fuente.resumen}</p>
        </div>
        {fuente.id !== "inversion" && fuente.id !== "reglas" && <Consulta fuente={fuente} />}
        <div className="space-y-2 border-t pt-4 text-xs">
          <p className="max-w-[75ch] text-muted-foreground">{fuente.detalle}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {fuente.enlaces.map((e) =>
              e.url.startsWith("/") ? (
                <Link key={e.url} href={e.url} className={CLASE_ENLACE}>{e.nombre}</Link>
              ) : (
                <a key={e.url} href={e.url} target="_blank" rel="noreferrer" className={CLASE_ENLACE}>
                  {e.nombre} <ArrowUpRightIcon className="inline size-3.5" />
                </a>
              ),
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Pestaña Consultas: las fuentes agrupadas por lo que se busca, o la que está abierta a todo el ancho. */
export function PanelConsultas({
  fuentes,
  abierta,
  onAbrir,
}: {
  fuentes: FuenteHugo[];
  abierta?: string;
  onAbrir: (id?: string) => void;
}) {
  const fuente = fuentes.find((f) => f.id === abierta);
  if (fuente) return <FichaFuente key={fuente.id} fuente={fuente} onVolver={() => onAbrir(undefined)} />;
  return (
    <div className="space-y-8">
      {[...new Set(fuentes.map((f) => f.grupo))].map((grupo) => (
        <section key={grupo} aria-label={grupo} className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{grupo}</h2>
          <TarjetasFuentes fuentes={fuentes.filter((f) => f.grupo === grupo)} onAbrir={onAbrir} />
        </section>
      ))}
    </div>
  );
}
