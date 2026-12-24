import { Plus, X } from "lucide-react";
import type { TerritorioProyecto } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { entidadesDe, municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { SelectorMunicipios } from "../selector-municipios";
import { CampoSeleccion, CampoTexto, MarcaHugo } from "./campos";

/** Los demás departamentos de un proyecto que cubre varios, cada uno con sus municipios y su entidad beneficiaria. */
export function OtrosTerritorios({
  principal,
  territorios,
  onCambio,
  errores,
  marca,
}: {
  principal: string;
  territorios: TerritorioProyecto[];
  onCambio: (territorios: TerritorioProyecto[]) => void;
  errores?: string[];
  marca?: string;
}) {
  const usados = [principal, ...territorios.map((t) => t.departamento)];
  const cambiar = (indice: number, cambio: Partial<TerritorioProyecto>) =>
    onCambio(territorios.map((t, i) => (i === indice ? { ...t, ...cambio } : t)));

  return (
    <div className="space-y-3">
      {territorios.map((t, i) => {
        const nombre = t.departamento || `Departamento ${i + 2}`;
        const sugeridas = entidadesDe(t.departamento, t.municipios).filter((e) => e !== t.entidad);
        return (
          <fieldset key={i} className="relative space-y-4 rounded-xl border border-border p-4">
            <legend className="px-1 text-sm font-medium">{nombre}</legend>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={`Quitar ${nombre}`}
              className="absolute top-0 right-2"
              onClick={() => onCambio(territorios.filter((_, j) => j !== i))}
            >
              <X />
            </Button>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoSeleccion
                id={`territorio-${i}-departamento`}
                etiqueta="Departamento"
                placeholder="Elige un departamento"
                opciones={NOMBRES_DEPARTAMENTOS.filter((d) => d === t.departamento || !usados.includes(d))}
                valor={t.departamento}
                // Los municipios y la entidad son del departamento: al cambiarlo se limpian.
                onCambio={(v) => v !== t.departamento && cambiar(i, { departamento: v, municipios: [], entidad: null })}
              />
              <div className="space-y-1">
                <label htmlFor={`territorio-${i}-municipios`} className="text-sm font-medium">
                  Municipios (opcional)
                </label>
                <SelectorMunicipios
                  id={`territorio-${i}-municipios`}
                  placeholder={t.departamento ? "Elige uno o varios" : "Elige primero el departamento"}
                  opciones={municipiosDe(t.departamento)}
                  valor={t.municipios}
                  onCambio={(municipios) => cambiar(i, { municipios })}
                  deshabilitado={!t.departamento}
                />
              </div>
            </div>
            <div className="space-y-2">
              <CampoTexto
                id={`territorio-${i}-entidad`}
                etiqueta="Entidad beneficiaria"
                placeholder="Ej. Gobernación, alcaldía o institución educativa"
                maxLength={200}
                valor={t.entidad ?? ""}
                onCambio={(entidad) => cambiar(i, { entidad: entidad || null })}
              />
              {sugeridas.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sugeridas.map((e) => (
                    <Button key={e} type="button" size="xs" variant="outline" className="rounded-full" onClick={() => cambiar(i, { entidad: e })}>
                      {e}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </fieldset>
        );
      })}
      <MarcaHugo fuente={marca} />
      {errores?.map((e) => (
        <p key={e} className="text-sm text-destructive">{e}</p>
      ))}
      <Button
        id="otrosTerritorios"
        type="button"
        size="sm"
        variant="outline"
        aria-invalid={errores ? true : undefined}
        disabled={!principal || territorios.some((t) => !t.departamento)}
        onClick={() => onCambio([...territorios, { departamento: "", municipios: [], entidad: null }])}
      >
        <Plus /> Agregar otro departamento
      </Button>
    </div>
  );
}
