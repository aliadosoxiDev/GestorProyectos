"use client";

import { BookOpenText, ChevronDownIcon, PlusIcon, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { consultarMemoria, editarMemoria } from "../actions";
import { abrirFilas, combinarFilas, componerResumen, esSeparador, filaNueva, type Fila } from "../domain/borrador-memoria";
import { MAX_INSTRUCCIONES, MAX_RESUMEN, type Memoria } from "../schemas";
import { idControlLinea, LineaMemoria } from "./linea-memoria";

type Guardada = Memoria & { falloEn: Date | null };

/**
 * El foco sigue a la línea: su lápiz, su campo o su Deshacer comparten id. Se
 * pinta y se enfoca de una vez, porque si el control pulsado desaparece y nadie
 * tiene el foco, el diálogo se lo queda.
 */
function enfocar(id: string) {
  flushSync(() => {});
  document.getElementById(id)?.focus();
}

/** Solo aparece cerca del límite, que es cuando sirve. */
function Contador({ largo, maximo }: { largo: number; maximo: number }) {
  if (largo < maximo * 0.8) return null;
  return (
    <p role="status" className={cn("text-xs text-muted-foreground tabular-nums", largo > maximo && "text-destructive")}>
      {largo > maximo ? `Sobran ${largo - maximo} caracteres. Acorta o borra alguna línea para guardar.` : `${largo} de ${maximo} caracteres`}
    </p>
  );
}

export function MemoriaProyecto({ proyectoId, className }: { proyectoId: string; className?: string }) {
  const [abierto, abrir] = useState(false);
  /** Lo último que se leyó del servidor. El borrador se compara con esto. */
  const [base, cambiarBase] = useState<Guardada | null>(null);
  const [instrucciones, cambiarInstrucciones] = useState("");
  const [filas, cambiarFilas] = useState<Fila[]>([]);
  const [editando, editar] = useState<{ id: string; previo: string } | null>(null);
  const [verInstrucciones, mostrarInstrucciones] = useState(false);
  /** Instrucciones que guardó otra persona mientras esta también las cambiaba. */
  const [ajenas, cambiarAjenas] = useState<string | null>(null);
  const [combinada, marcarCombinada] = useState(false);
  const [saliendo, salir] = useState(false);
  const [error, avisar] = useState("");
  const [pendiente, iniciar] = useTransition();

  const resumen = componerResumen(filas);
  const hayCambios = base !== null && (resumen.trim() !== base.resumen.trim() || instrucciones.trim() !== base.instrucciones.trim());
  const visibles = filas.filter((f) => !esSeparador(f));

  function mostrar(memoria: Guardada) {
    cambiarBase(memoria);
    cambiarInstrucciones(memoria.instrucciones);
    cambiarFilas(abrirFilas(memoria.resumen));
    editar(null);
    cambiarAjenas(null);
    marcarCombinada(false);
    salir(false);
    avisar("");
  }

  function cargar() {
    avisar("");
    cambiarBase(null);
    mostrarInstrucciones(false);
    iniciar(async () => {
      try {
        mostrar(await consultarMemoria(proyectoId));
      } catch {
        avisar("No se pudo leer la memoria del proyecto.");
      }
    });
  }

  /** Trae la versión reciente y le pasa los cambios de la persona, para que los revise antes de guardar. */
  function combinar(anterior: Guardada, reciente: Guardada) {
    const mias = instrucciones.trim() !== anterior.instrucciones.trim();
    const otras = reciente.instrucciones !== anterior.instrucciones;
    if (!mias) cambiarInstrucciones(reciente.instrucciones);
    else if (otras && reciente.instrucciones.trim() !== instrucciones.trim()) {
      cambiarAjenas(reciente.instrucciones);
      mostrarInstrucciones(true);
    }
    cambiarFilas(combinarFilas(anterior.resumen, filas, reciente.resumen));
    cambiarBase(reciente);
    editar(null);
    marcarCombinada(true);
  }

  function guardar() {
    if (!base) return;
    avisar("");
    iniciar(async () => {
      try {
        if (await editarMemoria({ proyectoId, revision: base.revision, instrucciones, resumen })) abrir(false);
        else combinar(base, await consultarMemoria(proyectoId));
      } catch {
        avisar("No se pudieron guardar los cambios. Siguen aquí, inténtalo de nuevo.");
      }
    });
  }

  const cambiarFila = (id: string, cambio: Partial<Fila>) => cambiarFilas((todas) => todas.map((f) => (f.id === id ? { ...f, ...cambio } : f)));

  function empezar(fila: Fila) {
    terminar();
    editar({ id: fila.id, previo: fila.texto });
    enfocar(idControlLinea(fila.id));
  }

  function agregar() {
    terminar();
    const fila = filaNueva();
    cambiarFilas((todas) => [...todas, fila]);
    editar({ id: fila.id, previo: "" });
    enfocar(idControlLinea(fila.id));
  }

  /** Cierra el campo abierto. Una línea que quedó vacía se borra, y se puede deshacer si ya existía. */
  function terminar(cancelar = false) {
    if (!editando) return;
    const { id, previo } = editando;
    cambiarFilas((todas) =>
      todas.flatMap((f) => {
        if (f.id !== id) return [f];
        const texto = cancelar ? previo : f.texto;
        if (texto.trim()) return [{ ...f, texto }];
        return f.original === null ? [] : [{ ...f, texto: previo, quitada: true }];
      }),
    );
    editar(null);
  }

  function cerrarCampo(cancelar = false) {
    if (!editando) return;
    const fila = filas.find((f) => f.id === editando.id);
    const queda = (cancelar ? editando.previo : fila?.texto)?.trim() || fila?.original;
    terminar(cancelar);
    enfocar(queda ? idControlLinea(editando.id) : "memoria-agregar");
  }

  function quitar(fila: Fila) {
    if (fila.original === null) {
      cambiarFilas((todas) => todas.filter((f) => f.id !== fila.id));
      enfocar("memoria-agregar");
      return;
    }
    cambiarFila(fila.id, { quitada: true });
    enfocar(idControlLinea(fila.id));
  }

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor, { reason }) => {
        if (valor) {
          abrir(true);
          cargar();
          return;
        }
        if (pendiente && base) return;
        if (reason === "escape-key" && saliendo) return salir(false);
        if (reason === "escape-key" && editando) return cerrarCampo(true);
        if (hayCambios) {
          salir(true);
          return enfocar("memoria-seguir");
        }
        abrir(false);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Memoria e instrucciones del proyecto"
                  className={cn(
                    "h-7 gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white",
                    className,
                  )}
                />
              }
            />
          }
        >
          <BookOpenText className="size-3.5" aria-hidden />
          {/* Con el panel angosto queda el ícono, para dejarle el espacio al título del chat. */}
          <span className="hidden @lg:inline">Memoria</span>
        </TooltipTrigger>
        <TooltipContent side="bottom">Memoria e instrucciones compartidas</TooltipContent>
      </Tooltip>
      <DialogContent className="max-h-[90dvh] max-w-2xl">
        <DialogHeader className="pr-12">
          <DialogTitle>Memoria del proyecto</DialogTitle>
          <DialogDescription>El equipo la comparte en los chats de todas las fases. Las consultas privadas quedan fuera.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!base && pendiente && (
            <div role="status" className="space-y-3">
              <span className="sr-only">Cargando memoria</span>
              {["w-full", "w-4/5", "w-11/12", "w-3/5"].map((ancho) => <Skeleton key={ancho} className={cn("h-5", ancho)} />)}
            </div>
          )}
          {base && (
            <>
              {combinada && (
                <p role="status" className="rounded-lg bg-muted p-3 text-sm">
                  La memoria cambió mientras editabas. Tus cambios siguen aquí, junto con lo nuevo. Revisa las líneas marcadas y vuelve a guardar.
                </p>
              )}
              {base.falloEn && (
                <p role="status" className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>Cerca del {formatoFechaHoraCorta(base.falloEn)} Hugo no pudo agregar un turno a la memoria. Si ahí se acordó algo, agrega una línea. Al guardar, este aviso se quita.</span>
                </p>
              )}
              <section className="rounded-xl border border-border">
                <button
                  type="button"
                  aria-expanded={verInstrucciones}
                  aria-controls="memoria-instrucciones"
                  onClick={() => mostrarInstrucciones(!verInstrucciones)}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Instrucciones para Hugo</span>
                    {!verInstrucciones && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {instrucciones.trim() || "Sin instrucciones. Escribe cómo quieres que trabaje en este proyecto."}
                      </span>
                    )}
                  </span>
                  <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", verInstrucciones && "rotate-180")} aria-hidden />
                </button>
                <div id="memoria-instrucciones" hidden={!verInstrucciones} className="space-y-2 px-3 pb-3">
                  <p className="text-xs text-muted-foreground">Las escribe el equipo. Hugo las sigue y nunca las cambia.</p>
                  {ajenas !== null && (
                    <div className="space-y-2 rounded-lg bg-muted p-3">
                      <p className="font-medium">Otra persona también cambió las instrucciones</p>
                      <p className="whitespace-pre-wrap break-words">{ajenas || "Las dejó vacías."}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" disabled={pendiente} onClick={() => { cambiarInstrucciones(ajenas); cambiarAjenas(null); }}>Usar esa versión</Button>
                        <Button variant="ghost" size="sm" disabled={pendiente} onClick={() => cambiarAjenas(null)}>Conservar la mía</Button>
                      </div>
                    </div>
                  )}
                  <Textarea
                    aria-label="Instrucciones para Hugo"
                    value={instrucciones}
                    disabled={pendiente}
                    maxLength={MAX_INSTRUCCIONES}
                    placeholder="Por ejemplo, explica los cálculos en pesos colombianos."
                    onChange={(e) => cambiarInstrucciones(e.target.value)}
                  />
                  <Contador largo={instrucciones.length} maximo={MAX_INSTRUCCIONES} />
                </div>
              </section>
              <section aria-labelledby="memoria-resumen" className="space-y-2">
                <div>
                  <h3 id="memoria-resumen" className="font-medium">Lo que Hugo recuerda</h3>
                  <p className="text-xs text-muted-foreground">Se actualiza después de cada respuesta. Los mensajes de los chats no se borran.</p>
                </div>
                {visibles.length ? (
                  <ul className="divide-y divide-border">
                    {visibles.map((fila) => (
                      <LineaMemoria
                        key={fila.id}
                        fila={fila}
                        editando={editando?.id === fila.id}
                        bloqueada={pendiente}
                        onEditar={() => empezar(fila)}
                        onCambiar={(texto) => cambiarFila(fila.id, { texto })}
                        onListo={() => cerrarCampo()}
                        onCancelar={() => cerrarCampo(true)}
                        onQuitar={() => quitar(fila)}
                        onDeshacer={() => { cambiarFila(fila.id, { quitada: false }); enfocar(idControlLinea(fila.id)); }}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-muted-foreground">Todavía no hay nada. Aquí aparecerán acuerdos, restricciones y decisiones.</p>
                )}
                <Button id="memoria-agregar" variant="ghost" size="sm" className="-ml-2.5" disabled={pendiente} onClick={agregar}><PlusIcon aria-hidden /> Agregar línea</Button>
                <Contador largo={resumen.length} maximo={MAX_RESUMEN} />
              </section>
            </>
          )}
        </div>
        <DialogFooter className="flex-wrap">
          {saliendo && hayCambios ? (
            <>
              <p role="alert" className="mr-auto font-medium">¿Salir sin guardar los cambios?</p>
              <Button variant="destructive" onClick={() => abrir(false)}>Salir sin guardar</Button>
              <Button id="memoria-seguir" onClick={() => salir(false)}>Seguir editando</Button>
            </>
          ) : hayCambios ? (
            <>
              <p className="mr-auto text-xs text-muted-foreground">Cambios sin guardar</p>
              <Button variant="ghost" disabled={pendiente} onClick={() => base && mostrar(base)}>Descartar</Button>
              <Button onClick={guardar} disabled={pendiente || resumen.length > MAX_RESUMEN || ajenas !== null}>
                {pendiente ? "Guardando…" : combinada ? "Combinar y guardar" : "Guardar cambios"}
              </Button>
            </>
          ) : (
            <>
              {!base && error && <Button variant="outline" onClick={cargar} disabled={pendiente}>Reintentar</Button>}
              {base?.falloEn && <Button variant="outline" onClick={guardar} disabled={pendiente}>Quitar aviso</Button>}
              <Button variant="outline" onClick={() => abrir(false)} disabled={pendiente && base !== null}>Cerrar</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
