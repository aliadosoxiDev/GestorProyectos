import type { z } from "zod";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, OrigenProyecto, TipoIntervencion } from "@/db/schema";
import type { EstadoInicial } from "../../estados";
import type { CampoLectura } from "../../lectura-expediente";
import { camposProyectoSchema, tipologiaValida, type crearProyectoSchema } from "../../schemas";
import type { Tipologia } from "../../tipologias";

/** Etapa, origen, modalidad, opción, fase, línea, tipo de intervención y tipología empiezan vacíos: el esquema los exige al validar. */
export type DatosAsistente = Omit<
  z.input<typeof crearProyectoSchema>,
  "estado" | "origen" | "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia" | "municipios"
> & {
  municipios: string[];
  estado: EstadoInicial | "";
  origen: OrigenProyecto | "";
  modalidad: Modalidad | "";
  opcion: OpcionVinculacion | "";
  fase: FaseProyecto | "";
  lineaInversion: LineaInversion | "";
  tipoIntervencion: TipoIntervencion | "";
  tipologia: Tipologia | "";
};
export type CampoAsistente = keyof DatosAsistente;
export type ErroresAsistente = Partial<Record<string, string[]>>;
export type MarcasAsistente = Partial<Record<CampoLectura, string>>;

export type CamposAsistente = {
  datos: DatosAsistente;
  errores: ErroresAsistente;
  marcas: MarcasAsistente;
  cambiar: (campo: CampoAsistente) => (valor: string) => void;
};

export const PASO_DATOS = camposProyectoSchema
  .pick({
    estado: true,
    origen: true,
    formuladoPor: true,
    nombre: true,
    bpin: true,
    modalidad: true,
    opcion: true,
    fase: true,
    lineaInversion: true,
    tipoIntervencion: true,
    tipologia: true,
    descripcion: true,
  })
  .refine((d) => tipologiaValida(d.lineaInversion, d.tipologia), { path: ["tipologia"], message: "Elige la tipología de la línea" });

/** Opción para una entidad que no sale de la ubicación (nacional, resguardo...). */
export const OTRA_ENTIDAD = "Otra entidad";

export const DATOS_VACIOS: DatosAsistente = {
  estado: "",
  origen: "",
  formuladoPor: "",
  nombre: "",
  bpin: "",
  entidad: "",
  contribuyente: "",
  departamento: "",
  municipios: [],
  descripcion: "",
  modalidad: "",
  opcion: "",
  fase: "",
  lineaInversion: "",
  tipoIntervencion: "",
  tipologia: "",
};
