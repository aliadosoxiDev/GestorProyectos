import "server-only";
import type { CertificadoRedactado, FuenteAnexo, NumeralCertificado } from "@/db/schema";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { guardarCertificado } from "../data/guardar-certificado";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { certificadosDelProyecto, nombreCertificado, type TipoCertificado } from "../domain/catalogo";
import { escribirCertificado, leerParaCertificado, type LecturaCertificado, type Pedido } from "./agente-certificador";
import { armadorDeTablas, lectorDeLibros, tablaDelAnexo } from "./anexo-excel";
import { notaDeRestricciones, ponerTablasFijas, sedesConRestriccion, tablasDeMas, tablasFijas, textoFijas } from "../domain/tablas-fijas";
import { campoIdentidad, pendientesDelWord } from "../domain/revision";
import { alMunicipioDelDocumento, sinNombres } from "../domain/tablas";
import { corregirDocumento, datosConfirmados, erroresDelDocumento, especificacionSedes, type SedesDeReferencia } from "../domain/autocorreccion";
import { erroresDeEstructura, poblacionSinLlenar } from "../domain/estructura";
import { cifrasPorMunicipio, codigosAjenos, conNumeros, erroresDeForma, limpiarForma, municipiosDelAnexo } from "../domain/forma";
import { citadaEn, citasDeNormas, erroresDeNormas, patronDeCita } from "../domain/normas";
import { normasConFuente } from "../data/normas-con-fuente";
import { docxCertificado } from "./docx-certificado";
import { logosDelEstructurador } from "./logos";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Pie de página del certificado: el proyecto por su código MGA si Hugo lo encontró. */
function pieDePagina(ficha: { dato: string; detalle: string }[], nombreProyecto: string) {
  const id = ficha.find((f) => campoIdentidad(f.dato) === "ID MGA" && !/^\[/.test(f.detalle.trim()))?.detalle.trim();
  return id ? `Proyecto ID MGA ${id}` : nombreProyecto.slice(0, 120);
}

/** Los documentos cuya nota lista las sedes no habitables o de uso restringido. */
const CON_RESTRICCIONES: ReadonlySet<string> = new Set(["planeacion", "alcalde"]);

/** Las tablas y la lista de sedes que el código saca del anexo para un documento. */
async function delAnexo(insumos: InsumosCertificados, tipo: TipoCertificado, ambito: string, leerLibro: ReturnType<typeof lectorDeLibros>) {
  const anexo = insumos.plan?.anexo ? await tablaDelAnexo(insumos.plan.anexo, leerLibro, insumos.proyecto.municipios) : null;
  if (!anexo || "error" in anexo) return { fijas: [], restricciones: null };
  return { fijas: tablasFijas(tipo.id, anexo), restricciones: CON_RESTRICCIONES.has(tipo.id) ? sedesConRestriccion(anexo, tipo.alcance === "municipio" ? ambito : "") : null };
}

/** Hugo lee una vez el expediente para todos los documentos de un tipo que se piden. */
export async function leerTipoCertificado({ insumos, tipo, abortSignal }: { insumos: InsumosCertificados; tipo: TipoCertificado; abortSignal?: AbortSignal }) {
  const otros = certificadosDelProyecto(insumos.proyecto).tipos.filter((t) => t.id !== tipo.id && !t.propuesto);
  const pedidos: Pedido[] = insumos.pedidos.map((p) => ({ ambito: p.ambito, motivo: p.motivo, indicaciones: p.indicaciones }));
  const leerLibro = lectorDeLibros(insumos.documentos);
  // La lista de sedes de un alcalde cambia con el municipio: va al pedir cada documento, no en la lectura común.
  const { fijas } = await delAnexo(insumos, tipo, "", leerLibro);
  return leerParaCertificado({ insumos, tipo, pedidos, otros, leerLibro, fijas: textoFijas(fijas, null), abortSignal });
}

/**
 * Cambia cada tabla que Hugo citó por su ID por las filas que arma el código
 * para el ámbito del documento. Lo que no se pudo armar va a lo que falta.
 */
async function conTablas(numerales: readonly NumeralCertificado[], armar: ReturnType<typeof armadorDeTablas>, lectura: LecturaCertificado, ambito: string, municipal: boolean, pendientes: string[]) {
  const ids = Object.keys(lectura.tablas);
  return Promise.all(
    numerales.map(async (n) => {
      if (!n.tablaDeDatos) return n;
      const spec = lectura.tablas[n.tablaDeDatos];
      if (!spec) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: Hugo citó ${n.tablaDeDatos}, que no existe.${ids.length ? ` Las que hay son ${ids.join(", ")}.` : ""}`);
        return n;
      }
      const tabla = await armar(municipal ? alMunicipioDelDocumento(spec) : spec, ambito);
      if ("error" in tabla) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: ${tabla.error}`);
        return n;
      }
      if (sinNombres(tabla)) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" se quitó: solo trae cifras y no dice de qué es cada fila.`);
        return { ...n, tablaDeDatos: null };
      }
      if (tabla.filasDeDatos === 0) pendientes.push(`La tabla de "${n.titulo || "un numeral"}" quedó sin filas para ${ambito || "el proyecto"}.`);
      return { ...n, tabla: { columnas: tabla.columnas, filas: tabla.filas } };
    }),
  );
}

/** Las sedes del anexo que le tocan al documento, armadas por el código. Null si no se pueden armar. */
async function sedesDeReferencia(armar: ReturnType<typeof armadorDeTablas>, anexo: FuenteAnexo | null, alcance: TipoCertificado["alcance"], ambito: string): Promise<SedesDeReferencia | null> {
  if (!anexo) return null;
  const titulos = [...anexo.columnas, ...(anexo.complemento?.columnas ?? [])].map((c) => c.titulo);
  const spec = especificacionSedes(titulos, alcance);
  if (!spec) return null;
  const tabla = await armar(spec, ambito);
  return "error" in tabla ? null : { columnas: tabla.columnas, filas: tabla.filas };
}

type PorEscribir = { insumos: InsumosCertificados; tipo: TipoCertificado; id: string; lectura: LecturaCertificado; abortSignal?: AbortSignal };

/** Hugo escribe un documento del tipo con lo que leyó y el código arma sus tablas y el Word. No guarda nada. */
export async function componerCertificado({ insumos, tipo, id, lectura, abortSignal }: PorEscribir) {
  const { proyecto, documentos } = insumos;
  const pedido = insumos.pedidos.find((p) => p.id === id);
  if (!pedido) throw new Error(`El documento ${id} no es del proyecto`);
  const leerLibro = lectorDeLibros(documentos);
  const armar = armadorDeTablas(leerLibro, insumos.plan?.anexo ?? null, proyecto.municipios);
  const municipal = tipo.alcance === "municipio" && !!pedido.ambito;
  const { fijas, restricciones } = await delAnexo(insumos, tipo, pedido.ambito, leerLibro);
  const deCodigo = textoFijas(fijas, restricciones);
  const conTablasDe = async (certificado: CertificadoRedactado): Promise<CertificadoRedactado> => {
    const erroresTablas: string[] = [];
    return limpiarForma({
      ...certificado,
      numerales: await conTablas(ponerTablasFijas(tipo.numerales ? conNumeros(certificado.numerales) : certificado.numerales, fijas), armar, lectura, pedido.ambito, municipal, erroresTablas),
      despuesDeFirma: await conTablas(certificado.despuesDeFirma ?? [], armar, lectura, pedido.ambito, municipal, erroresTablas),
      tablas: lectura.tablas,
      erroresTablas,
    }, proyecto.municipios);
  };

  let hugo = await escribirCertificado({ abortSignal, insumos, tipo, pedido, lectura, leerLibro, fijas: deCodigo });
  let contenido = await conTablasDe(hugo.certificado);

  // El control corre aquí, antes del Word: Hugo corrige una vez lo que falló y el código remata lo confirmado.
  const ficha = insumos.plan?.fichaMaestra ?? null;
  const sedes = await sedesDeReferencia(armar, insumos.plan?.anexo ?? null, tipo.alcance, pedido.ambito);
  const delProyecto = await sedesDeReferencia(armar, insumos.plan?.anexo ?? null, "proyecto", "");
  const territorio = delProyecto ? municipiosDelAnexo(delProyecto) : new Map();
  const municipios = sedes ? municipiosDelAnexo(sedes) : new Map();
  const documento = ficha ? { ficha, tipo, ambito: pedido.ambito, sedes } : null;
  // La forma, las cifras por municipio y las normas citadas se revisan con cualquier modelo y aunque el paquete no tenga ficha maestra.
  // Una norma citada tiene que estar en la biblioteca, el expediente, la guía del tipo o las indicaciones: si no, el modelo la inventó.
  const conocidos = [JSON.stringify(tipo), insumos.plan?.indicaciones ?? "", pedido.indicaciones ?? ""];
  const versionIds = documentos.map((d) => d.versionId);
  const normasSinFuente = async (c: CertificadoRedactado) => {
    const citas = citasDeNormas(c);
    const porRevisar = citas.filter((cita) => !citadaEn(cita, conocidos));
    try {
      return erroresDeNormas(porRevisar, await normasConFuente({ patrones: porRevisar.map(patronDeCita), versionIds }));
    } catch (err) {
      console.error("certificados: no se pudieron revisar las normas citadas:", err);
      return [];
    }
  };
  const deForma = async (c: CertificadoRedactado) => [...erroresDeForma(c), ...tablasDeMas(c.numerales, fijas), ...(tipo.id === "etnico" ? poblacionSinLlenar(c) : []), ...cifrasPorMunicipio(c, municipios), ...codigosAjenos(c, territorio), ...(await normasSinFuente(c))];
  const estructura = erroresDeEstructura(contenido, tipo);
  const errores = [...estructura, ...(await deForma(contenido)), ...(documento ? erroresDelDocumento({ ...documento, nombre: nombreCertificado(tipo, pedido.ambito), contenido }) : [])];
  if (errores.length) {
    try {
      const anterior = { certificado: hugo.certificado, pendientes: hugo.pendientes, fuentes: hugo.fuentes };
      const datos = documento ? datosConfirmados(documento) : [];
      const corregido = await escribirCertificado({ abortSignal, insumos, tipo, pedido, lectura, leerLibro, fijas: deCodigo, correccion: { anterior, errores, datos } });
      const nuevo = await conTablasDe(corregido.certificado);
      const usage = { entrada: hugo.usage.entrada + corregido.usage.entrada, salida: hugo.usage.salida + corregido.usage.salida };
      // Una corrección que pierde numerales no reemplaza a una entrega completa.
      if (estructura.length || !erroresDeEstructura(nuevo, tipo).length) {
        hugo = { ...corregido, usage };
        contenido = nuevo;
      } else hugo = { ...hugo, usage };
    } catch (err) {
      abortSignal?.throwIfAborted();
      console.error("certificados: Hugo no pudo corregir el documento, se guarda la primera entrega:", err);
    }
  }
  // Un documento incompleto no se guarda como listo: el paso se reintenta y, si sigue igual, queda fallido con el motivo.
  const incompleto = erroresDeEstructura(contenido, tipo);
  if (incompleto.length) throw new Error(`Hugo entregó el documento incompleto. ${incompleto.join(" ")}`);
  if (documento) contenido = corregirDocumento({ ...documento, contenido });
  // Lo que siguió mal después de corregir queda a la vista del equipo.
  const sinCorregir = await deForma(contenido);
  const erroresTablas = contenido.erroresTablas ?? [];
  if (restricciones) contenido = { ...contenido, notaParaLaEntidad: `${contenido.notaParaLaEntidad.trim()}\n${notaDeRestricciones(restricciones)}`.trim() };

  const estructurador = tipo.firma === "estructurador";
  const pendientes = [...hugo.pendientes, ...erroresTablas, ...sinCorregir, ...pendientesDelWord(contenido, !estructurador)];
  // Una cotización la firma quien estructura el proyecto: lleva sus logos, no el membrete de la entidad.
  const logos = estructurador ? await logosDelEstructurador(documentos, pendientes) : [];
  const bytes = await docxCertificado(contenido, pieDePagina(contenido.ficha, proyecto.nombre), { revision: !estructurador, logos });
  return { nombre: `${nombreCertificado(tipo, pedido.ambito)}.docx`, bytes, contenido, pendientes, hugo };
}

/** Compone el documento y lo deja en el expediente. Devuelve la versión creada para extraer su texto. */
export async function escribirYGuardarCertificado({ corrida, ...porEscribir }: PorEscribir & { corrida: Date }) {
  const { insumos, id, lectura } = porEscribir;
  const { proyecto } = insumos;
  const { nombre, bytes, contenido, pendientes, hugo } = await componerCertificado(porEscribir);
  const storagePath = rutaDocumento(proyecto.id, nombre);
  await subirArchivo(storagePath, bytes, DOCX_MIME);

  return guardarCertificado({
    proyectoId: proyecto.id,
    id,
    corrida,
    documento: { nombre, storagePath, mimeType: DOCX_MIME, tamanoBytes: bytes.byteLength },
    contenido,
    pendientes,
    fuentes: hugo.fuentes,
    modelo: hugo.modelo,
    // La lectura sirvió para todos los documentos del tipo: cada uno carga su parte.
    tokensEntrada: hugo.usage.entrada + Math.round(lectura.usage.entrada / Math.max(insumos.pedidos.length, 1)),
    tokensSalida: hugo.usage.salida + Math.round(lectura.usage.salida / Math.max(insumos.pedidos.length, 1)),
  });
}
