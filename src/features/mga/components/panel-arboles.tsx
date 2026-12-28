"use client";

import { use, type ReactNode } from "react";
import { CircleAlert, FileText, Target, TriangleAlert } from "lucide-react";
import { enumerar } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { arbolesDelModelo, faltasDeArboles, type ArbolesMga, type NodoDibujo, type RamaDibujo } from "../domain/arboles";
import type { VistaModelo } from "../server/obtener-vista-modelo";
import { CabeceraModelo, SinModelo } from "./cabecera-modelo";
import { DibujoArbol, type RamaArbolDibujada } from "./dibujo-arbol";
import { AgregarTexto, BotonQuitar, ContextoEdicion, EdicionModelo, EditorVinculos, TextoEditable } from "./edicion-modelo";

type VistaArboles = Pick<VistaModelo, "fila" | "versiones" | "desactualizado" | "hayFuentes" | "hayDocumento" | "arbolObjetivos" | "soportes">;

/**
 * Los árboles de problemas y de objetivos del modelo MGA, dibujados. Se leen
 * en cualquier etapa y, con `editable`, se corrigen en su sitio con las mismas
 * operaciones que Identificación. Los fines y los medios indirectos salen del
 * documento técnico: aquí solo se leen.
 */
export function PanelArboles({ proyectoId, vista, editable }: { proyectoId: string; vista: VistaArboles; editable: boolean }) {
  if (!vista.fila) return <SinModelo proyectoId={proyectoId} hayFuentes={vista.hayFuentes} editable={editable} />;
  const { modelo } = vista.fila;
  const { problemas, objetivos } = arbolesDelModelo(modelo, vista.arbolObjetivos);
  const faltas = faltasDeArboles(modelo);
  return (
    <EdicionModelo soportes={vista.soportes} proyectoId={proyectoId} editable={editable}>
      <div className="space-y-8">
        <div className="space-y-3">
          <CabeceraModelo proyectoId={proyectoId} vista={vista} editable={editable} />
          {faltas.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              Para completar los árboles falta definir {enumerar(faltas)}.
            </p>
          )}
        </div>
        <ArbolProblemas arbol={problemas} />
        <ArbolObjetivos arbol={objetivos} causas={problemas.causas} hayDocumento={vista.hayDocumento} />
      </div>
    </EdicionModelo>
  );
}

function ArbolProblemas({ arbol }: { arbol: ArbolesMga["problemas"] }) {
  return (
    <DibujoArbol
      id="arbol-problemas"
      titulo="Árbol de problemas"
      ayuda="Abajo, lo que causa el problema. Arriba, lo que el problema ocasiona."
      arriba={{
        titulo: "Efectos",
        ramas: arbol.efectos.map((e) => ramaDelModelo(e, "efectos")),
        vacio: <Vacio>Sin efectos directos</Vacio>,
        agregar: <AgregarTexto multilinea etiqueta="Agregar efecto directo" operacion={(texto) => ({ op: "agregarNodo", arbol: "efectos", texto, padreId: null })} />,
      }}
      centro={
        <Centro titulo="Problema central" icono={<TriangleAlert size={15} aria-hidden="true" />} tono="problema">
          <TextoEditable texto={arbol.centro} vacio="Sin enunciar" etiqueta="el problema central" multilinea operacion={(texto) => ({ op: "texto", campo: "problema", texto })} />
        </Centro>
      }
      abajo={{
        titulo: "Causas",
        ramas: arbol.causas.map((c) =>
          ramaDelModelo(
            c,
            "causas",
            c.objetivos.length > 0 ? (
              c.objetivos.map((o) => (
                <Relacion key={o.id} nodo={o}>
                  La atiende el objetivo {o.numero}
                </Relacion>
              ))
            ) : (
              <Relacion falta>Ningún objetivo la atiende</Relacion>
            ),
          ),
        ),
        vacio: <Vacio>Sin causas directas</Vacio>,
        agregar: <AgregarTexto multilinea etiqueta="Agregar causa directa" operacion={(texto) => ({ op: "agregarNodo", arbol: "causas", texto, padreId: null })} />,
      }}
    />
  );
}

function ArbolObjetivos({ arbol, causas, hayDocumento }: { arbol: ArbolesMga["objetivos"]; causas: ArbolesMga["problemas"]["causas"]; hayDocumento: boolean }) {
  const opciones = causas.map((c) => ({ id: c.id, texto: `${c.numero}. ${c.texto}` }));
  return (
    <div className="space-y-3">
      <DibujoArbol
        id="arbol-objetivos"
        titulo="Árbol de objetivos"
        ayuda="Abajo, los objetivos específicos, que son los medios. Arriba, los fines que se logran al cumplir el objetivo general."
        arriba={{
          titulo: "Fines",
          ramas: arbol.fines.map((f) => ({
            id: f.numero,
            directa: <Nodo etiqueta={`Fin directo ${f.numero}`}>{f.texto}</Nodo>,
            indirectas: f.hijos.map((h) => ({ id: h.numero, nodo: <Nodo indirecto etiqueta={`Fin indirecto ${h.numero}`}>{h.texto}</Nodo> })),
          })),
          vacio: (
            <Vacio>
              Faltan los fines. El modelo no los guarda: los escribe Hugo en el documento técnico,{" "}
              {hayDocumento ? "y el de este proyecto no los trae." : "que todavía no se ha redactado."}
            </Vacio>
          ),
        }}
        centro={
          <Centro titulo="Objetivo general" icono={<Target size={15} aria-hidden="true" />} tono="objetivo">
            <TextoEditable texto={arbol.centro} vacio="Sin objetivo general" etiqueta="el objetivo general" multilinea operacion={(texto) => ({ op: "texto", campo: "objetivoGeneral", texto })} />
          </Centro>
        }
        abajo={{
          titulo: "Medios u objetivos específicos",
          ramas: arbol.medios.map((o) => ({
            id: o.id,
            directa: (
              <Nodo
                id={o.id}
                etiqueta={`Objetivo específico ${o.numero}`}
                quitar={<BotonQuitar id={o.id} que={`el objetivo ${o.numero}`} aviso="Sus productos quedan sin objetivo." />}
                pie={<CausasAtendidas objetivo={o} causas={o.causas} opciones={opciones} />}
              >
                <TextoEditable texto={o.texto} vacio="Sin texto" etiqueta={`el objetivo ${o.numero}`} multilinea operacion={(texto) => ({ op: "cambiarObjetivo", id: o.id, texto })} />
              </Nodo>
            ),
            indirectas: o.hijos.map((h) => ({ id: h.numero, nodo: <Nodo indirecto etiqueta={`Medio indirecto ${h.numero}`}>{h.texto}</Nodo> })),
          })),
          vacio: <Vacio>Sin objetivos específicos</Vacio>,
          agregar: <AgregarTexto multilinea etiqueta="Agregar objetivo específico" operacion={(texto) => ({ op: "agregarObjetivo", texto, causaIds: [] })} />,
        }}
      />
      <p className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
        <FileText size={15} className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
        {notaDelDocumento(arbol, hayDocumento)}
      </p>
    </div>
  );
}

/** De dónde sale lo que el modelo no guarda, y por qué falta si falta. */
function notaDelDocumento({ medios, indirectosSinUbicar }: ArbolesMga["objetivos"], hayDocumento: boolean): string {
  if (!hayDocumento) return "Los medios indirectos también salen del documento técnico. Aparecerán aquí, junto con los fines, cuando Hugo lo redacte en Formulación.";
  if (indirectosSinUbicar) {
    return "El documento técnico trae medios indirectos de objetivos que ya no están en el modelo. Esos no se muestran, porque no se sabe a cuál pertenecen.";
  }
  const origen = "Los fines y los medios indirectos salen del documento técnico, por eso aquí no se editan.";
  return medios.some((m) => m.hijos.length > 0) ? origen : `${origen} El de este proyecto no trae medios indirectos.`;
}

/** Una causa o un efecto directo con sus indirectos, editables en su sitio. */
function ramaDelModelo(rama: RamaDibujo & { id: string | null }, arbol: "causas" | "efectos", pie?: ReactNode): RamaArbolDibujada {
  const esCausa = arbol === "causas";
  const nodo = (n: NodoDibujo, indirecto: boolean) => {
    const que = `${esCausa ? "la causa" : "el efecto"} ${n.numero}`;
    const tipo = esCausa ? `Causa ${indirecto ? "indirecta" : "directa"}` : `Efecto ${indirecto ? "indirecto" : "directo"}`;
    const id = n.id;
    return (
      <Nodo
        id={id}
        indirecto={indirecto}
        etiqueta={`${tipo} ${n.numero}`}
        pie={indirecto ? undefined : pie}
        quitar={id && <BotonQuitar id={id} que={que} aviso={!indirecto && rama.hijos.length > 0 ? `Se lleva ${esCausa ? "sus indirectas" : "sus indirectos"}.` : undefined} />}
      >
        {id ? <TextoEditable texto={n.texto} vacio="Sin texto" etiqueta={que} multilinea operacion={(texto) => ({ op: "cambiarNodo", id, texto })} /> : n.texto}
      </Nodo>
    );
  };
  return {
    id: rama.id ?? rama.numero,
    directa: nodo(rama, false),
    indirectas: rama.hijos.map((h) => ({ id: h.id ?? h.numero, nodo: nodo(h, true) })),
    agregar: (
      <AgregarTexto
        multilinea
        etiqueta={esCausa ? "Agregar causa indirecta" : "Agregar efecto indirecto"}
        operacion={(texto) => ({ op: "agregarNodo", arbol, texto, padreId: rama.id })}
      />
    ),
  };
}

/** A qué causas responde un objetivo, con el comienzo de cada una para no tener que subir a buscarla. */
function CausasAtendidas({ objetivo, causas, opciones }: { objetivo: NodoDibujo & { id: string }; causas: NodoDibujo[]; opciones: { id: string; texto: string }[] }) {
  const { editable } = use(ContextoEdicion);
  return (
    <>
      {causas.length === 0 ? (
        <Relacion falta>Sin causa vinculada</Relacion>
      ) : (
        causas.map((c) => (
          <div key={c.id}>
            <Relacion nodo={c}>Atiende la causa {c.numero}</Relacion>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{c.texto}</p>
          </div>
        ))
      )}
      {editable && (
        <div className="text-xs text-blue-700 dark:text-blue-300">
          <EditorVinculos
            etiqueta={`Causas directas que atiende el objetivo ${objetivo.numero}`}
            multiple
            opciones={opciones}
            seleccion={causas.flatMap((c) => c.id ?? [])}
            operacion={(causaIds) => ({ op: "cambiarObjetivo", id: objetivo.id, causaIds })}
            resumen={causas.length > 0 ? "Cambiar causas" : "Vincular causas"}
          />
        </div>
      )}
    </>
  );
}

const ancla = (id: string) => `nodo-${id}`;

/** Un vínculo entre los dos árboles. Con `nodo`, lleva a él, que queda resaltado y con el foco. */
function Relacion({ falta, nodo, children }: { falta?: boolean; nodo?: NodoDibujo; children: ReactNode }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-xs font-medium", falta ? "text-amber-700 dark:text-amber-400" : "text-slate-700 dark:text-slate-200")}>
      {falta ? (
        <CircleAlert size={13} className="mt-px shrink-0" aria-hidden="true" />
      ) : (
        <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
      )}
      {nodo?.id ? (
        <a href={`#${ancla(nodo.id)}`} className="min-w-0 underline decoration-slate-300 underline-offset-2 hover:text-blue-700 dark:decoration-slate-600 dark:hover:text-blue-300">
          {children}
        </a>
      ) : (
        <span className="min-w-0">{children}</span>
      )}
    </p>
  );
}

function Nodo({ id, etiqueta, indirecto, quitar, pie, children }: { id?: string | null; etiqueta: string; indirecto?: boolean; quitar?: ReactNode; pie?: ReactNode; children: ReactNode }) {
  return (
    <div
      id={id ? ancla(id) : undefined}
      tabIndex={id ? -1 : undefined}
      className={cn(
        "relative scroll-mt-[calc(var(--tope-secciones,0px)+var(--alto-seccion,0px)+0.75rem)] rounded-xl border border-slate-200 p-3 text-sm leading-relaxed break-words text-slate-800 outline-none target:ring-2 target:ring-blue-500 dark:border-white/10 dark:text-slate-200 dark:target:ring-blue-400",
        indirecto ? "bg-slate-50 dark:bg-[#0e131e]" : "bg-white shadow-sm dark:bg-[#121824]",
      )}
    >
      <div className="mb-1 flex min-h-5 items-start justify-between gap-1">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{etiqueta}</p>
        {quitar}
      </div>
      {children}
      {pie && <div className="mt-2.5 space-y-1.5 border-t border-slate-200 pt-2.5 dark:border-white/10">{pie}</div>}
    </div>
  );
}

const TONO_CENTRO = {
  problema: { caja: "bg-rose-50 dark:bg-rose-950/40", titulo: "text-rose-800 dark:text-rose-300" },
  objetivo: { caja: "bg-emerald-50 dark:bg-emerald-950/40", titulo: "text-emerald-800 dark:text-emerald-300" },
} as const;

function Centro({ titulo, icono, tono, children }: { titulo: string; icono: ReactNode; tono: keyof typeof TONO_CENTRO; children: ReactNode }) {
  return (
    <div className={cn("rounded-xl p-4 text-sm leading-relaxed font-medium text-slate-900 dark:text-slate-100", TONO_CENTRO[tono].caja)}>
      <h4 className={cn("mb-1 flex items-center gap-1.5 text-xs font-semibold", TONO_CENTRO[tono].titulo)}>
        {icono}
        {titulo}
      </h4>
      {children}
    </div>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-slate-300 p-3 text-center text-sm text-slate-600 dark:border-white/20 dark:text-slate-300">{children}</p>;
}
