"use client";

import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { TIPOLOGIAS, TIPOLOGIAS_IDS, type Tipologia } from "@/features/proyectos/tipologias";

/** Una comprobación mientras se edita. El id lo asigna el servidor al guardar. */
export type ComprobacionEditable = { pregunta: string; fuente: string; condicion: string; tipologias: Tipologia[] };

export const COMPROBACION_VACIA: ComprobacionEditable = { pregunta: "", fuente: "", condicion: "", tipologias: [] };

/** Las tipologías agrupadas por línea, para marcarlas. */
const POR_LINEA = Object.entries(Object.groupBy(TIPOLOGIAS_IDS, (t) => TIPOLOGIAS[t].linea)) as [
  keyof typeof NOMBRES_LINEA_INVERSION,
  Tipologia[],
][];

/**
 * Las preguntas en que se parte un requisito. Con lista, el veredicto del
 * requisito sale de las respuestas del evaluador y no de su juicio de
 * conjunto: cada pregunta debe poder responderse con sí o no mirando el
 * expediente.
 */
export function EditorComprobaciones({
  codigo,
  comprobaciones,
  onCambio,
  errores,
}: {
  codigo: string;
  comprobaciones: ComprobacionEditable[];
  onCambio: (comprobaciones: ComprobacionEditable[]) => void;
  errores?: string[];
}) {
  const cambiar = (i: number, cambio: Partial<ComprobacionEditable>) =>
    onCambio(comprobaciones.map((c, j) => (j === i ? { ...c, ...cambio } : c)));
  const mover = (i: number, destino: number) => {
    const lista = [...comprobaciones];
    const [item] = lista.splice(i, 1);
    lista.splice(destino, 0, item);
    onCambio(lista);
  };

  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-white/10">
      <div>
        <h3 className="text-sm font-medium">Comprobaciones</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Preguntas de sí o no que el evaluador responde con evidencia. Con ellas el veredicto sale de las respuestas:
          todas sí, cumple. Alguna no, parcial. Ninguna sí, no cumple. Sin preguntas, el evaluador decide con la
          descripción.
        </p>
      </div>

      {comprobaciones.length > 0 && (
        <ol className="space-y-3">
          {comprobaciones.map((c, i) => (
            <ItemComprobacion
              key={i}
              id={`${codigo.trim().toUpperCase() || "REQ"}.${i + 1}`}
              comprobacion={c}
              onCambio={(cambio) => cambiar(i, cambio)}
              onSubir={i > 0 ? () => mover(i, i - 1) : undefined}
              onBajar={i < comprobaciones.length - 1 ? () => mover(i, i + 1) : undefined}
              onQuitar={() => onCambio(comprobaciones.filter((_, j) => j !== i))}
            />
          ))}
        </ol>
      )}

      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">
          {e}
        </p>
      ))}

      <Button type="button" variant="outline" size="sm" onClick={() => onCambio([...comprobaciones, COMPROBACION_VACIA])}>
        <Plus size={14} />
        Agregar comprobación
      </Button>
    </section>
  );
}

function ItemComprobacion({
  id,
  comprobacion: c,
  onCambio,
  onSubir,
  onBajar,
  onQuitar,
}: {
  id: string;
  comprobacion: ComprobacionEditable;
  onCambio: (cambio: Partial<ComprobacionEditable>) => void;
  onSubir?: () => void;
  onBajar?: () => void;
  onQuitar: () => void;
}) {
  const base = useId();
  const alternar = (t: Tipologia) =>
    onCambio({ tipologias: c.tipologias.includes(t) ? c.tipologias.filter((x) => x !== t) : [...c.tipologias, t] });

  return (
    <li className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <div className="flex items-center gap-x-1">
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{id}</span>
        <span className="ml-auto flex items-center">
          <Button type="button" variant="ghost" size="icon-sm" onClick={onSubir} disabled={!onSubir} aria-label="Subir">
            <ArrowUp size={14} />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onBajar} disabled={!onBajar} aria-label="Bajar">
            <ArrowDown size={14} />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" onClick={onQuitar} aria-label="Quitar comprobación">
            <Trash2 size={14} />
          </Button>
        </span>
      </div>

      <label htmlFor={`${base}-pregunta`} className="sr-only">
        Pregunta
      </label>
      <Textarea
        id={`${base}-pregunta`}
        value={c.pregunta}
        onChange={(e) => onCambio({ pregunta: e.target.value })}
        placeholder="¿Está en el expediente el certificado de la secretaría de educación sobre el funcionamiento de las sedes?"
        className="min-h-16"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`${base}-fuente`} className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Dónde lo exige la norma
          </label>
          <Input
            id={`${base}-fuente`}
            value={c.fuente}
            onChange={(e) => onCambio({ fuente: e.target.value })}
            placeholder="Anexo 1, educación, TIC, pág. 65"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${base}-condicion`} className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Condición (opcional)
          </label>
          <Input
            id={`${base}-condicion`}
            value={c.condicion}
            onChange={(e) => onCambio({ condicion: e.target.value })}
            placeholder="Solo si incluye conectividad"
          />
        </div>
      </div>

      <details className="group text-xs">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-slate-600 dark:text-slate-300 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={13} className="transition-transform group-open:rotate-90" />
          Tipologías:{" "}
          <span className="font-medium">
            {c.tipologias.length === 0 ? "todas" : c.tipologias.map((t) => TIPOLOGIAS[t].nombre).join(", ")}
          </span>
        </summary>
        <p className="mt-1.5 text-slate-500 dark:text-slate-400">Sin ninguna marcada, aplica a todos los proyectos.</p>
        {POR_LINEA.map(([linea, tipologias]) => (
          <fieldset key={linea} className="mt-2 space-y-1">
            <legend className="font-medium text-slate-600 dark:text-slate-300">{NOMBRES_LINEA_INVERSION[linea]}</legend>
            {tipologias.map((t) => (
              <label key={t} className="flex items-center gap-x-2">
                <input
                  type="checkbox"
                  checked={c.tipologias.includes(t)}
                  onChange={() => alternar(t)}
                  className="size-3.5 accent-azul-claro-marca"
                />
                {TIPOLOGIAS[t].nombre}
              </label>
            ))}
          </fieldset>
        ))}
      </details>
    </li>
  );
}
