import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, versionesDocumento } from "@/db/schema";
import { esDepartamental } from "../domain/catalogo";
import { listarCertificados } from "./listar-certificados";

/** Usa las versiones evaluadas por el panel, incluso si se publica otra mientras se arma el ZIP. */
export async function archivosDelPaquete(proyectoId: string) {
  const [proyecto, paquete] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId), columns: { entidad: true, municipios: true } }),
    listarCertificados(proyectoId),
  ]);
  if (!proyecto) return null;
  const { plan, control, certificados } = paquete;
  const anexo = plan?.anexo;
  const activos = certificados.filter(c => !c.descartado && c.estado === "listo" && c.documento && c.documento.versionId === c.versionGeneradaId);
  const ids = activos.map(c => c.documento!.versionId);
  if (anexo) ids.push(anexo.versionId);
  const versiones = ids.length ? await db.select({ id: versionesDocumento.id, ruta: versionesDocumento.storagePath })
    .from(versionesDocumento).where(inArray(versionesDocumento.id, ids)) : [];
  const rutas = new Map(versiones.map(v => [v.id, v.ruta]));
  const archivos = activos.map(c => ({ tipo: c.tipo, ambito: c.ambito, creado: c.createdAt, storagePath: rutas.get(c.documento!.versionId)! }));
  const departamental = esDepartamental(proyecto);
  // Los impedimentos no dejan armar el ZIP. Los bloqueos del control son avisos para antes de enviar.
  const impedimentos: string[] = [];
  if (ids.some(id => !rutas.has(id))) impedimentos.push("Faltan archivos del paquete.");
  if (plan?.fichaMaestra?.control && departamental !== plan.fichaMaestra.control.departamental) impedimentos.push("Cambió la entidad. Vuelve a redactar el paquete.");
  const bloqueos = [...control.bloqueos, ...impedimentos];
  return { proyecto, departamental, bloqueos, impedimentos, archivos, anexo: anexo ? { nombre: anexo.nombre, storagePath: rutas.get(anexo.versionId)! } : null };
}
