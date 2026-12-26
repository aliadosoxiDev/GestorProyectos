import "server-only";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { codigosEnPdf } from "../data/codigos-en-pdf";
import { guardarPlanCertificados } from "../data/guardar-plan-certificados";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { ambitoNormalizado, esDepartamental } from "../domain/catalogo";
import type { sedesEtnicas } from "../domain/consolidar";
import { construirFicha } from "../domain/ficha-maestra";
import { completarPropuestas, propuestosValidos } from "../domain/propuestas";
import { planificarConHugo } from "./agente-planificador";
import { anexoDelExpediente, lectorDeLibros } from "./anexo-excel";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** El nombre del archivo del anexo, sin caracteres que estorben en la ruta. */
const nombreAnexo = (titulo: string) => `${titulo.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Anexo A"}.xlsx`;

/**
 * Hugo prepara el paquete: define el anexo compartido, que queda en el
 * expediente, y suma al paquete los documentos que propone. Devuelve las
 * versiones creadas para extraer su texto.
 */
export async function planificarCertificados(insumos: InsumosCertificados, { corrida, abortSignal }: { corrida: Date; abortSignal?: AbortSignal }) {
  const { proyecto, documentos, plan } = insumos;
  const leerLibro = lectorDeLibros(documentos);
  const internas = ["Ficha del proyecto"];
  if (plan?.indicaciones) internas.push("Indicaciones del equipo");
  if (insumos.idea) internas.push("Idea aprobada");
  if (insumos.presupuesto?.presupuesto) internas.push("Presupuesto armado");
  const hugo = await planificarConHugo({ insumos, internas, leerLibro, abortSignal });

  const avisos: string[] = [];
  const departamental = esDepartamental(proyecto);
  const errores: string[] = [];
  let municipios = proyecto.municipios;
  let fuentesPdf: string[] = [];
  let filasAnexo: number | null = null;
  let etnicas: ReturnType<typeof sedesEtnicas> = [];
  let archivo: { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number } | null = null;
  if (!hugo.anexo) {
    avisos.push("El anexo no se armó: Hugo no encontró en el expediente un libro de Excel con una fila por activo o sede.");
  } else {
    const armado = await anexoDelExpediente(hugo.anexo, leerLibro, () => codigosEnPdf(documentos), proyecto.municipios);
    if (!armado.bytes) {
      avisos.push(armado.error);
    } else {
      filasAnexo = armado.filas;
      etnicas = armado.etnicas;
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

  const delAnexo = archivo && hugo.anexo ? [hugo.anexo.documento, ...(hugo.anexo.complemento ? [hugo.anexo.complemento.documento] : [])] : [];
  const ficha = construirFicha(hugo.ficha, documentos, internas, filasAnexo, delAnexo);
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
  ficha.fichaMaestra.huellaInterna = insumos.huellaInterna;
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
    tokensEntrada: hugo.usage.entrada,
    tokensSalida: hugo.usage.salida,
  });
}
