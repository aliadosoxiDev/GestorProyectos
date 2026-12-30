import { z } from "zod";

const columna = z.string().trim().min(1).max(200);
const codigo = z.string().trim().min(1).max(60).transform((v) => v.toUpperCase());
const municipio = z.string().trim().min(2).max(80);

const comunes = {
  motivo: z.string().trim().min(5).max(600).describe("Qué cambia y por qué, en una o dos frases que se entiendan sin leer el chat. Queda en el registro de decisiones: no digas que el equipo definió o confirmó algo que no dijo."),
  fuente: z.string().trim().min(3).max(300).describe("De dónde sale: el nombre exacto del documento con su página, o quién lo decidió y cuándo. No la inventes: si no la sabes, pregúntala."),
  municipiosDeLaFicha: z.array(municipio).max(130).nullable().describe("La lista completa de municipios con que debe quedar la ficha en su departamento principal, para agregar alguno. Null si no cambia o si solo salen los de sacarMunicipios."),
};

export const alcanceDesdeLibroSchema = z.object({
  documento: z.string().trim().min(1).max(500).describe("El libro de Excel del expediente, por su nombre exacto."),
  hoja: columna.nullable(),
  modo: z
    .enum(["completo", "agregar", "actualizar"])
    .describe("completo: el libro trae todas las sedes del proyecto y las que no estén salen. agregar: suma las sedes nuevas y actualiza las que ya están. actualizar: solo pone datos en las que ya están, como un concepto de visita."),
  columnas: z
    .object({
      codigo: columna.describe("El código que identifica cada sede o activo. En educación, el DANE de la sede y no el de la institución. En una matriz con CODIGO_DANE y DANE_ANTERIOR, es DANE_ANTERIOR."),
      nombre: columna.nullable(),
      municipio: columna.nullable(),
      grupo: columna.nullable().describe("La institución a la que pertenece."),
      concepto: columna.nullable().describe("Si se puede ocupar: habitable, uso restringido, no habitable o por visitar."),
      soporte: columna.nullable().describe("En qué va la ficha que prueba el daño. No es lo mismo que el concepto."),
    })
    .describe("Los encabezados tal como están en la hoja. Null si no lo trae."),
  componentes: z
    .array(
      z.object({
        nombre: z.string().trim().min(2).max(120).nullable().describe("El componente, si es el mismo en todas las filas, p. ej. Conectividad. Usa el mismo nombre que ya tenga el alcance."),
        columnaNombre: columna.nullable().describe("La columna que dice el componente, p. ej. Tipo de equipo. Null si pusiste nombre."),
        columnaCantidad: columna.nullable().describe("La columna de la cantidad. Una celda vacía o en cero es que esa sede no lo recibe. Null si solo se sabe que lo recibe."),
        porConfirmar: z.boolean().describe("true si el equipo todavía no da por cierta esta parte."),
      }),
    )
    .max(10)
    .describe("Lo que recibe cada sede según el libro. Vacío si solo trae estados."),
  filtro: z.array(z.object({ columna, valores: z.array(z.string().max(200)).min(1).max(150) })).max(5).describe("Deja solo las filas con uno de esos valores. Vacío: todas."),
  ...comunes,
});

export const cambioAlcanceSchema = z.object({
  sacarMunicipios: z.array(municipio).max(130).describe("Municipios que salen del proyecto con todas sus sedes, si tienen. También salen de la ficha."),
  sacarCodigos: z.array(codigo).max(500).describe("Códigos de sedes que salen del proyecto."),
  sacarComponentes: z.array(z.object({ codigo, componente: z.string().trim().min(2).max(120) })).max(500).describe("Sedes que siguen, pero ya no reciben un componente."),
  ponerCantidades: z
    .array(z.object({ codigo, componente: z.string().trim().min(2).max(120), cantidad: z.number().min(0).nullable(), porConfirmar: z.boolean() }))
    .max(200)
    .describe("Cantidades que cambian en sedes que ya están. Para muchas sedes usa proponerAlcanceDesdeLibro."),
  ...comunes,
});

export const darPorRevisadoSchema = z.object({ proyectoId: z.uuid(), pieza: z.enum(["idea", "presupuesto", "evaluacion", "mga", "formatos", "documento"]) });

export const resolverCambioSchema = z.object({ proyectoId: z.uuid(), cambioId: z.uuid() });
