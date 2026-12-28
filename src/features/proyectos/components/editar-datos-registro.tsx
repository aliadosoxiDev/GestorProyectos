"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { actualizarDatosRegistro } from "../actions";
import { MAX_NOMBRE_CORTO } from "../domain/identidad";

type Valores = { nombre: string; nombreCorto: string; bpin: string; idMga: string; contribuyente: string; radicadoEn: string };
type Errores = Partial<Record<keyof Valores, string[]>>;

export type DatosRegistro = {
  proyectoId: string;
  nombre: string;
  nombreCorto: string | null;
  bpin: string | null;
  idMga: string | null;
  contribuyente: string | null;
  radicadoEn: Date | null;
  /** La fecha de radicación solo se pide cuando el proyecto ya se radicó. */
  mostrarRadicacion: boolean;
};

/** AAAA-MM-DD del día en Colombia, como lo pide `<input type="date">`. */
const diaColombia = (fecha: Date) => new Date(fecha.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * Datos que llegan después de crear el proyecto: el nombre definitivo y el
 * ID que asigna la MGA, el BPIN, el contribuyente cuando se consigue y la fecha real
 * de radicación (de ella salen los plazos de revisión). Se editan en
 * cualquier estado, a diferencia del resto de la ficha.
 */
export function EditarDatosRegistro({
  abierto,
  onAbierto,
  ...datos
}: DatosRegistro & { abierto: boolean; onAbierto: (abierto: boolean) => void }) {
  return (
    <Dialog open={abierto} onOpenChange={onAbierto}>
      <DialogContent>
        {/* Se monta al abrir: parte de lo guardado, no de lo que quedó escrito la vez anterior. */}
        <Formulario {...datos} onCerrar={() => onAbierto(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  proyectoId,
  nombre,
  nombreCorto,
  bpin,
  idMga,
  contribuyente,
  radicadoEn,
  mostrarRadicacion,
  onCerrar,
}: DatosRegistro & { onCerrar: () => void }) {
  const inicial: Valores = {
    nombre,
    nombreCorto: nombreCorto ?? "",
    bpin: bpin ?? "",
    idMga: idMga ?? "",
    contribuyente: contribuyente ?? "",
    radicadoEn: radicadoEn ? diaColombia(radicadoEn) : "",
  };
  const [valores, setValores] = useState(inicial);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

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
        onCerrar();
      } catch {
        setErrorGeneral("No se pudieron guardar los datos. Intenta de nuevo.");
      }
    });
  }

  return (
    <form onSubmit={guardar}>
      <DialogHeader>
        <DialogTitle>Datos de registro</DialogTitle>
        <DialogDescription>
          Al registrar el proyecto, la MGA le asigna el nombre definitivo y un ID. El BPIN llega después, con el banco de proyectos. Actualízalos aquí cuando los tengas.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 px-4 py-4">
        <Campo id="registro-nombre" etiqueta="Nombre del proyecto" errores={errores.nombre}>
          <Input
            id="registro-nombre"
            value={valores.nombre}
            aria-invalid={errores.nombre ? true : undefined}
            onChange={(e) => cambiar("nombre")(e.target.value)}
          />
        </Campo>
        <Campo
          id="registro-nombre-corto"
          etiqueta="Nombre corto (opcional)"
          ayuda="El que se ve en el tablero y en los recientes. Si lo dejas vacío, Hugo propone uno."
          errores={errores.nombreCorto}
        >
          <Input
            id="registro-nombre-corto"
            value={valores.nombreCorto}
            maxLength={MAX_NOMBRE_CORTO}
            placeholder="Ej. Conectividad escolar Risaralda"
            aria-invalid={errores.nombreCorto ? true : undefined}
            onChange={(e) => cambiar("nombreCorto")(e.target.value)}
          />
        </Campo>
        <Campo id="registro-id-mga" etiqueta="ID MGA" ayuda="El que da la MGA al crear el proyecto. Es el que llevan los certificados." errores={errores.idMga}>
          <Input
            id="registro-id-mga"
            value={valores.idMga}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={12}
            placeholder="Ej. 1897046"
            aria-invalid={errores.idMga ? true : undefined}
            onChange={(e) => cambiar("idMga")(e.target.value.replace(/\D/g, ""))}
          />
        </Campo>
        <Campo id="registro-bpin" etiqueta="Código BPIN" ayuda="13 o 14 números, empieza por el año. No es el ID MGA." errores={errores.bpin}>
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
        <Button type="button" variant="ghost" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pendiente}>
          {pendiente ? "Guardando…" : "Guardar"}
        </Button>
      </DialogFooter>
    </form>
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
