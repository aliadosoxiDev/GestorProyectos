import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { evaluaciones, formulaciones, ideaciones, modelosMga, presupuestos, resultadosRequisito, type CifraEstimadaFase, type EdicionFase, type Presupuesto } from "@/db/schema";
import { fotoArmado } from "@/features/presupuesto/domain/foto-armado";
import { aplicarEdicion, CAMPOS_ESTIMABLES, cifraDe, edicionCifraSchema, type EdicionEstimable } from "@/features/presupuesto/domain/edicion";
import { ideaEditable } from "@/features/ideacion/data/idea-editable";
import { revertirEdicion, soloCambiaNombre } from "@/features/ideacion/domain/edicion";
import { mismoValor } from "../domain/edicion";

type Transaccion = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Lleva un capítulo o un requisito de un lado de la edición al otro: de
 * `antes` a `despues` al guardar la respuesta de Hugo, y al revés al
 * deshacerla. Solo si la formulación o la evaluación sigue en revisión y lo
 * que hay ahora es lo que se espera encontrar: si alguien lo cambió después,
 * no se pisa. Bloquea la fila de la formulación o la evaluación.
 *
 * Un capítulo cambiado deja el PDF desactualizado hasta que se vuelve a armar:
 * mientras tanto el documento no se puede aprobar.
 *
 * El modelo MGA va entero, como un capítulo: solo si está como Hugo lo leyó
 * (o como lo dejó, al deshacer). Cada cambio sube su versión, así un
 * guardado del panel que lo leyó antes no lo pisa.
 *
 * Las cifras del presupuesto van una por una: se cambia solo lo que sigue
 * como Hugo lo leyó (vacío para un estimado, con su valor y su fuente para
 * una corrección) y se deshace solo lo que sigue como lo dejó Hugo. Devuelve
 * lo que se aplicó, o null si nada.
 *
 * Los campos de la ficha de la idea también se deshacen uno por uno, y en una
 * idea aprobada solo el nombre (`ideaEditable`). Guardarlos
 * va con el dictamen y las cuentas del turno, en `guardarIdeaDelTurno`.
 */
export async function cambiarEnSitio(tx: Transaccion, edicion: EdicionFase, hacia: "despues" | "antes"): Promise<EdicionFase | null> {
  if (edicion.tipo === "armado") return cambiarArmado(tx, edicion, hacia);
  if (edicion.tipo === "presupuesto") return cambiarPresupuesto(tx, edicion, hacia);
  if (edicion.tipo === "modelo") return cambiarModelo(tx, edicion, hacia);
  if (edicion.tipo === "idea") return hacia === "antes" ? revertirIdea(tx, edicion) : null;
  const esperado = hacia === "despues" ? edicion.antes : edicion.despues;
  const nuevo = hacia === "despues" ? edicion.despues : edicion.antes;

  if (edicion.tipo === "capitulo") {
    const [fila] = await tx
      .select({ estado: formulaciones.estado, documento: formulaciones.documento })
      .from(formulaciones)
      .where(eq(formulaciones.id, edicion.formulacionId))
      .for("update");
    if (fila?.estado !== "esperando_revision" || !fila.documento) return null;
    const posicion = fila.documento.capitulos.findIndex((c) => c.id === edicion.capitulo);
    if (posicion === -1 || !mismoValor(fila.documento.capitulos[posicion], esperado)) return null;
    const capitulos = fila.documento.capitulos.with(posicion, nuevo as typeof edicion.antes);
    await tx
      .update(formulaciones)
      .set({ documento: { ...fila.documento, capitulos }, edicionesDocumento: sql`${formulaciones.edicionesDocumento} + 1`, errorPdf: null })
      .where(eq(formulaciones.id, edicion.formulacionId));
    return edicion;
  }

  const [evaluacion] = await tx.select({ estado: evaluaciones.estado }).from(evaluaciones).where(eq(evaluaciones.id, edicion.evaluacionId)).for("update");
  if (evaluacion?.estado !== "esperando_revision") return null;
  const donde = and(eq(resultadosRequisito.evaluacionId, edicion.evaluacionId), eq(resultadosRequisito.codigo, edicion.codigo));
  const [resultado] = await tx
    .select({
      veredicto: resultadosRequisito.veredicto,
      justificacion: resultadosRequisito.justificacion,
      accionRequerida: resultadosRequisito.accionRequerida,
      documentosSoporte: resultadosRequisito.documentosSoporte,
      comprobaciones: resultadosRequisito.comprobaciones,
    })
    .from(resultadosRequisito)
    .where(donde)
    .for("update");
  if (!resultado) return null;
  const { comprobaciones, ...sinLista } = resultado;
  const conLista = (esperado as typeof edicion.antes).comprobaciones !== undefined;
  if (!mismoValor(conLista ? { ...sinLista, comprobaciones } : sinLista, esperado)) return null;
  await tx.update(resultadosRequisito).set(nuevo as typeof edicion.antes).where(donde);
  return edicion;
}

/** Dónde va una cifra guardada en un mensaje, si todavía es una cifra que se puede estimar. */
function ubicacion(c: CifraEstimadaFase): EdicionEstimable | null {
  const leida = edicionCifraSchema.safeParse(c.donde);
  if (!leida.success || !(CAMPOS_ESTIMABLES as readonly string[]).includes(leida.data.campo)) return null;
  return leida.data as EdicionEstimable;
}

async function cambiarPresupuesto(
  tx: Transaccion,
  edicion: Extract<EdicionFase, { tipo: "presupuesto" }>,
  hacia: "despues" | "antes",
): Promise<EdicionFase | null> {
  const [fila] = await tx
    .select({ presupuesto: presupuestos.presupuesto })
    .from(presupuestos)
    .where(eq(presupuestos.proyectoId, edicion.proyectoId))
    .for("update");
  if (!fila?.presupuesto) return null;

  let presupuesto: Presupuesto = fila.presupuesto;
  const aplicadas: CifraEstimadaFase[] = [];
  for (const cifra of edicion.cifras) {
    const donde = ubicacion(cifra);
    // Un lote de Claude se valida contra una sola versión. Dos cifras pueden
    // compartir la fuente (meses y valor mensual), también al deshacerlas.
    const actual = donde && cifraDe(cifra.fuente.claudePor ? fila.presupuesto : presupuesto, donde);
    if (!donde || !actual) continue;
    // Al guardar, solo si la cifra sigue como Hugo la leyó: vacía para un estimado, o con su valor y su
    // fuente para una corrección. Al deshacer, solo lo que sigue como lo dejó Hugo.
    const valorAntes = cifra.valorAntes ?? null;
    const sigue =
      hacia === "despues"
        ? actual.valor === valorAntes && (cifra.valorAntes === undefined || mismoValor(actual.fuente, cifra.antes))
        : actual.valor === donde.valor && mismoValor(actual.fuente, cifra.fuente);
    if (!sigue) continue;
    const cambiado =
      hacia === "despues" ? aplicarEdicion(presupuesto, donde, cifra.fuente) : aplicarEdicion(presupuesto, { ...donde, valor: valorAntes }, cifra.antes);
    if (!cambiado) continue;
    presupuesto = cambiado;
    aplicadas.push(cifra);
  }
  if (aplicadas.length === 0) return null;

  await tx
    .update(presupuestos)
    .set({ presupuesto, version: sql`${presupuestos.version} + 1` })
    .where(eq(presupuestos.proyectoId, edicion.proyectoId));
  return { ...edicion, cifras: aplicadas };
}

async function cambiarModelo(tx: Transaccion, edicion: Extract<EdicionFase, { tipo: "modelo" }>, hacia: "despues" | "antes"): Promise<EdicionFase | null> {
  const [fila] = await tx
    .select({ modelo: modelosMga.modelo })
    .from(modelosMga)
    .where(eq(modelosMga.proyectoId, edicion.proyectoId))
    .for("update");
  const esperado = hacia === "despues" ? edicion.antes : edicion.despues;
  if (!fila || !mismoValor(fila.modelo, esperado)) return null;
  await tx
    .update(modelosMga)
    .set({ modelo: hacia === "despues" ? edicion.despues : edicion.antes, version: sql`${modelosMga.version} + 1` })
    .where(eq(modelosMga.proyectoId, edicion.proyectoId));
  return edicion;
}

async function revertirIdea(tx: Transaccion, edicion: Extract<EdicionFase, { tipo: "idea" }>): Promise<EdicionFase | null> {
  const [fila] = await tx
    .select({ perfil: ideaciones.perfil })
    .from(ideaciones)
    .where(eq(ideaciones.id, edicion.ideacionId))
    .for("update");
  if (!fila?.perfil) return null;
  const { perfil, revertidos } = revertirEdicion(fila.perfil, edicion.cambios);
  if (revertidos.length === 0) return null;
  const guardada = await tx
    .update(ideaciones)
    .set({ perfil })
    .where(and(eq(ideaciones.id, edicion.ideacionId), ideaEditable(soloCambiaNombre(fila.perfil, perfil))))
    .returning({ id: ideaciones.id });
  if (guardada.length === 0) return null;
  return { ...edicion, cambios: revertidos };
}

/** Al deshacer el primer armado queda la fila vacía para no reutilizar una versión antigua. */
async function cambiarArmado(tx: Transaccion, edicion: Extract<EdicionFase, { tipo: "armado" }>, hacia: "antes" | "despues"): Promise<EdicionFase | null> {
  const { proyectoId, versionAntes, copias } = edicion;
  if (!copias) return null;
  const [fila] = await tx.select().from(presupuestos).where(eq(presupuestos.proyectoId, proyectoId)).for("update");
  const version = hacia === "despues" ? versionAntes : versionAntes + 1;
  const esperado = hacia === "despues" ? copias.antes : copias.despues;
  if (fila?.estado === "armando" || (fila?.version ?? 0) !== version || !mismoValor(fotoArmado(fila), esperado)) return null;
  const nueva = copias[hacia];
  const cambios = {
    ...nueva,
    version: version + 1,
    armandoDesde: nueva.armandoDesde ? new Date(nueva.armandoDesde) : null,
    finalizadoEn: nueva.finalizadoEn ? new Date(nueva.finalizadoEn) : null,
  };
  if (fila) {
    await tx.update(presupuestos).set(cambios).where(eq(presupuestos.id, fila.id));
  } else {
    // Puede haberse solicitado el primer armado de Hugo desde la lectura.
    const [creada] = await tx
      .insert(presupuestos)
      .values({ proyectoId, ...cambios })
      .onConflictDoNothing({ target: presupuestos.proyectoId })
      .returning({ id: presupuestos.id });
    if (!creada) return null;
  }
  return edicion;
}
