import type { FichaMaestra } from "@/db/schema";
import type { SalidaPlan } from "../schemas";

export const camposMaestros = ["Nombre del proyecto", "ID MGA", "Entidad", "Municipios", "Beneficiarios", "Activos afectados", "Presupuesto", "Decretos", "Soportes"] as const;

/** Campos que son una lista: varios decretos o soportes no son un desacuerdo. */
const CAMPOS_LISTA: ReadonlySet<string> = new Set(["Decretos", "Soportes"]);

/**
 * El nombre sin lo que Hugo aclara de él. "Mobiliario para 12 municipios. Nombre
 * tentativo: no hay nombre oficial" se copiaba completo en todos los documentos.
 */
function sinAclaracion(nombre: string) {
  const corto = nombre.replace(/[\s.,:(\[\u003b–—-]+(?:es (?:el|un) )?(?:nombre (?:tentativo|provisional|preliminar|por confirmar)|(?:sin|no hay|no tiene) nombre oficial)\b[\s\S]*$/i, "").trim();
  return corto || nombre;
}

/** El ID MGA es un número: sin él, el formulario no lo acepta. "1897046 (código BPIN 1897046)" queda en 1897046. */
function valorDelCampo(campo: string, valor: string) {
  if (campo === "Nombre del proyecto") return sinAclaracion(valor);
  if (campo !== "ID MGA") return valor;
  const numeros = new Set(valor.match(/\d{5,20}/g));
  return numeros.size === 1 ? [...numeros][0] : valor;
}

type Documento = { nombre: string; versionId: string };

/** Un texto todo entre corchetes ("[ID MGA, por confirmar]") dice que falta el dato: no es un valor. */
const tieneValor = (valor: string) => valor.trim() !== "" && !/^\[[^\]]*\]$/.test(valor.trim());

/** Pone en la ficha un dato que confirmó el equipo. Si ya estaba con ese valor, conserva su fuente. Vacío: lo quita. */
export function conDatoDelEquipo(datos: FichaMaestra["datos"], campo: "Nombre del proyecto" | "ID MGA", valor: string, ubicacion: string): FichaMaestra["datos"] {
  const demas = datos.filter((d) => d.campo !== campo);
  if (!valor) return demas;
  return [...demas, datos.find((d) => d.campo === campo && d.valor === valor) ?? { campo, valor, fuente: "Equipo del proyecto", ubicacion, versionId: null }];
}

/**
 * El ID MGA que ya tiene la ficha del proyecto vale para el paquete si Hugo no
 * entregó uno con fuente. Se aplica al leer, así que vale también para las
 * propuestas de antes.
 */
export function conIdDelProyecto(ficha: FichaMaestra, idMga: string | null): FichaMaestra {
  const id = idMga?.trim() ?? "";
  if (!/^\d{1,20}$/.test(id) || ficha.datos.some((d) => d.campo === "ID MGA")) return ficha;
  return { ...ficha, datos: [...ficha.datos, { campo: "ID MGA", valor: id, fuente: "Ficha del proyecto", ubicacion: "ID MGA", versionId: null }] };
}

/** Si el equipo confirmó el paquete sin el ID MGA: los documentos lo llevan por llenar. */
export const faltaIdMga = (ficha: FichaMaestra | null | undefined) => !!ficha?.seleccion?.aprobadas && !ficha.datos.some((d) => d.campo === "ID MGA");

/** Los campos comunes que la ficha no trae con una fuente comprobada. */
export const camposFaltantes = (datos: readonly { campo: string }[]) => camposMaestros.filter((c) => !datos.some((d) => d.campo === c));

/**
 * Une la ficha con la que Hugo entregó cuando se le pidió lo que faltaba. Lo
 * que ya estaba sustentado se queda: la segunda entrega solo llena los campos
 * que no pasaron la revisión.
 */
export function completarFicha(primera: SalidaPlan["ficha"], segunda: SalidaPlan["ficha"], faltan: readonly string[]): SalidaPlan["ficha"] {
  return camposMaestros.flatMap((campo) => {
    const nuevos = faltan.includes(campo) ? segunda.filter((d) => d.campo === campo && tieneValor(d.valor)) : [];
    return nuevos.length > 0 ? nuevos : primera.filter((d) => d.campo === campo);
  });
}

/** Solo se comparten valores con una fuente identificable. Los desacuerdos los resuelve el equipo. */
export function construirFicha(
  propuesta: SalidaPlan["ficha"],
  documentos: readonly Documento[],
  internas: readonly string[],
  filasAnexo: number | null,
  delAnexo: readonly string[] = [],
) {
  const avisos: string[] = [];
  const fichaMaestra: FichaMaestra = { datos: [], filasAnexo, versiones: documentos.map(d => d.versionId).sort(), fuentes: [] };
  for (const campo of camposMaestros) {
    const candidatos = propuesta.filter(d => d.campo === campo && tieneValor(d.valor) && d.ubicacion.trim());
    if (candidatos.length === 0 || (candidatos.length > 1 && !CAMPOS_LISTA.has(campo))) {
      avisos.push(candidatos.length ? `Hay varios valores para ${campo}. Confirma cuál corresponde.` : `Falta sustentar el dato de la ficha maestra “${campo}”.`);
      continue;
    }
    for (const dato of candidatos) {
      // "Ficha del proyecto; Documento.docx" junta dos fuentes: vale la primera que se pueda comprobar.
      const existe = (f: string) => internas.includes(f) || documentos.filter(d => d.nombre === f).length === 1;
      const citada = dato.fuente.trim();
      const fuente = existe(citada) ? citada : (citada.split(/\s*\u003b\s*/).find(existe) ?? citada);
      const archivos = documentos.filter(d => d.nombre === fuente);
      if (!internas.includes(fuente) && archivos.length !== 1) {
        avisos.push(`Revisa la fuente de ${campo}. No se pudo identificar “${fuente}” en el expediente.`);
        continue;
      }
      fichaMaestra.datos.push({ ...dato, valor: valorDelCampo(campo, dato.valor), fuente, versionId: archivos[0]?.versionId ?? null });
    }
  }
  // Los libros de donde se copió el anexo también sostienen el paquete.
  const delPaquete = [...fichaMaestra.datos.flatMap(d => (d.versionId ? [d.versionId] : [])), ...documentos.filter(d => delAnexo.includes(d.nombre)).map(d => d.versionId)];
  fichaMaestra.fuentes = [...new Set(delPaquete)].sort();
  return { fichaMaestra, avisos };
}

/**
 * Si la ficha y el anexo siguen valiendo con el expediente de hoy. Solo los
 * invalida que cambie o se quite una de sus fuentes, o el anexo. Lo demás que
 * se suba o cambie se cuenta en `cambios`: Hugo lo lee al rehacer un
 * documento, pero no toca la ficha. Un plan anterior a `fuentes` exige que
 * sigan todas las versiones que había al planificar.
 */
export function vigenciaFicha(ficha: FichaMaestra, versiones: readonly string[], versionAnexo: string | null) {
  const actuales = new Set(versiones);
  const anteriores = new Set(ficha.versiones);
  const fuentes = ficha.fuentes ?? ficha.versiones;
  return {
    desactualizado: fuentes.some(v => !actuales.has(v)) || (ficha.versionAnexo ?? null) !== versionAnexo,
    cambios: versiones.filter(v => !anteriores.has(v)).length,
  };
}

/** Una fuente de la ficha o el anexo cambió después de planificar: reintentar no lo arregla. */
export class PaqueteDesactualizadoError extends Error {
  constructor() {
    super("Cambiaron los datos o las fuentes del proyecto. Prepara otra propuesta.");
    this.name = "PaqueteDesactualizadoError";
  }
}
