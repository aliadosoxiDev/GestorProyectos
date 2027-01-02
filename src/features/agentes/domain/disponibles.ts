import type { EstadoEvaluacion, EstadoFormulacion, EstadoProyecto } from "@/db/schema";
import { enEtapa, motivoProyectoCerrado } from "./fases";

/** Lo que decide qué puede hacer Hugo ahora, sin volver a la base. */
export type Situacion = {
  estado: EstadoProyecto;
  evaluacion: { estado: EstadoEvaluacion; conResultados: boolean } | null;
  /** Con el estado vigente: una corrida perdida cuenta como fallida. */
  presupuesto: { armando: boolean; armado: boolean } | null;
  /** `redactando`: hay una redacción en curso que no se ha dado por vencida. */
  formulacion: { estado: EstadoFormulacion; conDocumento: boolean; redactando: boolean } | null;
  conModelo: boolean;
  /** Por qué no se puede preparar el paquete de certificados, o null si se puede. */
  sinCertificados: string | null;
};

export type NoDisponible = { herramientas: string[]; motivo: string };

/** Las que cambian o lanzan algo: con el proyecto cerrado no queda ninguna. */
const CAMBIAN = [
  "editarCapitulo",
  "redactarDocumento",
  "proponerAprobarDocumento",
  "proponerDeclararListo",
  "corregirRequisito",
  "vaciosPresupuesto",
  "estimarCifras",
  "leerCifrasPresupuesto",
  "corregirCifras",
  "evaluarExpediente",
  "armarPresupuesto",
  "prepararCertificados",
  "proponerAprobarEvaluacion",
  "cambiarModeloMga",
  "fijarDatoModelo",
  "desglosarInsumo",
];

/**
 * Las herramientas que en este estado del proyecto solo devolverían un error,
 * agrupadas con su motivo. No se le ofrecen a Hugo: una llamada rechazada gasta
 * un paso del turno, que relee todo el contexto. El motivo va en el contexto
 * para que lo explique. Cada herramienta conserva su propia revisión, porque el
 * proyecto puede cambiar durante el turno.
 */
export function noDisponibles({ estado, evaluacion, presupuesto, formulacion, conModelo, sinCertificados }: Situacion): NoDisponible[] {
  const lista: NoDisponible[] = [];
  const agregar = (motivo: string, ...herramientas: string[]) => lista.push({ herramientas, motivo });

  if (!evaluacion?.conResultados) agregar("No hay una evaluación con resultados.", "leerRequisitos");
  if (!formulacion?.conDocumento) agregar("Todavía no hay un documento técnico redactado.", "leerCapitulo");

  const cerrado = motivoProyectoCerrado(estado);
  if (cerrado) {
    agregar(cerrado, ...CAMBIAN);
    return lista;
  }

  if (evaluacion?.estado !== "esperando_revision") {
    agregar("No hay una evaluación que espere revisión: ni se corrigen sus requisitos ni se aprueba.", "corregirRequisito", "proponerAprobarEvaluacion");
  } else if (!enEtapa("estructuracion", estado)) {
    agregar("El proyecto no está en Estructuración: la evaluación no se aprueba ahora.", "proponerAprobarEvaluacion");
  }

  const cifras = ["vaciosPresupuesto", "estimarCifras", "leerCifrasPresupuesto", "corregirCifras"];
  if (presupuesto?.armando) {
    agregar("Hugo está armando el presupuesto: hay que esperar a que termine para cambiar cifras o volver a armarlo.", ...cifras, "armarPresupuesto");
  } else if (!presupuesto?.armado) {
    agregar("Todavía no hay presupuesto: no tiene cifras que leer, estimar ni corregir. Primero hay que armarlo.", ...cifras);
  }

  if (!enEtapa("formulacion", estado)) {
    agregar(
      "El proyecto no está en Formulación: el documento técnico no se redacta ni se aprueba, y el proyecto no se declara listo.",
      "redactarDocumento",
      "proponerAprobarDocumento",
      "proponerDeclararListo",
    );
  } else {
    if (formulacion?.redactando) agregar("Hugo ya está redactando el documento técnico.", "redactarDocumento");
    if (formulacion?.estado !== "esperando_revision") agregar("No hay un documento técnico que espere revisión.", "proponerAprobarDocumento");
  }
  if (formulacion?.estado !== "esperando_revision" || !formulacion.conDocumento) {
    agregar("Los capítulos solo se cambian en un documento técnico que espera revisión.", "editarCapitulo");
  }

  if (conModelo && !presupuesto?.armado) agregar("Todavía no hay presupuesto: no hay ítems que desglosar por insumo.", "desglosarInsumo");

  if (sinCertificados) agregar(sinCertificados, "prepararCertificados");

  if (!conModelo) {
    agregar("El proyecto no tiene modelo MGA: el equipo lo arma con Armar el modelo en la carpeta MGA.", "cambiarModeloMga", "fijarDatoModelo", "desglosarInsumo");
  }
  return lista;
}

/** Lo que Hugo no puede hacer ahora, como lo lee en su contexto. Vacío si puede todo. */
export function textoNoDisponibles(lista: readonly NoDisponible[]): string {
  if (lista.length === 0) return "";
  return [
    "=== LO QUE NO PUEDES HACER AHORA ===",
    "Por el estado del proyecto, en este turno no tienes estas herramientas aunque tus instrucciones las nombren. Si el equipo pide algo de esto, explica el motivo sin nombrar la herramienta y ofrece el paso que lo resuelve.",
    ...lista.map((n) => `- ${n.motivo} (${n.herramientas.join(", ")})`),
  ].join("\n");
}
