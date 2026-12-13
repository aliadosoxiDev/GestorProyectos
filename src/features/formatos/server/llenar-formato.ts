import "server-only";
import type { PerfilIdea, Proyecto } from "@/db/schema";
import { rutaOriginal } from "@/features/referencia/originales";
import { documentoPorId } from "@/features/referencia/server/referencia";
import { descargarDocumento, eliminarArchivos, rutaDocumento, subirArchivo } from "@/lib/storage";
import { datosFormatos, notaFormato, type Formato, type IdFormato } from "../catalogo";
import { guardarFormatoLlenado } from "../data/guardar-formato-llenado";
import { llenarConIdea } from "./agente-llenador";
import { escribirDocx, parrafosDocx, textoParrafos } from "@/lib/documentos/docx";
import { originalesSubidos } from "./originales";
import { escribirXlsx, filtrarEscrituras, textoCuadricula } from "./xlsx";

const TIPOS_MIME = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

/** Descarga el original del formato: el que subió `pnpm referencia:subir` o, si no está en el repositorio, el que el equipo subió desde la app. */
async function original(formato: Formato) {
  const referencia = documentoPorId(formato.id);
  if (referencia) return descargarDocumento(rutaOriginal(referencia));
  const subido = formato.subido ? (await originalesSubidos()).get(formato.id as IdFormato) : undefined;
  if (!subido) throw new Error(`El formato ${formato.id} no está en la biblioteca de referencia`);
  return descargarDocumento(subido.subido.storagePath);
}

/**
 * Llena un formato con la idea aprobada y lo deja en el expediente: descarga
 * el original, Hugo decide qué escribir, se escribe sobre el original (sin
 * perder su formato), se sube y se registra. Reemplaza el documento de una
 * corrida anterior.
 */
export async function llenarFormato({
  proyecto,
  perfil,
  investigacion,
  formato,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  investigacion: string | null;
  formato: Formato;
}) {
  const bytes = await original(formato);

  let archivo: Uint8Array;
  let llenados: number;
  let pendientes: string[];
  let consumo: Awaited<ReturnType<typeof llenarConIdea>>;

  if (formato.archivo === "xlsx") {
    consumo = await llenarConIdea({ proyecto, perfil, investigacion, formato, contenido: textoCuadricula(bytes, formato.hojas) });
    if (consumo.resultado.archivo !== "xlsx") throw new Error("El llenador devolvió párrafos para un Excel");
    const { aceptadas, rechazadas } = filtrarEscrituras(bytes, formato.hojas, consumo.resultado.salida.celdas, formato.reemplazables);
    if (rechazadas.length > 0) {
      console.warn(`llenarFormato ${formato.id}: ${rechazadas.length} celdas rechazadas`, rechazadas.slice(0, 10));
    }
    archivo = await escribirXlsx(bytes, aceptadas);
    llenados = aceptadas.filter((e) => e.valor.trim()).length;
    pendientes = consumo.resultado.salida.pendientes;
  } else {
    consumo = await llenarConIdea({ proyecto, perfil, investigacion, formato, contenido: textoParrafos(await parrafosDocx(bytes)) });
    if (consumo.resultado.archivo !== "docx") throw new Error("El llenador devolvió celdas para un Word");
    const escrito = await escribirDocx(bytes, consumo.resultado.salida.parrafos);
    archivo = escrito.bytes;
    llenados = escrito.aplicados;
    pendientes = consumo.resultado.salida.pendientes;
  }

  const nota = notaFormato(formato.id as IdFormato, datosFormatos(proyecto, perfil));
  const nombre = `${formato.nombre}.${formato.archivo}`;
  const storagePath = rutaDocumento(proyecto.id, nombre);
  const mimeType = TIPOS_MIME[formato.archivo];
  await subirArchivo(storagePath, archivo, mimeType);

  const { documentoId, anterior } = await guardarFormatoLlenado({
    proyectoId: proyecto.id,
    formato: formato.id,
    documento: { nombre, storagePath, mimeType, tamanoBytes: archivo.byteLength },
    pendientes: nota ? [nota, ...pendientes] : pendientes,
    llenados,
    modelo: consumo.modelo,
    tokensEntrada: consumo.usage.entrada,
    tokensSalida: consumo.usage.salida,
  });
  if (anterior) {
    await eliminarArchivos([anterior]).catch((err: unknown) => console.error(`llenarFormato: no se pudo borrar ${anterior}:`, err));
  }
  return { documentoId, llenados, pendientes: pendientes.length };
}
