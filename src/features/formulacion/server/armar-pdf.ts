import "server-only";
import type { DocumentoTecnico, Proyecto } from "@/db/schema";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { subirArchivo } from "@/lib/storage";
import { documentoLatex, type DatosPortada } from "../documento-latex";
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

/** Arma la fuente LaTeX, la compila con el servicio y sube el PDF. Devuelve su ruta en Storage. */
export async function armarPdf({
  proyecto,
  formulacionId,
  documento,
  fecha,
  edicion,
}: {
  proyecto: Proyecto;
  formulacionId: string;
  documento: DocumentoTecnico;
  /** La de la portada. Por omisión, hoy. */
  fecha?: Date;
  /** De qué edición en su sitio es el documento. Por omisión, la redacción original. */
  edicion?: number;
}): Promise<string> {
  const fuente = documentoLatex(datosPortada(proyecto, fecha), documento);
  const pdf = await compilarPdf({ "documento.tex": fuente });
  const ruta = rutaPdfFormulacion(proyecto.id, formulacionId, edicion);
  await subirArchivo(ruta, pdf, "application/pdf");
  return ruta;
}

/**
 * La fuente LaTeX como descarga, para editar el documento a mano (Overleaf o
 * el servicio local con la clase `hugo` de `services/latex/clase/`). Se arma de nuevo
 * desde lo que redactó el agente, con la fecha de la formulación.
 */
export function respuestaFuente(proyecto: Proyecto, documento: DocumentoTecnico, fecha: Date): Response {
  return new Response(documentoLatex(datosPortada(proyecto, fecha), documento), {
    headers: {
      "Content-Type": "application/x-tex; charset=utf-8",
      "Content-Disposition": 'attachment; filename="documento-tecnico.tex"',
    },
  });
}
