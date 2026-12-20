"use client";

import { PencilLine } from "lucide-react";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { actualizarDatosRegistro } from "../actions";

type Valores = { nombre: string; bpin: string; contribuyente: string; radicadoEn: string };
type Errores = Partial<Record<keyof Valores, string[]>>;

/** AAAA-MM-DD del día en Colombia, como lo pide `<input type="date">`. */
const diaColombia = (fecha: Date) => new Date(fecha.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Datos que llegan después de crear el proyecto: el nombre definitivo y el
 * BPIN que asigna la MGA, el contribuyente cuando se consigue y la fecha real
 * de radicación (de ella salen los plazos de revisión). Se editan en
 * cualquier estado, a diferencia del resto de la ficha.
 */
export function EditarDatosRegistro({
  proyectoId,
  nombre,
  bpin,
  contribuyente,
  radicadoEn,
  mostrarRadicacion,
}: {
  proyectoId: string;
  nombre: string;
  bpin: string | null;
  contribuyente: string | null;
  radicadoEn: Date | null;
  /** La fecha de radicación solo se pide cuando el proyecto ya se radicó. */
  mostrarRadicacion: boolean;
}) {
  const inicial: Valores = {
    nombre,
    bpin: bpin ?? "",
    contribuyente: contribuyente ?? "",
    radicadoEn: radicadoEn ? diaColombia(radicadoEn) : "",
  };
  const [abierto, setAbierto] = useState(false);
  const [valores, setValores] = useState(inicial);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  function abrir(siguiente: boolean) {
    // Al abrir se parte de lo guardado, no de lo que quedó escrito la vez anterior.
    if (siguiente) {
      setValores(inicial);
      setErrores({});
      setErrorGeneral(null);
    }
    setAbierto(siguiente);
  }

  const cambiar = (campo: keyof Valores) => (valor: string) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  };

  function guardar(e: FormEvent) {
    e.preventDefault();
    iniciar(async () => {
      try {
        const r = await actualizarDatosRegistro(proyectoId, mostrarRadicacion ? valores : { ...valores, radicadoEn: inicial.radicadoEn });
        if (r) {
          setErrores(r.errores);
          return;
        }
        setAbierto(false);
      } catch {
        setErrorGeneral("No se pudieron guardar los datos. Intenta de nuevo.");
      }
    });
  }

  return (
    <Dialog open={abierto} onOpenChange={abrir}>
      <Button
        variant="outline"
        size="sm"
        onClick={() => abrir(true)}
        className="h-7 border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
      >
        <PencilLine className="size-3.5" />
        Datos de registro
      </Button>
      <DialogContent>
        <form onSubmit={guardar}>
          <DialogHeader>
            <DialogTitle>Datos de registro</DialogTitle>
            <DialogDescription>
              Al registrar el proyecto, la MGA le asigna el nombre definitivo y el BPIN. Actualízalos aquí cuando los tengas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-4 py-4">
            <Campo id="registro-nombre" etiqueta="Nombre del proyecto" errores={errores.nombre}>
              <Input
                id="registro-nombre"
                value={valores.nombre}
                maxLength={300}
                aria-invalid={errores.nombre ? true : undefined}
                onChange={(e) => cambiar("nombre")(e.target.value)}
              />
            </Campo>
            <Campo id="registro-bpin" etiqueta="Código BPIN" ayuda="Solo números. Sin BPIN el nombre se muestra como tentativo." errores={errores.bpin}>
              <Input
                id="registro-bpin"
                value={valores.bpin}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={20}
                placeholder="Ej. 2025000040013"
                aria-invalid={errores.bpin ? true : undefined}
                onChange={(e) => cambiar("bpin")(e.target.value.replace(/\D/g, ""))}
              />
            </Campo>
            <Campo id="registro-contribuyente" etiqueta="Contribuyente (opcional)" ayuda="Quien financia y presenta el proyecto con Aliados Oxi." errores={errores.contribuyente}>
              <Input
                id="registro-contribuyente"
                value={valores.contribuyente}
                maxLength={200}
                placeholder="Ej. Empresa S.A.S."
                aria-invalid={errores.contribuyente ? true : undefined}
                onChange={(e) => cambiar("contribuyente")(e.target.value)}
              />
            </Campo>
            {mostrarRadicacion && (
              <Campo
                id="registro-radicado"
                etiqueta="Fecha de radicación"
                ayuda="Se toma al mover el proyecto a Radicado. Corrígela si se radicó otro día: de ella salen los plazos de revisión."
                errores={errores.radicadoEn}
              >
                <Input
                  id="registro-radicado"
                  type="date"
                  value={valores.radicadoEn}
                  max={diaColombia(new Date())}
                  aria-invalid={errores.radicadoEn ? true : undefined}
                  onChange={(e) => cambiar("radicadoEn")(e.target.value)}
                />
              </Campo>
            )}
            {errorGeneral && <p className="text-sm text-destructive">{errorGeneral}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => abrir(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pendiente}>
              {pendiente ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Campo({
  id,
  etiqueta,
  ayuda,
  errores,
  children,
}: {
  id: string;
  etiqueta: string;
  ayuda?: string;
  errores?: string[];
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">
          {e}
        </p>
      ))}
    </div>
  );
}
