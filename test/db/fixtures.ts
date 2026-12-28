/**
 * Datos mínimos para los tests contra Postgres. Cada función crea una fila con
 * lo justo para que las consultas reales la acepten.
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { evaluaciones, evaluacionVersiones, proyectos, requisitos, type DocumentoRequisito, type EstadoProyecto, type EtapaRequisito, type FaseProyecto, type LineaInversion, type OpcionVinculacion } from "@/db/schema";

/** Un usuario en `auth.users`, que en la app crea Supabase Auth. */
export async function crearUsuario(): Promise<string> {
  const id = randomUUID();
  await db.execute(sql`insert into auth.users (id) values (${id})`);
  return id;
}

export async function crearProyecto(
  datos: {
    nombre?: string;
    nombreCorto?: string;
    estado?: EstadoProyecto;
    creadoPor?: string;
    opcion?: OpcionVinculacion;
    fase?: FaseProyecto;
    lineaInversion?: LineaInversion;
    tipologia?: string;
    departamento?: string;
    municipios?: string[];
  } = {},
) {
  const [proyecto] = await db
    .insert(proyectos)
    // Clasificado como un proyecto ya estructurado. La BD lo deja en null solo en ideación.
    .values({
      nombre: "Reconstrucción del puente",
      entidad: "Municipio de Prueba",
      modalidad: "oxi_reconstruccion",
      opcion: "fiducia",
      fase: "factibilidad",
      ...datos,
    })
    .returning();
  return proyecto;
}

export async function crearRequisitos(
  codigos: {
    codigo: string;
    activo?: boolean;
    opcion?: OpcionVinculacion;
    fase?: FaseProyecto;
    documento?: DocumentoRequisito;
    exigibleDesde?: EtapaRequisito;
    exceptuable?: boolean;
  }[],
) {
  return db
    .insert(requisitos)
    .values(
      codigos.map(({ codigo, activo = true, opcion, fase, documento, exigibleDesde, exceptuable }, i) => ({
        modalidad: "oxi_reconstruccion" as const,
        opcion,
        fase,
        codigo,
        nombre: `Requisito ${codigo}`,
        descripcion: "Soporte de prueba",
        categoria: "General",
        documento: documento ?? ("mga" as const),
        orden: i,
        activo,
        exigibleDesde,
        exceptuable,
      })),
    )
    .returning();
}

export async function crearEvaluacion(proyectoId: string) {
  const [evaluacion] = await db.insert(evaluaciones).values({ proyectoId }).returning();
  return evaluacion;
}

/** Un documento del expediente con su versión 1, como lo deja una subida. */
export async function crearDocumentoConVersion(proyectoId: string, nombre = "soporte.pdf", sha256: string | null = null) {
  return crearDocumento({
    proyectoId,
    nombre,
    storagePath: `${proyectoId}/${randomUUID()}-${nombre}`,
    mimeType: "application/pdf",
    tamanoBytes: 120,
    sha256,
    subidoPor: null,
  });
}

/** Registra que una evaluación leyó una versión. */
export async function citarVersion(evaluacionId: string, versionId: string, nombre = "soporte.pdf") {
  await db.insert(evaluacionVersiones).values({ evaluacionId, versionId, nombre, leida: true });
}
