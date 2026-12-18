import "server-only";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { guardarCertificado } from "../data/guardar-certificado";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { certificadosDelProyecto, type TipoCertificado } from "../domain/catalogo";
import { redactarCertificadoConHugo } from "./agente-certificador";
import { anexoDelExpediente, lectorDeLibros } from "./anexo-excel";
import { docxCertificado } from "./docx-certificado";

const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/** Pie de página del certificado: el proyecto por su código MGA si Hugo lo encontró. */
function pieDePagina(ficha: { dato: string; detalle: string }[], nombreProyecto: string) {
  const id = ficha.find((f) => /id\s*mga|c[oó]digo/i.test(f.dato) && !/^\[/.test(f.detalle.trim()))?.detalle.trim();
  return id ? `Proyecto ID MGA ${id}` : nombreProyecto.slice(0, 120);
}

/**
 * Redacta un certificado y lo deja en el expediente: Hugo lee y escribe, el
 * código arma el Word y, si lo lleva, el anexo en Excel con las filas de la
 * hoja que Hugo eligió. Devuelve las versiones creadas para extraer su texto.
 */
export async function redactarCertificado({ insumos, tipo }: { insumos: InsumosCertificados; tipo: TipoCertificado }) {
  const { proyecto, documentos } = insumos;
  const otros = certificadosDelProyecto(proyecto).tipos.filter((t) => t.id !== tipo.id);
  const leerLibro = lectorDeLibros(documentos);
  const hugo = await redactarCertificadoConHugo({ insumos, tipo, otros, leerLibro });
  const pendientes = [...hugo.pendientes];

  let anexo: { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number } | null = null;
  const fuenteAnexo = hugo.anexo;
  if (tipo.anexo && !fuenteAnexo) pendientes.unshift("El anexo con la relación de activos no se armó: Hugo no encontró en el expediente un libro de Excel de donde copiarlo.");
  if (fuenteAnexo) {
    const armado = await anexoDelExpediente(fuenteAnexo, leerLibro);
    if ("error" in armado) {
      pendientes.unshift(armado.error);
    } else {
      pendientes.push(...armado.avisos);
      const nombre = `${tipo.nombre} (anexo).xlsx`;
      const storagePath = rutaDocumento(proyecto.id, nombre);
      await subirArchivo(storagePath, armado.bytes, MIME.xlsx);
      anexo = { nombre, storagePath, mimeType: MIME.xlsx, tamanoBytes: armado.bytes.byteLength };
    }
  }

  const bytes = await docxCertificado({ ...hugo.certificado, anexo: fuenteAnexo }, pieDePagina(hugo.certificado.ficha, proyecto.nombre));
  const nombre = `${tipo.nombre}.docx`;
  const storagePath = rutaDocumento(proyecto.id, nombre);
  await subirArchivo(storagePath, bytes, MIME.docx);

  return guardarCertificado({
    proyectoId: proyecto.id,
    tipo: tipo.id,
    documento: { nombre, storagePath, mimeType: MIME.docx, tamanoBytes: bytes.byteLength },
    anexo,
    contenido: { ...hugo.certificado, anexo: fuenteAnexo },
    pendientes,
    fuentes: hugo.fuentes,
    modelo: hugo.modelo,
    tokensEntrada: hugo.usage.entrada,
    tokensSalida: hugo.usage.salida,
  });
}
