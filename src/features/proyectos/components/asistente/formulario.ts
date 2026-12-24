import type { z } from "zod";
import type { FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, OrigenProyecto, Proyecto, TerritorioProyecto, TipoIntervencion } from "@/db/schema";
import type { EstadoAsistente } from "../../domain/estados";
import type { CampoLectura } from "../../lectura-expediente";
import { camposProyectoSchema, exigirPorEtapa, tipologiaValida, crearProyectoSchema, EXIGIDOS_AL_ESTRUCTURAR } from "../../schemas";
import type { Tipologia } from "@/features/catalogos/tipologias";

/** Origen, modalidad, opción, fase, línea, tipo de intervención y tipología empiezan vacíos: el esquema los exige al validar. */
export type DatosAsistente = Omit<
  z.input<typeof crearProyectoSchema>,
  "estado" | "origen" | "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia" | "municipios" | "otrosTerritorios"
> & {
  municipios: string[];
  otrosTerritorios: TerritorioProyecto[];
  /** Ideación al crear. Estructuración al pasarlo de etapa (`datosParaEstructurar`). */
  estado: EstadoAsistente;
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
  .superRefine(exigirPorEtapa(["modalidad", "opcion", "fase", "lineaInversion", "tipoIntervencion", "descripcion"]))
  .refine((d) => tipologiaValida(d.lineaInversion, d.tipologia), { path: ["tipologia"], message: "Elige la tipología de la línea" });

/** Opción para una entidad que no sale de la ubicación (nacional, resguardo...). */
export const OTRA_ENTIDAD = "Otra entidad";

export const DATOS_VACIOS: DatosAsistente = {
  estado: "ideacion",
  origen: "",
  formuladoPor: "",
  nombre: "",
  bpin: "",
  entidad: "",
  contribuyente: "",
  departamento: "",
  municipios: [],
  otrosTerritorios: [],
  descripcion: "",
  modalidad: "",
  opcion: "",
  fase: "",
  lineaInversion: "",
  tipoIntervencion: "",
  tipologia: "",
};

/** Un proyecto en ideación, como lo guarda la BD. */
export type ProyectoEnIdeacion = Pick<
  Proyecto,
  | "nombre" | "bpin" | "entidad" | "contribuyente" | "departamento" | "municipios" | "otrosTerritorios" | "descripcion" | "origen" | "formuladoPor"
  | "modalidad" | "opcion" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia"
>;

/**
 * Los datos de un proyecto en ideación como los lleva el asistente para pasarlo
 * a estructuración: la etapa ya marcada y los vacíos como texto vacío.
 */
export function datosParaEstructurar(p: ProyectoEnIdeacion): DatosAsistente {
  return {
    estado: "expediente",
    origen: p.origen ?? "",
    formuladoPor: p.formuladoPor ?? "",
    nombre: p.nombre,
    bpin: p.bpin ?? "",
    entidad: p.entidad ?? "",
    contribuyente: p.contribuyente ?? "",
    departamento: p.departamento ?? "",
    municipios: p.municipios,
    otrosTerritorios: p.otrosTerritorios,
    descripcion: p.descripcion ?? "",
    modalidad: p.modalidad ?? "",
    opcion: p.opcion ?? "",
    fase: p.fase ?? "",
    lineaInversion: p.lineaInversion ?? "",
    tipoIntervencion: p.tipoIntervencion ?? "",
    tipologia: (p.tipologia ?? "") as Tipologia | "",
  };
}

/** En ideación basta con la necesidad. Los errores de campos opcionales también impiden crear. */
export function progresoFicha(datos: DatosAsistente) {
  const campos = new Set<CampoAsistente>(["origen", "nombre"]);
  if (datos.estado === "ideacion") campos.add("descripcion");
  else {
    for (const campo of Object.keys(EXIGIDOS_AL_ESTRUCTURAR)) campos.add(campo as CampoAsistente);
    if (!tipologiaValida(datos.lineaInversion || null, null)) campos.add("tipologia");
  }

  const validacion = crearProyectoSchema.safeParse(datos);
  const pendientes = new Set<CampoAsistente>();
  for (const campo of campos) {
    if (!datos[campo]?.length) pendientes.add(campo);
  }
  for (const problema of validacion.error?.issues ?? []) {
    const campo = problema.path[0] as CampoAsistente;
    campos.add(campo);
    pendientes.add(campo);
  }
  return {
    total: campos.size,
    completados: campos.size - pendientes.size,
    pendientes: [...pendientes],
    lista: validacion.success,
  };
}
