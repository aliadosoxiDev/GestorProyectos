import "server-only";
import type { CertificadoRedactado, FuenteAnexo, NumeralCertificado } from "@/db/schema";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { guardarCertificado } from "../data/guardar-certificado";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { certificadosDelProyecto, nombreCertificado, type TipoCertificado } from "../domain/catalogo";
import type { SalidaCertificado } from "../schemas";
import { escribirCertificado, leerParaCertificado, reescribirNota, type Correccion, type LecturaCertificado } from "./agente-certificador";
import type { Pedido } from "../domain/pedidos";
import { pendientesDelDocumento } from "../domain/pendientes";
import { certificaFinanciacion, esDeOtrasFuentes, niegaOtrasFuentes, notaDeOtrasFuentes, otrasFuentes, pendienteDeOtrasFuentes, ponerOtrasFuentes, textoCruces, textoOtrasFuentes } from "../domain/cruce-activos";
import { lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { armadorDeTablas, cruzarFuentes, tablaDelAnexo } from "./anexo-excel";
import { sinTablaDePrecios, tablaDePrecios, TEXTO_SIN_PRESUPUESTO, valoresPorLlenar } from "../domain/precios";
import { fijasSinPoner, notaDeRestricciones, ponerTablasFijas, sedesConRestriccion, tablasDeMas, tablasFijas, textoFijas } from "../domain/tablas-fijas";
import { campoIdentidad, pendientesDelWord } from "../domain/revision";
import { tieneCuadroDeCotizacion } from "../domain/libro-cotizacion";
import { alMunicipioDelDocumento, sinMunicipioDelAmbito, sinNombres, tablaSinRecortar } from "../domain/tablas";
import { corregirDocumento, datosConfirmados, erroresDelDocumento, especificacionSedes, type SedesDeReferencia } from "../domain/autocorreccion";
import { erroresDeEstructura, poblacionSinLlenar, sinConfirmar } from "../domain/estructura";
import { cifrasPorMunicipio, codigosAjenos, codigosDesconocidos, conNumeros, errorDeNota, erroresDeForma, limpiarForma, municipiosDelAnexo, seccionesEnSuLugar } from "../domain/forma";
import { citadaEn, citasDeNormas, erroresDeNormas, patronDeCita } from "../domain/normas";
import { normasConFuente } from "../data/normas-con-fuente";
import { docxCertificado } from "./docx-certificado";
import { logosDelEstructurador } from "./logos";

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Pie de página del certificado: el proyecto por su código MGA si Hugo lo encontró. */
function pieDePagina(ficha: { dato: string; detalle: string }[], nombreProyecto: string) {
  const id = ficha.find((f) => campoIdentidad(f.dato) === "ID MGA" && !/^\[/.test(f.detalle.trim()))?.detalle.trim();
  return id ? `Proyecto ID MGA ${id}` : nombreProyecto.slice(0, 120);
}

/** Los documentos con cantidades y valores que salen del presupuesto. */
const CON_PRESUPUESTO: ReadonlySet<string> = new Set(["precios", "cotizacion"]);

const PRESUPUESTO_ATRASADO = "El presupuesto se armó antes del último cambio de alcance. Confirma que sus cantidades y valores siguen vigentes antes de firmar o enviar.";

/** Los documentos cuya nota lista las sedes no habitables o de uso restringido. */
const CON_RESTRICCIONES: ReadonlySet<string> = new Set(["planeacion", "alcalde"]);

/** Las tablas y la lista de sedes que el código saca del presupuesto o del anexo para un documento. */
async function datosDeCodigo(insumos: InsumosCertificados, tipo: TipoCertificado, ambito: string, leerLibro: ReturnType<typeof lectorDeLibros>) {
  const anexo = insumos.plan?.anexo ? await tablaDelAnexo(insumos.plan.anexo, leerLibro, insumos.cobertura) : null;
  const codigos = new Set(anexo && !("error" in anexo) ? anexo.filas.flat().map((v) => String(v ?? "").trim()).filter((v) => /^\d{12}$/.test(v)) : []);
  if (tipo.id === "precios") {
    const presupuesto = insumos.presupuesto?.presupuesto;
    return { fijas: presupuesto?.componentes.length ? [tablaDePrecios(presupuesto)] : [], restricciones: null, codigos, otras: null };
  }
  if (!anexo || "error" in anexo) return { fijas: [], restricciones: null, codigos, otras: null };
  const financiacion = (insumos.plan?.fichaMaestra?.cruces ?? []).map((c) => c.fuente).filter((f) => f.clase === "financiacion");
  let otras = null;
  if (certificaFinanciacion(tipo.id) && financiacion.length) {
    const { hechos, avisos } = await cruzarFuentes(anexo, financiacion, leerLibro);
    // El plan ya hizo este cruce con los mismos archivos: si hoy no sale, no se firma como si no hubiera nada.
    if (avisos.length) throw new Error(avisos.join(" "));
    otras = otrasFuentes(anexo, hechos, tipo.alcance === "municipio" ? ambito : "");
  }
  return { codigos, otras, fijas: tablasFijas(tipo.id, anexo), restricciones: CON_RESTRICCIONES.has(tipo.id) ? sedesConRestriccion(anexo, tipo.alcance === "municipio" ? ambito : "") : null };
}

/** Lo que se le dice a Hugo de esas tablas. */
const textoDeCodigo = (tipo: TipoCertificado, { fijas, restricciones }: Pick<Awaited<ReturnType<typeof datosDeCodigo>>, "fijas" | "restricciones">) =>
  tipo.id === "precios" && !fijas.length ? TEXTO_SIN_PRESUPUESTO : textoFijas(fijas, restricciones);

/** Hugo lee una vez el expediente para todos los documentos de un tipo que se piden. */
export async function leerTipoCertificado({ insumos, tipo, abortSignal }: { insumos: InsumosCertificados; tipo: TipoCertificado; abortSignal?: AbortSignal }) {
  const otros = certificadosDelProyecto(insumos.proyecto).tipos.filter((t) => t.id !== tipo.id && !t.propuesto);
  const pedidos: Pedido[] = insumos.pedidos.map((p) => ({ ambito: p.ambito, motivo: p.motivo, indicaciones: p.indicaciones }));
  const leerLibro = lectorDeLibros(insumos.documentos);
  // La lista de sedes de un alcalde cambia con el municipio: va al pedir cada documento, no en la lectura común.
  const { fijas } = await datosDeCodigo(insumos, tipo, "", leerLibro);
  const cruces = insumos.plan?.fichaMaestra?.cruces ?? [];
  const cruzado = tipo.alcance === "municipio" && cruces.length
    ? `=== CRUCE CON OTROS LIBROS ===\nEl código ya unió con el anexo ${cruces.map((c) => c.fuente.titulo).join(", ")}. No repitas esos cruces: al pedirte cada documento van las cifras de su municipio.`
    : textoCruces(cruces, "");
  return leerParaCertificado({ insumos, tipo, pedidos, otros, leerLibro, fijas: [textoDeCodigo(tipo, { fijas, restricciones: null }), cruzado].filter(Boolean).join("\n\n"), abortSignal });
}

type Tablas = LecturaCertificado["tablas"];

/**
 * Cambia cada tabla que Hugo citó por su ID por las filas que arma el código
 * para el ámbito del documento. Lo que no se pudo armar va a lo que falta.
 */
async function conTablas(numerales: readonly NumeralCertificado[], armar: ReturnType<typeof armadorDeTablas>, tablas: Tablas, ambito: string, municipal: boolean, pendientes: string[]) {
  const ids = Object.keys(tablas);
  return Promise.all(
    numerales.map(async (n) => {
      if (!n.tablaDeDatos) return n;
      const spec = tablas[n.tablaDeDatos];
      if (!spec) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: Hugo citó ${n.tablaDeDatos}, que no existe.${ids.length ? ` Las que hay son ${ids.join(", ")}.` : ""}`);
        return n;
      }
      const tabla = await armar(municipal ? alMunicipioDelDocumento(spec) : sinMunicipioDelAmbito(spec), ambito);
      if ("error" in tabla) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: ${tabla.error}`);
        return n;
      }
      if (sinNombres(tabla)) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" se quitó: trae solo cifras o celdas vacías y no dice de qué es cada fila.`);
        return { ...n, tablaDeDatos: null };
      }
      if (tabla.filasDeDatos === 0) pendientes.push(`La tabla de "${n.titulo || "un numeral"}" quedó sin filas para ${ambito || "el proyecto"}.`);
      return { ...n, tabla: { columnas: tabla.columnas, filas: tabla.filas } };
    }),
  );
}

const SIN_CUADRO = "Falta el cuadro de cotización: una tabla con una fila por ítem, la cantidad en cifras y los valores entre corchetes vacíos. De ahí sale el Excel que llena el proveedor.";

/** Una solicitud de cotización lleva todas las sedes del grupo, no la tabla que Hugo recortó mientras leía. */
function conTablasCompletas(c: CertificadoRedactado, tablas: LecturaCertificado["tablas"]): CertificadoRedactado {
  const citadas = [...c.numerales, ...(c.despuesDeFirma ?? [])].flatMap((n) => n.tablaDeDatos || []);
  const completa = (n: NumeralCertificado) => (n.tablaDeDatos ? { ...n, tablaDeDatos: tablaSinRecortar(n.tablaDeDatos, tablas, citadas) } : n);
  return { ...c, numerales: c.numerales.map(completa), despuesDeFirma: c.despuesDeFirma?.map(completa) };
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

/**
 * Lo que el código arma y comprueba de un documento, sin importar quién lo
 * escribió: Hugo en su corrida o Claude desde el conector. Los dos pasan por
 * las mismas tablas, los mismos controles y el mismo Word.
 */
export async function controlDelDocumento({ insumos, tipo, pedido, tablas: armadas, leerLibro }: { insumos: InsumosCertificados; tipo: TipoCertificado; pedido: InsumosCertificados["pedidos"][number]; tablas: Tablas; leerLibro: ReturnType<typeof lectorDeLibros> }) {
  // El de precios no lleva tablas del Excel: si Hugo las ve, cita una de sedes en vez de escribir los componentes.
  const tablas = tipo.id === "precios" ? {} : armadas;
  const { proyecto, documentos } = insumos;
  const armar = armadorDeTablas(leerLibro, insumos.plan?.anexo ?? null, insumos.cobertura);
  const municipal = tipo.alcance === "municipio" && !!pedido.ambito;
  const { fijas, restricciones, codigos, otras } = await datosDeCodigo(insumos, tipo, pedido.ambito, leerLibro);
  const deCodigo = [textoDeCodigo(tipo, { fijas, restricciones }), textoCruces(insumos.plan?.fichaMaestra?.cruces ?? [], municipal ? pedido.ambito : ""), textoOtrasFuentes(tipo.id, otras)].filter(Boolean).join("\n\n");
  const preciosPorLlenar = tipo.id === "precios" && !fijas.length;
  const conTablasDe = async (entregado: CertificadoRedactado): Promise<CertificadoRedactado> => {
    const enOrden = seccionesEnSuLugar(entregado, tipo.firma === "estructurador");
    const certificado = tipo.id === "cotizacion" ? conTablasCompletas(enOrden, tablas) : enOrden;
    const erroresTablas: string[] = [];
    const entregados = tipo.id === "precios" ? certificado.numerales.map((n) => ({ ...n, tablaDeDatos: null })) : certificado.numerales;
    const propios = tipo.numerales ? conNumeros(entregados) : entregados;
    const numerales = await conTablas(ponerTablasFijas(propios, fijas, tipo.numerales), armar, tablas, pedido.ambito, municipal, erroresTablas);
    return limpiarForma({
      ...certificado,
      numerales: preciosPorLlenar ? valoresPorLlenar(numerales) : numerales,
      despuesDeFirma: await conTablas(certificado.despuesDeFirma ?? [], armar, tablas, pedido.ambito, municipal, erroresTablas),
      tablas,
      erroresTablas,
    }, proyecto.municipios);
  };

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
  const deForma = async (c: CertificadoRedactado) => [...erroresDeForma(c), ...tablasDeMas(c.numerales, fijas, tipo.id), ...niegaOtrasFuentes(c.numerales, tipo.id, otras), ...sinConfirmar(c, tipo.id, proyecto.municipios.length), ...(tipo.id === "etnico" ? poblacionSinLlenar(c) : []), ...cifrasPorMunicipio(c, municipios), ...codigosAjenos(c, territorio), ...codigosDesconocidos(c, codigos), ...(tipo.id === "cotizacion" && !tieneCuadroDeCotizacion(c) ? [SIN_CUADRO] : []), ...(await normasSinFuente(c))];
  const deEstructura = (c: CertificadoRedactado) => [...erroresDeEstructura(c, tipo), ...fijasSinPoner(c.numerales, fijas), ...(preciosPorLlenar ? sinTablaDePrecios(c) : [])];

  return {
    tablas,
    /** Lo que se le dice a quien escribe de lo que el código ya armó. */
    deCodigo,
    /** Los datos confirmados del paquete que van en el documento. */
    datos: () => (documento ? datosConfirmados(documento) : []),
    armar: conTablasDe,
    /** Lo que impide guardarlo: un documento incompleto. */
    deEstructura,
    deForma,
    deDatos: (contenido: CertificadoRedactado) => (documento ? erroresDelDocumento({ ...documento, nombre: nombreCertificado(tipo, pedido.ambito), contenido }) : []),
    /** Pone los datos confirmados donde el documento dice otra cosa. */
    corregir: (contenido: CertificadoRedactado) => (documento ? corregirDocumento({ ...documento, contenido }) : contenido),
    /** El Word con las notas que agrega el código y lo que queda por resolver. */
    async rematar(corregido: CertificadoRedactado, propios: SalidaCertificado["pendientes"]) {
      let contenido = corregido;
      // Lo que siguió mal después de corregir queda a la vista del equipo. El largo de la nota no cambia lo que se firma.
      const sinCorregir = await deForma(contenido);
      const erroresTablas = contenido.erroresTablas ?? [];
      if (restricciones) contenido = { ...contenido, notaParaLaEntidad: `${contenido.notaParaLaEntidad.trim()}\n${notaDeRestricciones(restricciones)}`.trim() };

      // El modelo a veces pone el de la gobernación, que es la entidad del proyecto, o el título del documento.
      if (tipo.firma === "alcalde" && pedido.ambito) contenido = { ...contenido, membrete: `[Membrete de la Alcaldía de ${pedido.ambito}]` };
      if (otras?.lista.length) {
        contenido = { ...contenido, numerales: ponerOtrasFuentes(contenido.numerales, tipo.id, otras), notaParaLaEntidad: `${contenido.notaParaLaEntidad.trim()}\n${notaDeOtrasFuentes(otras)}`.trim() };
      }

      const estructurador = tipo.firma === "estructurador";
      const deLogos: string[] = [];
      // Una cotización la firma quien estructura el proyecto: lleva sus logos, no el membrete de la entidad.
      const logos = estructurador ? await logosDelEstructurador(documentos, deLogos) : [];
      const pendientes = pendientesDelDocumento([
        ...(insumos.presupuestoAtrasado && CON_PRESUPUESTO.has(tipo.id) ? [{ texto: PRESUPUESTO_ATRASADO, clase: "firma" as const }] : []),
        ...(otras?.lista.length ? [{ texto: pendienteDeOtrasFuentes(otras), clase: "firma" as const }] : []),
        ...(otras?.lista.length ? propios.filter((p) => !esDeOtrasFuentes(p.texto)) : propios),
        ...[...erroresTablas, ...sinCorregir, ...deLogos].map((texto) => ({ texto, clase: "equipo" as const })),
        ...pendientesDelWord(contenido, !estructurador),
      ], insumos.plan?.fichaMaestra?.pendientes);
      const bytes = await docxCertificado(contenido, pieDePagina(contenido.ficha, proyecto.nombre), { revision: !estructurador, logos });
      return { nombre: `${nombreCertificado(tipo, pedido.ambito)}.docx`, bytes, contenido, pendientes };
    },
  };
}

/** Hugo escribe un documento del tipo con lo que leyó y el código arma sus tablas y el Word. No guarda nada. */
export async function componerCertificado({ insumos, tipo, id, lectura: leido, abortSignal }: PorEscribir) {
  const { proyecto, documentos } = insumos;
  const pedido = insumos.pedidos.find((p) => p.id === id);
  if (!pedido) throw new Error(`El documento ${id} no es del proyecto`);
  const leerLibro = lectorDeLibros(documentos);
  const control = await controlDelDocumento({ insumos, tipo, pedido, tablas: leido.tablas, leerLibro });
  const lectura = { ...leido, tablas: control.tablas };
  const escribir = (correccion?: Correccion) => escribirCertificado({ abortSignal, insumos, tipo, pedido, lectura, leerLibro, fijas: control.deCodigo, correccion });

  let hugo = await escribir();
  let contenido = await control.armar(hugo.certificado);

  // El control corre aquí, antes del Word: Hugo corrige una vez lo que falló y el código remata lo confirmado.
  const estructura = control.deEstructura(contenido);
  const errores = [...estructura, ...(await control.deForma(contenido)), ...control.deDatos(contenido)];
  if (errores.length) {
    try {
      const anterior = { certificado: hugo.certificado, pendientes: hugo.pendientes, fuentes: hugo.fuentes };
      const corregido = await escribir({ anterior, errores, datos: control.datos() });
      const nuevo = await control.armar(corregido.certificado);
      const usage = { entrada: hugo.usage.entrada + corregido.usage.entrada, salida: hugo.usage.salida + corregido.usage.salida };
      // Una corrección que pierde numerales no reemplaza a una entrega completa.
      if (estructura.length || !control.deEstructura(nuevo).length) {
        hugo = { ...corregido, usage };
        contenido = nuevo;
      } else hugo = { ...hugo, usage };
    } catch (err) {
      abortSignal?.throwIfAborted();
      console.error("certificados: Hugo no pudo corregir el documento, se guarda la primera entrega:", err);
    }
  }
  // Un documento incompleto no se guarda como listo: el paso se reintenta y, si sigue igual, queda fallido con el motivo.
  const incompleto = control.deEstructura(contenido);
  if (incompleto.length) throw new Error(`Hugo entregó el documento incompleto. ${incompleto.join(" ")}`);
  contenido = control.corregir(contenido);
  if (errorDeNota(contenido.notaParaLaEntidad)) {
    try {
      const { nota, usage } = await reescribirNota({ insumos, nota: contenido.notaParaLaEntidad, pendientes: hugo.pendientes.filter((p) => p.clase !== "proyecto").map((p) => p.texto), abortSignal });
      hugo = { ...hugo, usage: { entrada: hugo.usage.entrada + usage.entrada, salida: hugo.usage.salida + usage.salida } };
      if (nota) contenido = limpiarForma({ ...contenido, notaParaLaEntidad: nota }, proyecto.municipios);
    } catch (err) {
      abortSignal?.throwIfAborted();
      console.error("certificados: no se pudo reescribir la nota, queda la que entregó Hugo:", err);
    }
  }
  return { ...(await control.rematar(contenido, hugo.pendientes)), hugo };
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
