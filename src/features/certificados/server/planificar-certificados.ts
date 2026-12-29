import "server-only";
import type { CruceActivos } from "@/db/schema";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { codigosEnPdf } from "../data/codigos-en-pdf";
import { guardarPlanCertificados } from "../data/guardar-plan-certificados";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { ambitoNormalizado, esDepartamental } from "../domain/catalogo";
import { FUENTE_ALCANCE, fichaConAlcance } from "../domain/alcance-anexo";
import { textoFiltro } from "../domain/anexo";
import type { sedesEtnicas } from "../domain/consolidar";
import { construirFicha } from "../domain/ficha-maestra";
import { pendientesDelProyecto } from "../domain/pendientes";
import { completarPropuestas, propuestosValidos } from "../domain/propuestas";
import { planificarConHugo, type PlanDeHugo } from "./agente-planificador";
import type { CrucesEncontrados } from "./agente-cruces";
import { losActivos, unidadDe } from "../domain/cruce-activos";
import { lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { anexoDelExpediente } from "./anexo-excel";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** El nombre del archivo del anexo, sin caracteres que estorben en la ruta. */
const nombreAnexo = (titulo: string) => `${titulo.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Anexo A"}.xlsx`;

/** Las fuentes que no son archivos y Hugo puede citar en la ficha maestra. */
function fuentesInternas(insumos: InsumosCertificados) {
  const internas = ["Ficha del proyecto"];
  if (insumos.plan?.indicaciones) internas.push("Indicaciones del equipo");
  if (insumos.idea) internas.push("Idea aprobada");
  if (insumos.presupuesto?.presupuesto) internas.push("Presupuesto armado");
  if (insumos.cobertura.alcance.length > 0) internas.push(FUENTE_ALCANCE);
  return internas;
}

/** Hugo lee el expediente, define el anexo compartido y dice qué documentos propone. No guarda nada. */
export async function proponerPaquete(insumos: InsumosCertificados, abortSignal?: AbortSignal) {
  const hugo = await planificarConHugo({ insumos, internas: fuentesInternas(insumos), leerLibro: lectorDeLibros(insumos.documentos), abortSignal });
  return { ...hugo, huella: insumos.huellaInterna };
}

/** Lo que encontró el paso del cruce. `fallo` si no terminó: la propuesta sigue y lo avisa. */
export type CrucesDelPlan = CrucesEncontrados & { fallo?: boolean };

/** Lo que no quedó comprobado. No encontrar otra financiación no es lo mismo que no haber podido buscarla. */
export function avisosDelCruce({ fallo, sinClave }: Pick<CrucesDelPlan, "fallo" | "sinClave">, hechos: readonly Pick<CruceActivos, "fuente" | "por" | "unidad" | "activos" | "sinFila" | "dudosos">[], cuales: string): string[] {
  if (sinClave) return [`No se pudo comprobar si hay otra financiación: el anexo no trae un código ni un nombre propio para identificar ${cuales} en otros libros. Revísalo a mano antes de firmar.`];
  if (fallo) return ["No se terminó el cruce con los demás libros, así que no se comprobó si hay otra financiación. Prepara otra propuesta para repetirlo o revísalo a mano."];
  const financiacion = hechos.filter((c) => c.fuente.clase === "financiacion");
  if (financiacion.length) {
    // Por nombre, no aparecer puede ser solo que el otro libro lo escribe distinto.
    return financiacion.flatMap((c) => {
      const sinComprobar = c.sinFila + c.dudosos;
      if (c.por === "codigo" || !sinComprobar) return [];
      return [`Otra financiación: ${sinComprobar} de ${c.activos} ${c.unidad.varios} no se pudieron ubicar por su nombre en ${c.fuente.documento}. Revísalos a mano.`];
    });
  }
  return [`Ningún libro cruzado dice si ${cuales} tienen otra financiación. Eso no prueba que no la haya: confírmalo con la entidad antes de firmar.`];
}

/**
 * Deja lista la propuesta: arma el anexo con los cruces, que queda en el
 * expediente, y suma al paquete los documentos que propuso Hugo. Devuelve las
 * versiones creadas para extraer su texto.
 */
export async function guardarPropuesta(insumos: InsumosCertificados, { hugo, cruces, corrida }: { hugo: PlanDeHugo & { huella?: string }; cruces: CrucesDelPlan; corrida: Date }) {
  const { proyecto, documentos, cobertura } = insumos;
  const leerLibro = lectorDeLibros(documentos);
  const internas = fuentesInternas(insumos);

  const avisos: string[] = [];
  let hechos: CruceActivos[] = [];
  const departamental = esDepartamental(proyecto);
  const errores: string[] = [];
  let municipios = proyecto.municipios;
  let fuentesPdf: string[] = [];
  let filasAnexo: number | null = null;
  let unidad = "sedes o activos";
  let etnicas: ReturnType<typeof sedesEtnicas> = [];
  let archivo: { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number } | null = null;
  if (!hugo.anexo) {
    avisos.push(hugo.motivoSinAnexo ? `El anexo no se armó. ${hugo.motivoSinAnexo}` : "El anexo no se armó: Hugo no encontró en el expediente un libro de Excel con una fila por activo o sede.");
  } else {
    const armado = await anexoDelExpediente(hugo.anexo, leerLibro, () => codigosEnPdf(documentos), cobertura, cruces.fuentes);
    if (!armado.bytes) {
      avisos.push(armado.error);
    } else {
      filasAnexo = armado.filas;
      etnicas = armado.etnicas;
      hechos = armado.cruces;
      unidad = unidadDe(armado.columnas).varios;
      avisos.push(...avisosDelCruce(cruces, hechos, losActivos(unidadDe(armado.columnas))));
      fuentesPdf = armado.fuentes;
      errores.push(...armado.errores);
      if (armado.municipios) municipios = armado.municipios;
      else if (departamental) errores.push("Falta la columna Municipio en el anexo.");
      avisos.push(...armado.avisos);
      const nombre = nombreAnexo(hugo.anexo.titulo);
      const storagePath = rutaDocumento(proyecto.id, nombre);
      await subirArchivo(storagePath, armado.bytes, XLSX_MIME);
      archivo = { nombre, storagePath, mimeType: XLSX_MIME, tamanoBytes: armado.bytes.byteLength };
    }
  }

  const delAnexo = archivo && hugo.anexo ? [hugo.anexo.documento, ...(hugo.anexo.complemento ? [hugo.anexo.complemento.documento] : []), ...hechos.map((c) => c.fuente.documento)] : [];
  const ficha = construirFicha(fichaConAlcance(hugo.ficha, cobertura, unidad), documentos, internas, filasAnexo, delAnexo);
  avisos.push(...ficha.avisos);
  if (!archivo) errores.push("Falta el anexo de sedes o activos.");
  const propuestas = propuestosValidos(hugo.propuestos, proyecto).filter(p => p.tipo !== "alcalde");
  if (departamental) {
    for (const nombre of municipios) {
      const ambito = ambitoNormalizado(nombre, proyecto.municipios);
      if (!ambito) errores.push(`El municipio ${nombre} del anexo no figura en el proyecto.`);
      else if (!propuestas.some(p => p.tipo === "alcalde" && p.ambito === ambito)) {
        propuestas.push({ tipo: "alcalde", ambito, motivo: "El municipio tiene activos en el proyecto." });
      }
    }
  }
  const completas = completarPropuestas({ propuestas, etnicas, municipios: proyecto.municipios, tipologia: proyecto.tipologia });
  avisos.push(...completas.avisos);
  ficha.fichaMaestra.fuentes = [...new Set([...(ficha.fichaMaestra.fuentes ?? []), ...fuentesPdf])].sort();
  ficha.fichaMaestra.control = { municipios, errores, departamental };
  ficha.fichaMaestra.filtroAnexo = !archivo || !hugo.anexo ? undefined : cobertura.alcance.length > 0 ? "Las del alcance que confirmó el equipo" : textoFiltro(hugo.anexo);
  ficha.fichaMaestra.cruces = hechos;
  ficha.fichaMaestra.pendientes = pendientesDelProyecto(hugo.pendientes);
  // La de cuando Hugo leyó: si algo cambió mientras trabajaba, la propuesta nace desactualizada.
  ficha.fichaMaestra.huellaInterna = hugo.huella ?? insumos.huellaInterna;
  ficha.fichaMaestra.seleccion = { propuestas: completas.propuestas };
  return guardarPlanCertificados({
    corrida,
    fichaMaestra: ficha.fichaMaestra,
    proyectoId: proyecto.id,
    anexo: archivo ? hugo.anexo : null,
    archivo,
    resumen: hugo.resumen,
    avisos,
    modelo: hugo.modelo,
    tokensEntrada: hugo.usage.entrada + cruces.usage.entrada,
    tokensSalida: hugo.usage.salida + cruces.usage.salida,
  });
}
