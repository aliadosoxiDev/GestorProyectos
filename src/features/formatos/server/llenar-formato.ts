import "server-only";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import { descargarOriginal } from "@/features/referencia/server/descarga-original";
import { buscarDocumento } from "@/features/referencia/server/indice";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { municipiosDeMas } from "@/features/alcance/domain/confirmado";
import { obtenerFuentesModelo } from "@/features/mga/data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { datosFormatos, notaFormato, type Formato, type IdFormato } from "../domain/catalogo";
import { celdasDelModelo, sobrantesDelModelo } from "../domain/plantilla-mga";
import { guardarFormatoLlenado } from "../data/guardar-formato-llenado";
import { llenarConIdea } from "./agente-llenador";
import { escribirDocx, parrafosDocx, textoParrafos } from "@/lib/documentos/docx";
import { originalesSubidos } from "./originales";
import { escribirXlsx } from "@/lib/documentos/escribir-xlsx";
import { filtrarEscrituras, hojasFaltantes, textoCuadricula } from "./xlsx";

const TIPOS_MIME = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

/**
 * Descarga el original vigente del formato: el de la biblioteca con su id (los
 * de la ART se sincronizan con su página oficial) o, en los que lleva
 * `subido`, el que el equipo subió desde la app.
 */
async function original(formato: Formato) {
  const doc = formato.subido ? (await originalesSubidos()).get(formato.id as IdFormato) : await buscarDocumento(formato.id);
  if (!doc) throw new Error(`El formato ${formato.id} no está en la biblioteca de referencia`);
  return descargarOriginal(doc);
}

/**
 * Llena un formato con la idea aprobada y el alcance confirmado y lo deja en el expediente: descarga
 * el original, Hugo decide qué escribir, se escribe sobre el original (sin
 * perder su formato), se sube y se registra. Reemplaza el documento de una
 * corrida anterior.
 */
export async function llenarFormato({
  proyecto,
  perfil,
  investigacion,
  formato,
  corrida,
  abortSignal,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  investigacion: string | null;
  formato: Formato;
  corrida: Date;
  abortSignal?: AbortSignal;
}) {
  const [bytes, alcance] = await Promise.all([original(formato), obtenerAlcanceConfirmado(proyecto.id)]);

  let archivo: Uint8Array;
  let llenados: number;
  let escrito: string[];
  let pendientes: string[];
  let consumo: Awaited<ReturnType<typeof llenarConIdea>>;

  if (formato.archivo === "xlsx") {
    const faltan = hojasFaltantes(bytes, formato.hojas);
    if (faltan.length > 0) {
      throw new Error(
        `La versión vigente del formato ${formato.nombre} no tiene las hojas ${faltan.join(", ")}: la ART pudo cambiar el formato. Revisa su configuración antes de llenarlo.`,
      );
    }
    consumo = await llenarConIdea({ abortSignal, proyecto, perfil, investigacion, alcance, formato, contenido: textoCuadricula(bytes, formato.hojas) });
    if (consumo.resultado.archivo !== "xlsx") throw new Error("El llenador devolvió párrafos para un Excel");
    // En la plantilla MGA, lo que tiene el modelo va después y pisa lo del llenador: el modelo manda.
    // Se lee al terminar Hugo, porque el modelo se arma al aprobar la idea, a la vez que empieza el llenado.
    const esMga = formato.id === "plantilla-requerimientos-mga";
    const modelo = esMga ? (await obtenerModeloMga(proyecto.id))?.modelo : undefined;
    const presupuesto = modelo ? (await obtenerFuentesModelo(proyecto.id))?.presupuesto?.presupuesto : null;
    const costos = modelo && presupuesto ? costosDeCadena(modelo, presupuesto) : null;
    const escrituras = [...consumo.resultado.salida.celdas, ...(modelo ? celdasDelModelo(modelo, costos) : [])];
    const { aceptadas, rechazadas } = filtrarEscrituras(bytes, formato.hojas, escrituras, formato.reemplazables);
    if (rechazadas.length > 0) {
      console.warn(`llenarFormato ${formato.id}: ${rechazadas.length} celdas rechazadas`, rechazadas.slice(0, 10));
    }
    archivo = await escribirXlsx(bytes, aceptadas);
    escrito = aceptadas.map((e) => e.valor);
    llenados = aceptadas.filter((e) => e.valor.trim()).length;
    pendientes = [...consumo.resultado.salida.pendientes, ...(modelo ? sobrantesDelModelo(modelo, costos) : [])];
  } else {
    // La carta lleva el valor y el plazo del presupuesto de Estructuración, no los que estimó la idea.
    const fila = formato.entregable === "carta" ? await obtenerPresupuesto(proyecto.id) : null;
    const presupuesto = fila?.presupuesto
      ? textoPresupuesto({ presupuesto: fila.presupuesto, cronograma: fila.cronograma, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia })
      : null;
    consumo = await llenarConIdea({ abortSignal, proyecto, perfil, investigacion, alcance, presupuesto, formato, contenido: textoParrafos(await parrafosDocx(bytes)) });
    if (consumo.resultado.archivo !== "docx") throw new Error("El llenador devolvió celdas para un Word");
    const word = await escribirDocx(bytes, consumo.resultado.salida.parrafos);
    archivo = word.bytes;
    escrito = consumo.resultado.salida.parrafos.map((p) => p.texto);
    llenados = word.aplicados;
    pendientes = consumo.resultado.salida.pendientes;
  }

  // El modelo recibe el alcance y aun así puede copiar un municipio viejo de la idea: el código lo mira en lo que escribió.
  const deMas = alcance ? municipiosDeMas(escrito, alcance) : [];
  if (deMas.length > 0) pendientes = [`Revisar por qué nombra ${deMas.join(", ")}, que ${deMas.length === 1 ? "salió" : "salieron"} del alcance`, ...pendientes];

  const nota = notaFormato(formato.id as IdFormato, datosFormatos(proyecto, perfil));
  const nombre = `${formato.nombre}.${formato.archivo}`;
  const storagePath = rutaDocumento(proyecto.id, nombre);
  const mimeType = TIPOS_MIME[formato.archivo];
  await subirArchivo(storagePath, archivo, mimeType);

  const { documentoId, versionId } = await guardarFormatoLlenado({
    proyectoId: proyecto.id,
    formato: formato.id,
    corrida,
    documento: { nombre, storagePath, mimeType, tamanoBytes: archivo.byteLength },
    pendientes: nota ? [nota, ...pendientes] : pendientes,
    llenados,
    modelo: consumo.modelo,
    tokensEntrada: consumo.usage.entrada,
    tokensSalida: consumo.usage.salida,
  });
  return { documentoId, versionId, llenados, pendientes: pendientes.length };
}
