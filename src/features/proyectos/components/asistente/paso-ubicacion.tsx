import { Info } from "lucide-react";
import type { TerritorioProyecto } from "@/db/schema";
import { entidadesDe, municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { SelectorMunicipios } from "../selector-municipios";
import { CampoSeleccion, CampoTexto, MarcaHugo } from "./campos";
import { OtrosTerritorios } from "./otros-territorios";
import { OTRA_ENTIDAD, type CamposAsistente, type DatosAsistente } from "./formulario";

export function PasoUbicacion({
  datos,
  errores,
  marcas,
  cambiar,
  cambiarUbicacion,
  cambiarOtrosTerritorios,
  elegirEntidad,
  otraEntidad,
  avisoEntidad,
}: CamposAsistente & {
  cambiarUbicacion: (cambio: Pick<DatosAsistente, "departamento" | "municipios">) => void;
  cambiarOtrosTerritorios: (territorios: TerritorioProyecto[]) => void;
  elegirEntidad: (valor: string) => void;
  otraEntidad: boolean;
  avisoEntidad: string | null;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Territorio y beneficiario</h2>
        <p className="text-xs text-muted-foreground">
          El proyecto lo presenta el contribuyente con Aliados Oxi. Aquí va el territorio que cubre y la entidad que se beneficia en cada departamento.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoSeleccion
          id="departamento"
          etiqueta="Departamento (opcional)"
          placeholder="Elige un departamento"
          opciones={NOMBRES_DEPARTAMENTOS.filter((d) => !datos.otrosTerritorios.some((t) => t.departamento === d))}
          valor={datos.departamento}
          // Los municipios dependen del departamento: al cambiarlo se limpian.
          onCambio={(v) => v !== datos.departamento && cambiarUbicacion({ departamento: v, municipios: [] })}
          errores={errores.departamento}
          marca={marcas.departamento}
        />
        <div className="space-y-1">
          <label htmlFor="municipios" className="text-sm font-medium">
            Municipios (opcional)
          </label>
          <SelectorMunicipios
            id="municipios"
            placeholder={datos.departamento ? "Elige uno o varios" : "Elige primero el departamento"}
            opciones={municipiosDe(datos.departamento)}
            valor={datos.municipios}
            onCambio={(municipios) => cambiarUbicacion({ departamento: datos.departamento, municipios })}
            errores={errores.municipios}
            deshabilitado={!datos.departamento}
          />
          <MarcaHugo fuente={marcas.municipios} />
        </div>
      </div>
      <div className="space-y-2">
        <CampoSeleccion
          id="entidad"
          etiqueta={datos.estado === "ideacion" ? "Entidad territorial beneficiaria (opcional)" : "Entidad territorial beneficiaria"}
          placeholder={datos.departamento ? "Elige la entidad" : "Elige primero el departamento o elige Otra entidad"}
          opciones={[...entidadesDe(datos.departamento, datos.municipios), OTRA_ENTIDAD]}
          valor={otraEntidad ? OTRA_ENTIDAD : datos.entidad}
          onCambio={elegirEntidad}
          errores={otraEntidad ? undefined : errores.entidad}
          marca={otraEntidad ? undefined : marcas.entidad}
        />
        {datos.municipios.length > 1 && !otraEntidad && (
          <p className="text-xs text-muted-foreground">Con varios municipios la beneficiaria suele ser la gobernación.</p>
        )}
        {avisoEntidad && (
          <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
            <Info size={13} className="shrink-0" />
            {avisoEntidad}
          </p>
        )}
      </div>
      {otraEntidad && (
        <CampoTexto
          id="entidad-otra"
          etiqueta="Nombre de la entidad"
          placeholder="Ej. Institución educativa o resguardo indígena"
          valor={datos.entidad}
          onCambio={cambiar("entidad")}
          errores={errores.entidad}
          marca={marcas.entidad}
        />
      )}
      <OtrosTerritorios
        principal={datos.departamento ?? ""}
        territorios={datos.otrosTerritorios}
        onCambio={cambiarOtrosTerritorios}
        errores={errores.otrosTerritorios}
        marca={marcas.otrosTerritorios}
      />
      <CampoTexto
        id="contribuyente"
        etiqueta="Contribuyente (opcional)"
        placeholder="Ej. Empresa S.A.S."
        ayuda="Quien financia y presenta el proyecto con Aliados Oxi. Si aún no lo tienen, lo agregas después en Datos de registro."
        maxLength={200}
        valor={datos.contribuyente ?? ""}
        onCambio={cambiar("contribuyente")}
        errores={errores.contribuyente}
        marca={marcas.contribuyente}
      />
    </div>
  );
}
