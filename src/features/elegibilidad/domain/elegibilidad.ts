import type { LineaInversion, Modalidad, OpcionVinculacion, TerritorioProyecto } from "@/db/schema";
import { municipiosDe } from "@/features/catalogos/divipola";
import { lineasAdmitidas, NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { senalOxiR, textoSenalOxiR } from "@/features/catalogos/municipios-oxi-r";
import { cubreVariosDepartamentos, territoriosDe } from "@/features/catalogos/territorios";
import { focalizacion, textoFocalizacion } from "@/features/catalogos/territorios-oxi";

/**
 * Si el proyecto cabe en su régimen por territorio y por sector. Lo decide el
 * código con las tablas de `catalogos` y cada regla cita la norma de la que
 * sale. Responde desde Ideación, con lo que tenga la ficha, y entra en los
 * controles de radicación (`docs/planes/2026-12-modelo-central-mga.md`, OXI y OXI-R).
 *
 * `por_confirmar` es lo que el código no puede decidir solo: el listado de
 * municipios de la UNGRD en Reconstrucción, la población de un departamento
 * amazónico o los criterios del Anexo 3 para un municipio que no es ZOMAC ni
 * PDET. En la ordinaria no bloquea, pero se muestra con lo que hay que
 * sustentar. En Reconstrucción sí bloquea declarar el proyecto listo.
 */

export type VeredictoElegibilidad = "cumple" | "por_confirmar" | "no_cumple" | "sin_datos";

export type ReglaElegibilidad = {
  codigo: "sector" | "territorio";
  titulo: string;
  veredicto: VeredictoElegibilidad;
  /** Qué se concluyó, dicho para el equipo. */
  detalle: string;
  /** La norma de la que sale la regla. */
  fuente: string;
};

export type MunicipioElegible = { municipio: string; veredicto: VeredictoElegibilidad; detalle: string };

export type Elegibilidad = {
  veredicto: VeredictoElegibilidad;
  reglas: ReglaElegibilidad[];
  /** Un veredicto por municipio del proyecto. Vacío si cubre todo el departamento o no hay departamento. */
  municipios: MunicipioElegible[];
};

export type ProyectoElegibilidad = {
  modalidad: Modalidad | null;
  opcion: OpcionVinculacion | null;
  lineaInversion: LineaInversion | null;
  departamento: string | null;
  municipios: readonly string[];
  otrosTerritorios?: readonly TerritorioProyecto[];
  /** En Reconstrucción, los municipios con soporte vigente: el reporte de la UNGRD o la certificación de la entidad territorial. */
  municipiosSustentados?: readonly string[];
};

const GRAVEDAD: Record<VeredictoElegibilidad, number> = { cumple: 0, por_confirmar: 1, sin_datos: 2, no_cumple: 3 };

/** El veredicto más grave de una lista: basta una regla que no cumple para que el proyecto no cumpla. */
export function peorVeredicto(veredictos: readonly VeredictoElegibilidad[]): VeredictoElegibilidad {
  return veredictos.reduce<VeredictoElegibilidad>((peor, v) => (GRAVEDAD[v] > GRAVEDAD[peor] ? v : peor), "cumple");
}

export function revisarElegibilidad(proyecto: ProyectoElegibilidad): Elegibilidad {
  const sector = reglaSector(proyecto);
  const { regla: territorio, municipios } = cubreVariosDepartamentos(proyecto) ? reglaVariosTerritorios(proyecto) : reglaTerritorio(proyecto);
  const reglas = [sector, territorio];
  return { veredicto: peorVeredicto(reglas.map((r) => r.veredicto)), reglas, municipios };
}

const FUENTE_SECTOR = {
  fiducia: "Manual Operativo de Obras por Impuestos, opción Fiducia, Ilustración 1",
  convenio: "Manual Operativo de Obras por Impuestos, opción Convenio, Ilustración 5",
  reconstruccion: "Decreto 1389 de 2026, artículo 4",
} as const;

function reglaSector({ modalidad, opcion, lineaInversion }: ProyectoElegibilidad): ReglaElegibilidad {
  const titulo = "Línea de inversión admitida en el régimen";
  if (!modalidad || !opcion || !lineaInversion) {
    return {
      codigo: "sector",
      titulo,
      veredicto: "sin_datos",
      detalle: "Falta elegir la modalidad, la opción o la línea de inversión en la ficha.",
      fuente: FUENTE_SECTOR.convenio,
    };
  }
  const fuente = modalidad === "oxi_reconstruccion" ? FUENTE_SECTOR.reconstruccion : FUENTE_SECTOR[opcion];
  const linea = NOMBRES_LINEA_INVERSION[lineaInversion];
  if (lineasAdmitidas(modalidad, opcion).includes(lineaInversion)) {
    return { codigo: "sector", titulo, veredicto: "cumple", detalle: `${linea} es una línea admitida en este régimen.`, fuente };
  }
  return {
    codigo: "sector",
    titulo,
    veredicto: "no_cumple",
    detalle:
      modalidad === "oxi_reconstruccion"
        ? `${linea} no está entre las líneas de la modalidad de Reconstrucción.`
        : `${linea} no está entre las líneas de la opción ${opcion === "fiducia" ? "Fiducia" : "Convenio"}.`,
    fuente,
  };
}

const FUENTE_TERRITORIO = {
  fiducia: "Manual Operativo de Obras por Impuestos, numeral 1.1.1 de la opción Fiducia",
  convenio: "Anexos 20 y 21, numeral 2, y Manual Operativo de Obras por Impuestos, opción Convenio",
  reconstruccion: "Decreto 1389 de 2026, artículo 2, y Anexos 5 y 6 de Reconstrucción, numeral 2",
} as const;

/** Lo que hay que sustentar cuando un municipio de la modalidad ordinaria no es ZOMAC ni PDET. */
const SUSTENTO_NO_FOCALIZADO = {
  fiducia: "Solo cabe si se sustenta con los criterios del Anexo 3 del Manual Operativo (jurisdicciones no ZOMAC).",
  convenio:
    "Cabe si el departamento es amazónico con menos de 85.000 habitantes al 31 de diciembre de 2022, según el DANE, o si se sustenta con los criterios del Anexo 3 del Manual Operativo.",
} as const;

const SOPORTE_OXI_R =
  "Se prueba con el reporte situacional de la UNGRD o, si la afectación no está ahí, con la certificación del representante legal de la entidad territorial (artículo 1 del Decreto 1261 de 2026, modificado por el Decreto 1348 de 2026, y numeral 2.1 del Manual OXI-R). En Reconstrucción no importa si es ZOMAC o PDET.";

function reglaTerritorio(proyecto: ProyectoElegibilidad): { regla: ReglaElegibilidad; municipios: MunicipioElegible[] } {
  const { modalidad, opcion, departamento } = proyecto;
  const titulo = "Territorio elegible";
  const fuente = modalidad === "oxi_reconstruccion" ? FUENTE_TERRITORIO.reconstruccion : FUENTE_TERRITORIO[opcion ?? "convenio"];
  const regla = (veredicto: VeredictoElegibilidad, detalle: string): ReglaElegibilidad => ({ codigo: "territorio", titulo, veredicto, detalle, fuente });

  if (!modalidad || !opcion) return { regla: regla("sin_datos", "Falta elegir la modalidad y la opción en la ficha."), municipios: [] };
  const delDepartamento = departamento ? municipiosDe(departamento) : [];
  if (!departamento || delDepartamento.length === 0) {
    return { regla: regla("sin_datos", "Falta el departamento del proyecto en la ficha."), municipios: [] };
  }

  if (proyecto.municipios.length === 0) {
    if (modalidad === "oxi_reconstruccion") {
      return { regla: regla("por_confirmar", `El proyecto cubre todo ${departamento}. ${SOPORTE_OXI_R}`), municipios: [] };
    }
    const focalizados = delDepartamento.filter((m) => esFocalizado(departamento, m)).length;
    return {
      regla: regla(
        "por_confirmar",
        focalizados === 0
          ? `El proyecto cubre todo ${departamento} y ninguno de sus municipios es ZOMAC ni PDET. ${SUSTENTO_NO_FOCALIZADO[opcion]}`
          : `El proyecto cubre todo ${departamento}, con ${focalizados === 1 ? "un municipio ZOMAC o PDET" : `${focalizados} municipios ZOMAC o PDET`}. Hay que elegir los municipios donde se localiza y beneficia.`,
      ),
      municipios: [],
    };
  }

  const municipios = proyecto.municipios.map((municipio): MunicipioElegible => {
    const foco = focalizacion(departamento, municipio);
    if (!foco) return { municipio, veredicto: "no_cumple", detalle: `No es un municipio de ${departamento} en la DIVIPOLA.` };
    if (modalidad === "oxi_reconstruccion") {
      return proyecto.municipiosSustentados?.includes(municipio)
        ? { municipio, veredicto: "cumple", detalle: "El equipo adjuntó el soporte de la afectación." }
        : { municipio, veredicto: "por_confirmar", detalle: textoSenalOxiR(senalOxiR(departamento, municipio)!) };
    }
    if (foco.zomac || foco.pdet) return { municipio, veredicto: "cumple", detalle: `Es ${textoFocalizacion(foco)}.` };
    return { municipio, veredicto: "por_confirmar", detalle: `${textoFocalizacion(foco)}. ${SUSTENTO_NO_FOCALIZADO[opcion]}` };
  });

  const ajenos = municipios.filter((m) => m.veredicto === "no_cumple");
  if (ajenos.length > 0) {
    return { regla: regla("no_cumple", `${ajenos.map((m) => m.municipio).join(", ")} no ${ajenos.length === 1 ? "es municipio" : "son municipios"} de ${departamento}.`), municipios };
  }
  if (modalidad === "oxi_reconstruccion") {
    const faltan = municipios.filter((m) => m.veredicto !== "cumple").map((m) => m.municipio);
    return {
      regla: faltan.length === 0
        ? regla("cumple", "El equipo adjuntó el soporte de la afectación de todos los municipios.")
        : regla("por_confirmar", `Falta el soporte de ${faltan.join(", ")}. ${SOPORTE_OXI_R}`),
      municipios,
    };
  }

  const focalizados = municipios.filter((m) => m.veredicto === "cumple").length;
  if (focalizados === municipios.length) {
    return { regla: regla("cumple", municipios.length === 1 ? "El municipio es ZOMAC o PDET." : "Todos los municipios son ZOMAC o PDET."), municipios };
  }
  // En Convenio basta estar localizado en parte en municipios focalizados (Anexos 20 y 21, numeral 2).
  if (opcion === "convenio" && focalizados > 0) {
    return { regla: regla("cumple", "El proyecto se localiza en parte en municipios ZOMAC o PDET, como admite la opción Convenio."), municipios };
  }
  const otros = municipios.filter((m) => m.veredicto !== "cumple").map((m) => m.municipio);
  return {
    regla: regla("por_confirmar", `${otros.join(", ")} no ${otros.length === 1 ? "es" : "son"} ZOMAC ni PDET. ${SUSTENTO_NO_FOCALIZADO[opcion]}`),
    municipios,
  };
}

/**
 * Con varios departamentos cada uno se revisa por aparte y manda el más grave.
 * En Convenio basta un municipio focalizado en cualquiera, como dentro de uno solo.
 */
function reglaVariosTerritorios(proyecto: ProyectoElegibilidad): { regla: ReglaElegibilidad; municipios: MunicipioElegible[] } {
  const partes = territoriosDe(proyecto).map(({ departamento, municipios }) => ({
    departamento,
    ...reglaTerritorio({ ...proyecto, departamento, municipios, otrosTerritorios: [] }),
  }));
  const [primera] = partes;
  if (!primera || !proyecto.modalidad || !proyecto.opcion) return reglaTerritorio(proyecto);

  const municipios = partes.flatMap((p) => p.municipios.map((m) => ({ ...m, municipio: `${m.municipio} (${p.departamento})` })));
  const ubicados = partes.every((p) => p.municipios.length > 0) && municipios.every((m) => m.veredicto !== "no_cumple");
  if (proyecto.modalidad !== "oxi_reconstruccion" && proyecto.opcion === "convenio" && ubicados && municipios.some((m) => m.veredicto === "cumple")) {
    const todos = municipios.every((m) => m.veredicto === "cumple");
    const detalle = todos
      ? "Todos los municipios son ZOMAC o PDET."
      : "El proyecto se localiza en parte en municipios ZOMAC o PDET, como admite la opción Convenio.";
    return { regla: { ...primera.regla, veredicto: "cumple", detalle }, municipios };
  }
  return {
    regla: {
      ...primera.regla,
      veredicto: peorVeredicto(partes.map((p) => p.regla.veredicto)),
      detalle: partes.map((p) => `${p.departamento}: ${p.regla.detalle}`).join(" "),
    },
    municipios,
  };
}

function esFocalizado(departamento: string, municipio: string): boolean {
  const foco = focalizacion(departamento, municipio);
  return Boolean(foco && (foco.zomac || foco.pdet));
}
