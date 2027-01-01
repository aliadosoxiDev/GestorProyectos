import "server-only";
import { z } from "zod";
import type { CertificadoRedactado, TablaDeDatos } from "@/db/schema";
import { leerMemoria } from "@/features/conversaciones/data/leer-memoria";
import { documentoRegistrado, revisionCertificadosSolicitada } from "@/inngest/events";
import { inngest } from "@/inngest/client";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { guardarCertificado } from "../data/guardar-certificado";
import { obtenerInsumosCertificados } from "../data/obtener-insumos-certificados";
import { certificadosDelProyecto, tipoCertificado } from "../domain/catalogo";
import { REDACTADO_EN_CLAUDE } from "../domain/entrega";
import { errorDeNota } from "../domain/forma";
import { certificadoSinCuerpo } from "../domain/redactado";
import type { SalidaCertificado } from "../schemas";
import { REGLAS_REDACCION, seccionesPaquete, textoTipo } from "./agente-certificador";
import { lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { controlDelDocumento, DOCX_MIME } from "./redactar-certificado";

/** Lo que hace falta para escribir o recibir un documento. Falla con `PaqueteDesactualizadoError` si cambiaron las fuentes. */
async function documentoPedido({ proyectoId, id, tablas = {} }: { proyectoId: string; id: string; tablas?: Record<string, TablaDeDatos> }) {
  const insumos = await obtenerInsumosCertificados({ proyectoId, ids: [id] });
  const pedido = insumos?.pedidos.find((p) => p.id === id);
  const tipo = pedido && tipoCertificado(pedido.tipo);
  if (!insumos || !pedido || !tipo) throw new Error(`El documento ${id} no es del proyecto ${proyectoId}`);
  const control = await controlDelDocumento({ insumos, tipo, pedido, tablas, leerLibro: lectorDeLibros(insumos.documentos) });
  return { insumos, pedido, tipo, control };
}

const SIN_WORD = "sin-word";

/** Combina la fecha de la fila del certificado y la versión vigente de su Word en el expediente. */
export function versionCertificado(updatedAt: Date, versionDocumentoId: string | null): string {
  return `${updatedAt.toISOString()}|${versionDocumentoId ?? SIN_WORD}`;
}

/** Valida y separa una versión devuelta por `leerGuiaCertificado`. Null si no tiene el formato esperado. */
export function parsearVersionCertificado(version: string): { visto: Date; versionDocumentoId: string | null } | null {
  const [fecha, doc] = version.split("|");
  if (!fecha || !doc || version.split("|").length !== 2) return null;
  if (!z.iso.datetime().safeParse(fecha).success) return null;
  if (doc === SIN_WORD) return { visto: new Date(fecha), versionDocumentoId: null };
  if (!z.uuid().safeParse(doc).success) return null;
  return { visto: new Date(fecha), versionDocumentoId: doc };
}

/** Lo mismo que recibe Hugo para redactar un documento, sin lo que Claude lee con sus otras herramientas. */
export async function guiaParaClaude({ proyectoId, id }: { proyectoId: string; id: string }): Promise<string> {
  const [{ insumos, pedido, tipo, control }, memoria] = await Promise.all([documentoPedido({ proyectoId, id }), leerMemoria(proyectoId)]);
  const otros = certificadosDelProyecto(insumos.proyecto).tipos.filter((t) => t.id !== tipo.id && !t.propuesto);
  const datos = control.datos();
  return [
    `=== VERSIÓN DEL DOCUMENTO ===\nversion: ${versionCertificado(pedido.updatedAt, pedido.versionDocumentoId)}\nPasa este valor exacto en el campo \`version\` de entregarCertificado. Si el documento o su Word en el expediente cambian mientras lo redactas, la entrega se rechaza y debes releer esta guía.`,
    `=== CÓMO SE REDACTA ===\n${REGLAS_REDACCION}`,
    `=== CÓMO SE ENTREGA ===
- Lee primero el expediente (buscarEnExpediente, leerDocumentoExpediente, leerTablasExpediente) y, si la necesitas, la idea (leerIdea), el presupuesto (leerPresupuesto) y la biblioteca (buscarEnReferencia).
- armarTabla prueba una tabla y no la guarda. Ponle tú un ID (T1, T2), cítalo en tablaDeDatos y manda la misma definición en \`tablas\` al entregar.
- Entrega con entregarCertificado. El código arma las tablas y el Word, y si algo no cuadra devuelve los errores sin guardar.`,
    textoTipo(insumos, tipo, [pedido], otros),
    tipo.numerales ? `Lleva estos numerales, en este orden y con su número en el título: ${tipo.numerales.map((n, i) => `${i + 1}. ${n}`).join(", ")}.` : "",
    datos.length ? `=== DATOS CONFIRMADOS QUE LLEVA ===\n${datos.map((d) => `- ${d}`).join("\n")}` : "",
    control.deCodigo,
    ...seccionesPaquete(insumos, memoria.instrucciones),
  ].filter(Boolean).join("\n\n");
}

export type EntregaDeClaude = {
  proyectoId: string;
  id: string;
  /** `updatedAt` de la fila al leer la guía: si alguien la tocó mientras tanto, no se guarda. */
  visto: Date;
  /** Versión vigente del Word en el expediente al leer la guía (`null` si no había). */
  versionDocumentoEsperada: string | null;
  /** Quien conectó Claude: queda como autor del documento y de la versión en el expediente. */
  autor: string;
  entrega: SalidaCertificado;
  tablas: Record<string, TablaDeDatos>;
  /** Guardar aunque queden avisos: pasan a los pendientes del equipo. Un documento incompleto no se guarda nunca. */
  aceptarAvisos: boolean;
};

export type ResultadoEntrega =
  | { guardado: false; incompleto: boolean; errores: string[]; datos: string[] }
  | { guardado: true; archivo: string; pendientes: string[]; fuentesSinIdentificar: string[]; sinAviso: boolean };

/** Recibe un documento escrito en Claude: los mismos controles que a Hugo y, si pasa, el Word en el expediente. */
export async function recibirDeClaude({ proyectoId, id, visto, versionDocumentoEsperada, autor, entrega, tablas, aceptarAvisos }: EntregaDeClaude): Promise<ResultadoEntrega> {
  const { insumos, control } = await documentoPedido({ proyectoId, id, tablas });
  const contenido: CertificadoRedactado = await control.armar(entrega.certificado);
  const incompleto = [...(certificadoSinCuerpo(entrega.certificado) ? ["El documento llegó sin cuerpo."] : []), ...control.deEstructura(contenido)];
  const nota = errorDeNota(contenido.notaParaLaEntidad);
  const avisos = [...(contenido.erroresTablas ?? []), ...(await control.deForma(contenido)), ...control.deDatos(contenido), ...(nota ? [nota] : [])];
  if (incompleto.length || (avisos.length && !aceptarAvisos)) {
    return { guardado: false, incompleto: incompleto.length > 0, errores: [...incompleto, ...avisos], datos: control.datos() };
  }

  const { nombre, bytes, contenido: final, pendientes } = await control.rematar(control.corregir(contenido), entrega.pendientes);
  const nombres = new Set(insumos.documentos.map((d) => d.nombre));
  const citadas = [...new Set(entrega.fuentes)];
  const storagePath = rutaDocumento(proyectoId, nombre);
  await subirArchivo(storagePath, bytes, DOCX_MIME);
  const { versiones } = await guardarCertificado({
    proyectoId,
    id,
    visto,
    versionDocumentoEsperada,
    autor,
    documento: { nombre, storagePath, mimeType: DOCX_MIME, tamanoBytes: bytes.byteLength },
    contenido: final,
    pendientes,
    fuentes: citadas.filter((f) => nombres.has(f)),
    modelo: REDACTADO_EN_CLAUDE,
    tokensEntrada: 0,
    tokensSalida: 0,
  });

  // El Word ya quedó: si Inngest no responde, no se le dice a Claude que falló, porque lo entregaría otra vez.
  const sinAviso = await inngest
    .send([revisionCertificadosSolicitada.create({ proyectoId }), ...versiones.map((versionId) => documentoRegistrado.create({ versionId }))])
    .then(() => false, (err: unknown) => {
      console.error("certificados: quedó el Word de Claude, pero no se pudo pedir la revisión ni la extracción:", err);
      return true;
    });
  return { guardado: true, archivo: nombre, pendientes: pendientes.map((p) => p.texto), fuentesSinIdentificar: citadas.filter((f) => !nombres.has(f)), sinAviso };
}
