import { z } from "zod";
import type { CertificadoRedactado } from "@/db/schema";

const texto = (descripcion: string) => z.string().describe(descripcion);

const numeral = z.object({
  titulo: texto('Encabezado del numeral con su ordinal, p. ej. "PRIMERO. Ámbito territorial." Vacío en una carta con numerales en cifras.'),
  parrafos: z.array(z.string()).describe("Párrafos del numeral. El primero sigue al título en la misma línea."),
  tabla: z
    .object({ columnas: z.array(z.string()), filas: z.array(z.array(z.string())) })
    .nullable()
    .describe("Tabla del numeral, si la lleva. Las cifras van como texto, con punto de miles."),
  notas: z.array(z.string()).describe("Párrafos que van después de la tabla."),
  vinetas: z.array(z.string()).describe("Lista con viñetas al final del numeral."),
});

/**
 * Lo que devuelve Hugo al redactar un certificado. Lo que la entidad debe
 * completar va entre corchetes, p. ej. "[número del decreto]".
 */
export const certificadoRedactadoSchema = z.object({
  certificado: z.object({
    membrete: texto("Texto del membrete, p. ej. [Membrete de la Gobernación de Risaralda]."),
    lugarYFecha: texto("Ciudad y fecha, con la fecha entre corchetes: Pereira, Risaralda, [día] de [mes] de [año]."),
    destinatario: z.array(z.string()).describe("Líneas del destinatario si es una carta (Señores, entidad, dependencia, ciudad). Vacío si no."),
    referencia: z.string().nullable().describe("Línea de referencia de una carta, sin la palabra Referencia. Null si no es carta."),
    quienCertifica: texto("Quién certifica en mayúsculas, p. ej. EL GOBERNADOR DEL DEPARTAMENTO DE RISARALDA. Vacío en una carta."),
    verbo: texto("CERTIFICA o CERTIFICO."),
    verboDespuesDeFicha: z.boolean().describe("true si el verbo va después de la ficha del proyecto, como en una carta."),
    introduccion: z.array(z.string()).describe("Párrafos antes de la ficha: en calidad de qué se certifica, para qué requisito y respecto de qué proyecto."),
    ficha: z
      .array(z.object({ dato: z.string(), detalle: z.string() }))
      .describe("Identificación del proyecto: nombre oficial en la MGA, código ID MGA, mecanismo, opción y fase, sector, entidad, localización y, si aplica, valor."),
    numerales: z.array(numeral),
    cierre: z.array(z.string()).describe("Párrafos finales: a solicitud de quién y con qué destino se expide."),
    firma: z.object({
      nombre: texto("Nombre de quien firma en mayúsculas si el expediente lo trae. Si no, [NOMBRE COMPLETO]."),
      cargo: texto("Cargo de quien firma."),
      entidad: texto("Entidad territorial."),
    }),
    notaParaLaEntidad: texto("Lo que la entidad debe revisar o conseguir antes de firmar, en un párrafo corto con cifras. Se imprime en un recuadro que se borra."),
  }) satisfies z.ZodType<Omit<CertificadoRedactado, "anexo">>,
  pendientes: z.array(z.string()).describe("Cada dato entre corchetes o soporte que falta, en una frase corta que dice qué es y quién lo da."),
  fuentes: z.array(z.string()).describe("Nombres exactos de los documentos del expediente de donde salió lo que escribiste."),
});

export type SalidaCertificado = z.infer<typeof certificadoRedactadoSchema>;

export const redactarCertificadosSchema = z.object({
  proyectoId: z.uuid(),
  /** Vacío: todos los del proyecto. */
  tipos: z.array(z.string()).default([]),
  indicaciones: z.string().trim().max(4000).optional(),
});
