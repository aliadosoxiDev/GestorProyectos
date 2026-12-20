import "server-only";
import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";
import type { DocumentoExpedienteConMetadatos, DocumentoExpedienteConTexto } from "@/db/expediente";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { enParalelo } from "@/lib/en-paralelo";
import { esHojaDeCalculo } from "@/lib/hojas-calculo";
import { obtenerInsumos } from "../data/obtener-insumos";
import { textosLote } from "../data/textos-lote";
import { MAX_LIBRO_COMPLETO } from "../domain/libro-compacto";

/** El expediente cambió a mitad de la evaluación: reintentar no lo arregla. */
export class ExpedienteCambiadoError extends Error {
  constructor() {
    super("El expediente o los requisitos cambiaron durante la lectura por lotes. Vuelve a evaluar para usar las versiones vigentes.");
    this.name = "ExpedienteCambiadoError";
  }
}

const comprimir = promisify(gzip);
const descomprimir = promisify(gunzip);

// Los pasos de Inngest pueden caer en procesos distintos. Cada proceso reutiliza
// solo textos cuya versión y huella acaba de confirmar en el proyecto vigente.
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_DOCUMENTOS = 4096;
const cache = new Map<string, Buffer>();
let bytes = 0;

async function recordar(clave: string, texto: string) {
  if (texto.length < 4096 || cache.has(clave)) return;
  const datos = await comprimir(texto, { level: 1 }).catch(() => null);
  if (!datos || datos.length > MAX_BYTES || cache.has(clave)) return;
  for (const [id, anterior] of cache) {
    if (cache.size < MAX_DOCUMENTOS && bytes + datos.length <= MAX_BYTES) break;
    cache.delete(id);
    bytes -= anterior.length;
  }
  cache.set(clave, datos);
  bytes += datos.length;
}

function claveTexto(proyectoId: string, versionId: string, huella: string) {
  return `${proyectoId}:${versionId}:${huella}`;
}

async function textoEnMemoria(proyectoId: string, versionId: string, huella: string | null) {
  const datos = huella && cache.get(claveTexto(proyectoId, versionId, huella));
  return datos ? descomprimir(datos).then((b) => b.toString("utf8"), () => null) : null;
}

function requiereLectura(doc: DocumentoExpedienteConMetadatos, paraPlan: boolean) {
  const t = doc.texto;
  if (!t) return false;
  if (!paraPlan || !t.huella || t.longitudUtf16 == null) return true;
  return t.longitudUtf16 > MAX_LIBRO_COMPLETO && esHojaDeCalculo(doc.mimeType, doc.nombre);
}

/** Al planear, los textos omitidos conservan su huella y su longitud exacta.
 * Para el dictamen se recuperan íntegros, antes de aplicar la selección habitual. */
export async function insumosConTextos(proyectoId: string, paraPlan = false) {
  const insumos = await obtenerInsumos(proyectoId, paraPlan);
  if (!insumos) return null;
  const necesarios = insumos.documentos.filter((d) => requiereLectura(d, paraPlan));
  const filas = await textosVigentes(proyectoId, necesarios.map(({ versionId, nombre, mimeType, texto }) => ({
    versionId, nombre, mimeType, huella: texto?.huella ?? null,
  })));
  const textos = new Map(filas.map((d) => [d.versionId, d.texto]));
  if (necesarios.some((d) => !textos.has(d.versionId))) {
    throw new ExpedienteCambiadoError();
  }
  const documentos: DocumentoExpedienteConTexto[] = insumos.documentos.map((d) => ({
    ...d, texto: d.texto && { ...d.texto, texto: textos.get(d.versionId) ?? null },
  }));
  return { ...insumos, documentos };
}

type Pedido = { versionId: string; nombre?: string; mimeType?: string; huella: string | null };

/** El pedido sale de los metadatos o tramos recién consultados. Si falta una
 * huella se lee de Postgres. Se limita la compresión simultánea de libros grandes. */
export async function textosVigentes(proyectoId: string, pedidos: Pedido[]) {
  const filas: Awaited<ReturnType<typeof textosLote>> = [];
  const faltan = new Map<string, string | null>();
  await enParalelo(pedidos, 4, async ({ versionId, huella, nombre, mimeType }) => {
    const texto = await textoEnMemoria(proyectoId, versionId, huella);
    if (texto !== null && nombre !== undefined && mimeType !== undefined) filas.push({ versionId, nombre, mimeType, texto });
    else faltan.set(versionId, huella);
  });
  if (faltan.size) {
    const leidas = await textosLote(proyectoId, [...faltan.keys()]);
    await enParalelo(leidas, 4, async ({ versionId, texto }) => {
      const huella = faltan.get(versionId);
      if (!huella) return;
      if (texto === null || huellaTexto(texto) !== huella) {
        throw new ExpedienteCambiadoError();
      }
      await recordar(claveTexto(proyectoId, versionId, huella), texto);
    });
    filas.push(...leidas);
  }
  return filas;
}
