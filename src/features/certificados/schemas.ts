import { camposMaestros } from "./domain/ficha-maestra";
import { z } from "zod";
import type { CertificadoRedactado } from "@/db/schema";

const texto = (descripcion: string) => z.string().describe(descripcion);

const numeral = z.object({
  titulo: texto('Encabezado del numeral con su ordinal, p. ej. "PRIMERO. Ámbito territorial." o "1. Servicios públicos.". Vacío si el numeral es solo texto.'),
  seccion: z.boolean().describe("true si el título es un encabezado de sección en su propia línea, como ELEMENTOS REQUERIDOS en una solicitud de cotización."),
  parrafos: z.array(z.string()).describe("Párrafos del numeral. El primero sigue al título en la misma línea si no es sección."),
  tabla: z
    .object({ columnas: z.array(z.string()), filas: z.array(z.array(z.string())) })
    .nullable()
    .describe("Tabla corta que escribes tú (una ficha técnica, un cuadro para llenar). Las cifras como texto, con punto de miles. Null si usas tablaDeDatos."),
  tablaDeDatos: z
    .string()
    .nullable()
    .describe("ID de una tabla armada con armarTabla (p. ej. T2): el código pone sus filas exactas. Úsala para toda tabla que salga de filas de un Excel."),
  notas: z.array(z.string()).describe("Párrafos que van después de la tabla."),
  vinetas: z.array(z.string()).describe("Lista con viñetas al final del numeral."),
});

const firma = z.object({
  nombre: texto("Nombre de quien firma en mayúsculas si el expediente lo trae. Si no, [NOMBRE COMPLETO]."),
  cargo: texto("Cargo de quien firma."),
  entidad: texto("Entidad territorial, resguardo o empresa."),
});

/**
 * Lo que devuelve Hugo al redactar un documento del paquete. Lo que la
 * entidad debe completar va entre corchetes, p. ej. "[número del decreto]".
 */
export const certificadoRedactadoSchema = z.object({
  certificado: z.object({
    membrete: texto("Solo la entidad que expide, en una línea, p. ej. [Membrete de la Gobernación de Risaralda]. El texto del documento va en los demás campos."),
    titulo: texto("Título arriba del documento, p. ej. SOLICITUD DE COTIZACIÓN. Vacío en un certificado."),
    lugarYFecha: texto("Ciudad y fecha, con la fecha entre corchetes: Pereira, Risaralda, [día] de [mes] de [año]."),
    destinatario: z.array(z.string()).describe("Líneas del destinatario si es una carta (Señores, entidad, dependencia, ciudad). Vacío si no."),
    referencia: z
      .object({ etiqueta: texto("Referencia o ASUNTO."), texto: z.string() })
      .nullable()
      .describe("Línea de referencia o asunto de una carta. Null si no es carta."),
    quienCertifica: texto("Quién certifica en mayúsculas, p. ej. EL GOBERNADOR DEL DEPARTAMENTO DE RISARALDA. Un salto de línea separa varias líneas. Vacío en una carta."),
    verbo: texto("CERTIFICA, CERTIFICO, CERTIFICA QUE o HACEN CONSTAR QUE. Vacío si no es un certificado."),
    verboDespuesDeFicha: z.boolean().describe("true si el verbo va después de la ficha del proyecto, como en una carta."),
    introduccion: z.array(z.string()).describe("Párrafos antes de la ficha: en calidad de qué se certifica, para qué requisito y respecto de qué proyecto."),
    ficha: z
      .array(z.object({ dato: z.string(), detalle: z.string() }))
      .describe("Identificación del proyecto: nombre oficial en la MGA, código ID MGA, mecanismo, opción y fase, sector, entidad, localización y, si aplica, valor. Vacía si el documento no la lleva."),
    numerales: z.array(numeral),
    cierre: z.array(z.string()).describe("Párrafos finales antes de la firma: a solicitud de quién y con qué destino se expide, o el saludo de una carta."),
    firmas: z.array(firma).min(1).max(2).describe("Quien firma. Dos si firman dos partes, que van lado a lado."),
    despuesDeFirma: z.array(numeral).describe("Secciones que van después de la firma, como las especificaciones de una solicitud de cotización. Vacío en un certificado."),
    notaParaLaEntidad: texto("Lo que la entidad debe revisar o conseguir antes de firmar, en un párrafo corto con cifras (menos de 1.800 caracteres). Para la entidad, no para el equipo: sin nombres de herramientas ni de Hugo. Se imprime en un recuadro que se borra."),
  }) satisfies z.ZodType<Omit<CertificadoRedactado, "tablas">>,
  pendientes: z
    .array(
      z.object({
        texto: texto("Qué falta o qué hay que resolver, en una frase corta de menos de 200 caracteres. Para el equipo: sin IDs de tablas, nombres de herramientas ni cómo trabajaste."),
        clase: z
          .enum(["contradiccion", "equipo", "entidad", "proyecto"])
          .describe(
            "contradiccion: solo si un archivo del expediente dice lo contrario de lo que este documento afirma. Un dato que falta o que hay que confirmar no es contradicción. equipo: lo decide o consigue quien estructura el proyecto. entidad: un dato o soporte que pone o confirma quien firma (nombre, cargo, fecha, acuerdos, servicios de las sedes). proyecto: es de todo el proyecto y no de este documento (presupuesto, contribuyente, conceptos de todas las sedes, otros certificados).",
          ),
      }),
    )
    .describe("Solo lo que cambia este documento, sin repetir y con lo más importante primero. Junta en uno los datos que pone la misma persona. Si no falta nada, vacío."),
  fuentes: z.array(z.string()).describe("Nombres exactos de los documentos del expediente de donde salió lo que escribiste."),
});

export type SalidaCertificado = z.infer<typeof certificadoRedactadoSchema>;

const fichaMaestra = z.array(z.object({
  campo: z.enum(camposMaestros),
  valor: texto("Valor del proyecto completo, con unidad y alcance cuando sea una cifra. En Nombre del proyecto va solo el nombre, porque se copia en todos los documentos: si es tentativo, dilo en ubicacion."),
  fuente: texto("Nombre exacto de un archivo o una de estas fuentes internas: Ficha del proyecto, Indicaciones del equipo, Idea aprobada, Presupuesto armado."),
  ubicacion: texto("Página, sección, hoja y columnas o campo concreto donde se puede comprobar el valor."),
}));

/** Los datos comunes que faltaron en el plan, cuando se le piden aparte a Hugo. */
export const fichaMaestraSchema = z.object({ ficha: fichaMaestra });

/** El resumen y los documentos propuestos. Se piden aparte si la primera entrega los trajo en blanco. */
export const listaPlanSchema = z.object({
  resumen: texto(
    "Para el equipo, en dos a cuatro frases con cifras: qué es el anexo (cuántas filas, de qué libro), qué documentos propones y por qué, y lo que falta en el expediente para el paquete. Lo lee el equipo: no nombres herramientas ni funciones, ni cuentes cómo trabajaste.",
  ),
  propuestos: z
    .array(
      z.object({
        tipo: z.enum(["sectorial", "alcalde", "etnico", "cotizacion"]),
        ambito: texto("La secretaría, el municipio (como está en la ficha) o el grupo de ítems."),
        motivo: texto("Por qué va, en una frase con la cifra o el documento que lo sustenta."),
      }),
    )
    .describe("Los documentos que dependen del expediente y deben ir en el paquete. Los fijos (afectación, planeación, precios, único) no se listan."),
});

/** Lo que Hugo propone para el paquete después de leer el expediente y definir el anexo. */
export const planCertificadosSchema = listaPlanSchema.extend({
  pendientes: z
    .array(
      z.object({
        accion: texto("Qué tiene que decidir o conseguir el equipo, empezando por el verbo y en menos de 100 caracteres, p. ej. Conciliar el presupuesto."),
        motivo: texto("La contradicción o lo que falta, con las cifras y el archivo, en una sola frase de menos de 220 caracteres."),
      }),
    )
    .describe("Máximo 8, lo más importante primero: lo que falta o se contradice en todo el proyecto y afecta a varios documentos (presupuesto sin conciliar, contribuyente u opción sin definir, cifras distintas entre documentos). No van los datos que pone cada firmante, cómo armaste el anexo, lo que no confirmaste en internet ni la otra financiación de las sedes, que se cruza aparte."),
  ficha: fichaMaestra.describe("Los datos comunes a todos los documentos, uno por campo. No la dejes vacía: lo que sepas del proyecto va aquí, no solo en el resumen."),
});

export type SalidaPlan = z.infer<typeof planCertificadosSchema>;

export const redactarCertificadosSchema = z.object({
  proyectoId: z.uuid(),
  indicaciones: z.string().trim().max(4000).optional(),
});

export const certificadoDelProyectoSchema = z.object({
  proyectoId: z.uuid(),
  certificadoId: z.uuid(),
});

/** Rehacer un documento, con el cambio que pide el equipo si lo hay. `todos` lo aplica al paquete completo. */
export const rehacerCertificadoSchema = certificadoDelProyectoSchema
  .extend({ cambio: z.string().trim().max(2000).optional(), todos: z.boolean().optional() })
  .refine((e) => !e.todos || !!e.cambio, "Escribe el cambio que va en todos los documentos.");

/** Redactar lo que falta de una o varias categorías del paquete. */
export const redactarFaltantesSchema = z.object({
  proyectoId: z.uuid(),
  tipos: z.array(z.string().min(1).max(40)).min(1).max(20),
});

export const completarMgaSchema = z.object({
  proyectoId: z.uuid(),
  mga: z.string().trim().regex(/^\d{1,20}$/, "Escribe el ID MGA en cifras."),
});

export const agregarCertificadoSchema = z.object({
  proyectoId: z.uuid(),
  tipo: z.enum(["sectorial", "alcalde", "etnico", "cotizacion"]),
  ambito: z.string().trim().min(2, "Escribe el municipio, la secretaría o el grupo.").max(160),
});

const ambitos = z.array(z.string().trim().min(2).max(200)).max(500);
export const aprobacionSchema = z.object({
  proyectoId: z.uuid(),
  version: z.uuid(),
  nombre: z.string().trim().min(3).max(2000).regex(/^[^\[\]]+$/),
  /** Vacío si el proyecto todavía no lo tiene: se redacta igual y queda como punto por resolver. */
  mga: z.string().trim().regex(/^\d{0,20}$/, "Escribe el ID MGA en cifras."),
  sectorial: ambitos,
  etnico: ambitos,
  cotizacion: ambitos,
  exclusiones: z.string().trim().max(2000),
  /** Quién redacta al confirmar: Hugo si no se dice. En Claude, los documentos esperan a que una persona los trabaje allá. */
  redacta: z.enum(["hugo", "claude"]).optional(),
});
export type Aprobacion = z.infer<typeof aprobacionSchema>;
