import "server-only";
import type { DatosDocumento, DocumentoTecnico, Proyecto } from "@/db/schema";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { subirArchivo } from "@/lib/storage";
import { documentoLatex, type DatosPortada } from "../documento-latex";
import { documentoConDatos } from "../vistas";
import { compilarPdf } from "@/lib/documentos/compilador-latex";

const POR_DEFINIR = "Por definir";

/** Lo que la portada y los datos generales toman de la ficha. Lo que la app aún no registra queda por definir. */
export function datosPortada(proyecto: Proyecto, fecha = new Date()): DatosPortada {
  const mes = fecha.toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "America/Bogota" });
  return {
    proyecto: proyecto.nombre,
    sector: proyecto.lineaInversion ? NOMBRES_LINEA_INVERSION[proyecto.lineaInversion] : POR_DEFINIR,
    entidad: proyecto.entidad ?? POR_DEFINIR,
    formulador: "Aliados Oxi",
    responsable: POR_DEFINIR,
    cargo: POR_DEFINIR,
    correo: POR_DEFINIR,
    telefono: POR_DEFINIR,
    gestor: POR_DEFINIR,
    fecha: mes.charAt(0).toUpperCase() + mes.slice(1),
  };
}

/**
 * Ruta del PDF de una formulación en el bucket, dentro de la carpeta del
 * proyecto. Cada edición en su sitio va a una ruta propia: así ningún caché
 * sirve el PDF de antes del cambio.
 */
export const rutaPdfFormulacion = (proyectoId: string, formulacionId: string, edicion = 0) =>
  `${proyectoId}/formulacion/${formulacionId}${edicion > 0 ? `-${edicion}` : ""}.pdf`;

/**
 * Arma la fuente LaTeX con el documento resuelto con los datos (vistas,
 * cifras marcadas y árboles del modelo), la compila con el servicio y sube el
 * PDF. Devuelve su ruta en Storage.
 */
export async function armarPdf({
  proyecto,
  formulacionId,
  documento,
  datos,
  fecha,
  edicion,
}: {
  proyecto: Proyecto;
  formulacionId: string;
  documento: DocumentoTecnico;
  /** El modelo MGA y el presupuesto con que se resuelve el documento. */
  datos: DatosDocumento | null;
  /** La de la portada. Por omisión, hoy. */
  fecha?: Date;
  /** De qué edición en su sitio es el documento. Por omisión, la redacción original. */
  edicion?: number;
}): Promise<string> {
  const fuente = documentoLatex(datosPortada(proyecto, fecha), documentoConDatos(documento, datos));
  const pdf = await compilarPdf({ "documento.tex": fuente });
  const ruta = rutaPdfFormulacion(proyecto.id, formulacionId, edicion);
  await subirArchivo(ruta, pdf, "application/pdf");
  return ruta;
}

/**
 * La fuente LaTeX como descarga, para editar el documento a mano (Overleaf o
 * el servicio local con la clase `hugo` de `services/latex/clase/`). Se arma de nuevo
 * desde lo que redactó el agente, con la fecha de la formulación y los datos
 * con que se armó su PDF, así dice lo mismo que el PDF aunque el modelo haya cambiado después.
 */
export function respuestaFuente(proyecto: Proyecto, documento: DocumentoTecnico, datos: DatosDocumento | null, fecha: Date): Response {
  return new Response(documentoLatex(datosPortada(proyecto, fecha), documentoConDatos(documento, datos)), {
    headers: {
      "Content-Type": "application/x-tex; charset=utf-8",
      "Content-Disposition": 'attachment; filename="documento-tecnico.tex"',
    },
  });
}
