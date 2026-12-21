"use client";

import { ArrowUpRightIcon, ChevronDownIcon, DatabaseIcon } from "lucide-react";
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
              <Input name="municipio" required maxLength={80} placeholder="Pereira" />
            </label>
          )}
          {fuente.ejemplo && (
            <label className="grid gap-1">{cargo ? "Cargo (opcional)" : "Nombre o código"}
              <Input name="consulta" required={!cargo} maxLength={80} placeholder={fuente.ejemplo} />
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

export function FuentesHugo({ fuentes }: { fuentes: FuenteHugo[] }) {
  const [abierta, setAbierta] = useState<string>();
  const ficha = fuentes.find((f) => f.id === abierta);
  return (
    <section aria-label="Fuentes de Hugo" className="min-w-0 space-y-3">
      <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">Fuentes de Hugo</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {fuentes.map((f) => (
          <button key={f.id} type="button" aria-expanded={f.id === abierta} onClick={() => setAbierta(f.id === abierta ? undefined : f.id)}
            className="flex items-center gap-3 rounded-xl border bg-background p-3 text-left hover:bg-muted aria-expanded:border-teal-600">
            <DatabaseIcon className="size-5 shrink-0 text-teal-700 dark:text-teal-400" />
            <span className="flex-1 text-sm font-medium">{f.nombre}
              <span className="block text-xs font-normal text-muted-foreground">{f.estado}</span>
            </span>
            <ChevronDownIcon className={f.id === abierta ? "size-4 rotate-180" : "size-4"} />
          </button>
        ))}
      </div>
      {ficha && (
        <div key={ficha.id} className="min-w-0 space-y-4 rounded-xl border bg-background p-4 text-sm">
          <h3 className="font-semibold">{ficha.nombre}</h3>
          <p className="text-muted-foreground">{ficha.detalle}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {ficha.enlaces.map((e) => (
              <a key={e.url} href={e.url} target="_blank" rel="noreferrer" className="text-teal-800 hover:underline dark:text-teal-300">
                {e.nombre} <ArrowUpRightIcon className="inline size-3.5" />
              </a>
            ))}
          </div>
          {ficha.id !== "inversion" && ficha.id !== "reglas" && <Consulta fuente={ficha} />}
        </div>
      )}
    </section>
  );
}
