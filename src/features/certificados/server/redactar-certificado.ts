import "server-only";
import type { CertificadoRedactado, NumeralCertificado } from "@/db/schema";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { guardarCertificado } from "../data/guardar-certificado";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { certificadosDelProyecto, nombreCertificado, type TipoCertificado } from "../domain/catalogo";
import { escribirCertificado, leerParaCertificado, type LecturaCertificado, type Pedido } from "./agente-certificador";
import { armadorDeTablas, lectorDeLibros } from "./anexo-excel";
import { campoIdentidad, pendientesDelWord } from "../domain/revision";
import { docxCertificado } from "./docx-certificado";
import { logosDelEstructurador } from "./logos";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Pie de página del certificado: el proyecto por su código MGA si Hugo lo encontró. */
function pieDePagina(ficha: { dato: string; detalle: string }[], nombreProyecto: string) {
  const id = ficha.find((f) => campoIdentidad(f.dato) === "ID MGA" && !/^\[/.test(f.detalle.trim()))?.detalle.trim();
  return id ? `Proyecto ID MGA ${id}` : nombreProyecto.slice(0, 120);
}

/** Hugo lee una vez el expediente para todos los documentos de un tipo que se piden. */
export async function leerTipoCertificado({ insumos, tipo }: { insumos: InsumosCertificados; tipo: TipoCertificado }) {
  const otros = certificadosDelProyecto(insumos.proyecto).tipos.filter((t) => t.id !== tipo.id && !t.propuesto);
  const pedidos: Pedido[] = insumos.pedidos.map((p) => ({ ambito: p.ambito, motivo: p.motivo, indicaciones: p.indicaciones }));
  return leerParaCertificado({ insumos, tipo, pedidos, otros, leerLibro: lectorDeLibros(insumos.documentos) });
}

/**
 * Cambia cada tabla que Hugo citó por su ID por las filas que arma el código
 * para el ámbito del documento. Lo que no se pudo armar va a lo que falta.
 */
async function conTablas(numerales: readonly NumeralCertificado[], armar: ReturnType<typeof armadorDeTablas>, lectura: LecturaCertificado, ambito: string, pendientes: string[]) {
  return Promise.all(
    numerales.map(async (n) => {
      if (!n.tablaDeDatos) return n;
      const spec = lectura.tablas[n.tablaDeDatos];
      if (!spec) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: Hugo citó ${n.tablaDeDatos}, que no existe.`);
        return n;
      }
      const tabla = await armar(spec, ambito);
      if ("error" in tabla) {
        pendientes.push(`La tabla de "${n.titulo || "un numeral"}" no se armó: ${tabla.error}`);
        return n;
      }
      if (tabla.filasDeDatos === 0) pendientes.push(`La tabla de "${n.titulo || "un numeral"}" quedó sin filas para ${ambito || "el proyecto"}.`);
      return { ...n, tabla: { columnas: tabla.columnas, filas: tabla.filas } };
    }),
  );
}

/**
 * Hugo escribe un documento del tipo con lo que leyó, el código arma sus
 * tablas y el Word, y lo deja en el expediente. Devuelve la versión creada
 * para extraer su texto.
 */
export async function escribirYGuardarCertificado({
  insumos,
  tipo,
  id,
  lectura,
}: {
  insumos: InsumosCertificados;
  tipo: TipoCertificado;
  id: string;
  lectura: LecturaCertificado;
}) {
  const { proyecto, documentos } = insumos;
  const pedido = insumos.pedidos.find((p) => p.id === id);
  if (!pedido) throw new Error(`El documento ${id} no es del proyecto`);
  const leerLibro = lectorDeLibros(documentos);
  const hugo = await escribirCertificado({ insumos, tipo, pedido, lectura, leerLibro });

  const erroresTablas: string[] = [];
  const armar = armadorDeTablas(leerLibro, insumos.plan?.anexo ?? null);
  const certificado = hugo.certificado;
  const contenido: CertificadoRedactado = {
    ...certificado,
    numerales: await conTablas(certificado.numerales, armar, lectura, pedido.ambito, erroresTablas),
    despuesDeFirma: await conTablas(certificado.despuesDeFirma, armar, lectura, pedido.ambito, erroresTablas),
    tablas: lectura.tablas,
    erroresTablas,
  };

  const estructurador = tipo.firma === "estructurador";
  const pendientes = [...hugo.pendientes, ...erroresTablas, ...pendientesDelWord(contenido, !estructurador)];
  // Una cotización la firma quien estructura el proyecto: lleva sus logos, no el membrete de la entidad.
  const logos = estructurador ? await logosDelEstructurador(documentos, pendientes) : [];
  const bytes = await docxCertificado(contenido, pieDePagina(certificado.ficha, proyecto.nombre), { revision: !estructurador, logos });
  const nombre = `${nombreCertificado(tipo, pedido.ambito)}.docx`;
  const storagePath = rutaDocumento(proyecto.id, nombre);
  await subirArchivo(storagePath, bytes, DOCX_MIME);

  return guardarCertificado({
    proyectoId: proyecto.id,
    id,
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
