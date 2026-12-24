import { z } from "zod";
import type { TerritorioProyecto } from "@/db/schema";
import { borradorVencido, DIAS_BORRADOR } from "../../domain/borradores";
import { mensajeSchema, type Mensaje } from "../../entrevista";
import { archivoLeidoSchema, camposProyectoSchema } from "../../schemas";
import { carpetaDriveBorradorSchema, type CarpetaDriveBorrador } from "@/features/expediente/schemas";
import type { DatosAsistente, MarcasAsistente } from "./formulario";
import type { Modo } from "./bienvenida";

export type Borrador = {
  modo: Modo;
  datos: DatosAsistente;
  mensajes: Mensaje[];
  marcas: MarcasAsistente;
  archivos: z.infer<typeof archivoLeidoSchema>[];
  carpetaDrive?: CarpetaDriveBorrador | null;
  otraEntidad: boolean;
};

const territorios = z.array(z.object({ departamento: z.string(), municipios: z.array(z.string()), entidad: z.string().nullable() }));

// Se valida sin transformar los campos opcionales vacíos en null. Todo
// proyecto se crea en ideación: un borrador de cuando se elegía la etapa
// vuelve a ella.
const esquema = z.object({
  modo: z.enum(["idea", "expediente", "manual"]),
  datos: z.custom<DatosAsistente>((entrada) => {
    const datos = z.record(z.string(), z.union([z.string(), z.array(z.string()), territorios])).safeParse(entrada).data;
    return datos && Array.isArray(datos.municipios) &&
    Object.entries(camposProyectoSchema.shape).every(([campo, tipo]) => {
      const valor = datos[campo];
      // Falta en los borradores de cuando un proyecto cubría un solo departamento.
      if (campo === "otrosTerritorios") return valor === undefined || territorios.safeParse(valor).success;
      return campo === "municipios" || typeof valor === "string" && (campo === "estado" || campo === "nombre" || campo === "entidad" || campo === "bpin" || valor === "" || tipo.safeParse(valor).success);
    });
  }).transform((datos): DatosAsistente => ({
    ...datos,
    otrosTerritorios: (datos.otrosTerritorios as TerritorioProyecto[] | undefined) ?? [],
    estado: "ideacion",
  })),
  mensajes: z.array(mensajeSchema),
  marcas: z.record(z.string(), z.string()),
  archivos: z.array(archivoLeidoSchema),
  carpetaDrive: carpetaDriveBorradorSchema.nullable().optional(),
  otraEntidad: z.boolean(),
});

/**
 * Quita los archivos que la limpieza diaria ya borró de Storage y lo avisa en
 * la conversación. La ficha y los mensajes se conservan.
 */
function sinArchivosVencidos(borrador: Borrador): Borrador {
  const subidas = borrador.archivos.flatMap((a) => a.subidoEn ?? []);
  if (!borradorVencido(subidas, Date.now())) return borrador;
  const aviso: Mensaje = {
    autor: "hugo",
    texto: `Los archivos que habías subido se borraron porque pasaron ${DIAS_BORRADOR} días sin crear el proyecto. Súbelos de nuevo para que queden en el expediente.`,
  };
  return { ...borrador, archivos: [], mensajes: borrador.mensajes.length > 0 ? [...borrador.mensajes, aviso] : [] };
}

export function leerBorrador(clave: string): Borrador | null {
  try {
    const resultado = esquema.safeParse(JSON.parse(localStorage.getItem(clave) ?? "null"));
    return resultado.success ? sinArchivosVencidos(resultado.data) : null;
  } catch {
    return null;
  }
}

export function guardarBorrador(clave: string, borrador: Borrador | null, informar?: (error: boolean) => void) {
  try {
    if (borrador) localStorage.setItem(clave, JSON.stringify(borrador));
    else localStorage.removeItem(clave);
    informar?.(false);
  } catch {
    informar?.(true);
  }
}
