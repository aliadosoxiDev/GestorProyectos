"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { guardarModalidad } from "./data/guardar-modalidad";
import { guardarIdMga } from "./data/guardar-id-mga";
import { inngest } from "@/inngest/client";
import { certificadosCancelados, certificadosSolicitados, revisionCertificadosSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { YA_NO_CORRE } from "@/lib/detencion";
import { agregarCertificado as agregarAlPaquete } from "./data/agregar-certificado";
import { descartarCertificado } from "./data/descartar-certificado";
import { detenerPaquete } from "./data/detener-paquete";
import { encolarCertificado } from "./data/encolar-certificado";
import { encolarCertificados } from "./data/encolar-certificados";
import { encolarPaquete } from "./data/encolar-paquete";
import { listarCertificados } from "./data/listar-certificados";
import { obtenerProyectoCertificados } from "./data/obtener-proyecto-certificados";
import { aprobarPlan } from "./data/aprobar-plan";
import { seleccionarDocumentos } from "./domain/seleccion";
import { ambitoNormalizado, certificadosDelProyecto } from "./domain/catalogo";
import { paqueteEnProceso, sinTerminar } from "./domain/estados";
import { conDatoDelEquipo, faltaIdMga } from "./domain/ficha-maestra";
import { lanzarPropuestaCertificados } from "./server/lanzar-certificados";
import { aprobacionSchema, type Aprobacion, agregarCertificadoSchema, certificadoDelProyectoSchema, completarMgaSchema, redactarCertificadosSchema, redactarFaltantesSchema, rehacerCertificadoSchema } from "./schemas";

const cambioModalidad = z.object({
  proyectoId: z.uuid(),
  modalidad: z.enum(MODALIDADES),
  anterior: z.enum(MODALIDADES).nullable(),
});

export async function confirmarModalidad(input: z.infer<typeof cambioModalidad>) {
  await requireUser();
  const { proyectoId, modalidad, anterior } = cambioModalidad.parse(input);
  if (paqueteEnProceso(await listarCertificados(proyectoId))) {
    return "Espera a que Hugo termine de preparar los certificados.";
  }
  if (!await guardarModalidad(proyectoId, modalidad, anterior)) {
    return "El proyecto cambió. Recarga la página para revisar la modalidad.";
  }
  refresh();
  return null;
}

/** El proyecto con los tipos del paquete, si hay. Falla si no existe, no lleva certificados o Hugo ya está trabajando. */
async function proyectoDisponible(proyectoId: string) {
  const proyecto = await obtenerProyectoCertificados(proyectoId);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  const { tipos, motivo } = certificadosDelProyecto(proyecto);
  if (motivo) throw new Error(motivo);
  const paquete = await listarCertificados(proyectoId);
  if (paqueteEnProceso(paquete)) throw new Error("Hugo ya está redactando certificados de este proyecto");
  return { proyecto, tipos, paquete };
}

/** El primer paso solo prepara la propuesta y el anexo. */
export async function redactarCertificados(input: { proyectoId: string; indicaciones?: string }) {
  await requireUser();
  const { proyectoId, indicaciones } = redactarCertificadosSchema.parse(input);
  // Quien toca el botón ve en la carpeta la propuesta que reemplaza.
  await lanzarPropuestaCertificados({ proyectoId, indicaciones: indicaciones || null, rehacer: true });
  refresh();
}

export async function confirmarCertificados(input: Aprobacion) {
  await requireUser();
  const entrada = aprobacionSchema.parse(input);
  const { proyectoId } = entrada;
  const { paquete } = await proyectoDisponible(proyectoId);
  const { plan } = paquete;
  if (!plan?.fichaMaestra || !plan.anexo || paquete.desactualizado) throw new Error("Prepara de nuevo el anexo antes de aprobar.");
  const { fichaMaestra, filas } = seleccionarDocumentos(plan.fichaMaestra, entrada);
  const huella = entrada.mga && fichaMaestra.huellaInterna ? await guardarIdMga(proyectoId, entrada.mga) : null;
  if (huella) fichaMaestra.huellaInterna = huella;
  const ids = await aprobarPlan(proyectoId, plan.updatedAt, fichaMaestra, filas, entrada.redacta === "claude");
  if (entrada.redacta !== "claude") await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: ids.map(f => f.id) }));
  refresh();
}

/** Detiene a Hugo mientras prepara el paquete o redacta. Los documentos que ya quedaron listos no cambian. */
export async function detenerCertificados(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const detenido = await detenerPaquete(id);
  if (detenido) {
    // Si no se puede avisar, la corrida se detiene sola al ver que los documentos ya no están en proceso.
    await inngest
      .send(certificadosCancelados.create({ proyectoId: id }))
      .catch((err: unknown) => console.warn("certificados: no se pudo avisar a Inngest que se cancelaron:", err));
  }
  refresh();
  return detenido ? undefined : { error: YA_NO_CORRE };
}

async function paqueteEditable(proyectoId: string) {
  const datos = await proyectoDisponible(proyectoId);
  const seleccion = datos.paquete.plan?.fichaMaestra?.seleccion;
  if (seleccion && !seleccion.aprobadas) throw new Error("Confirma la propuesta antes de redactar documentos individuales.");
  return datos;
}

/** El paquete confirmado y vigente, que es el único que se puede rehacer. */
async function paqueteVigente(proyectoId: string) {
  const datos = await paqueteEditable(proyectoId);
  if (datos.paquete.desactualizado) throw new Error("Cambiaron los datos o las fuentes del proyecto. Prepara otra propuesta.");
  return datos;
}

/**
 * Vuelve a redactar un documento del paquete, con el cambio que pida el equipo.
 * Si el cambio va en todos, se rehace el paquete sin pasar por otra propuesta.
 */
export async function rehacerCertificado(input: z.infer<typeof rehacerCertificadoSchema>) {
  await requireUser();
  const { proyectoId, certificadoId, cambio, todos } = rehacerCertificadoSchema.parse(input);
  const { paquete } = await paqueteVigente(proyectoId);

  let ids: string[];
  if (todos && cambio) {
    if (!paquete.plan) throw new Error("Prepara la propuesta antes de cambiar todos los documentos.");
    ids = (await encolarPaquete({ proyectoId, actualizado: paquete.plan.updatedAt, cambio })).map((f) => f.id);
  } else {
    const fila = await encolarCertificado({ proyectoId, id: certificadoId, cambio });
    if (!fila) throw new Error("Ese documento no está en el paquete");
    ids = [fila.id];
  }
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids }));
  refresh();
}

/** Redacta los documentos sin terminar de una categoría. Los que ya están listos no cambian. */
export async function redactarFaltantes(input: z.infer<typeof redactarFaltantesSchema>) {
  await requireUser();
  const { proyectoId, tipos } = redactarFaltantesSchema.parse(input);
  const { paquete } = await paqueteVigente(proyectoId);
  const faltan = paquete.certificados.filter((c) => !c.descartado && tipos.includes(c.tipo) && sinTerminar(c));
  const filas = await encolarCertificados({ proyectoId, ids: faltan.map((c) => c.id) });
  if (filas.length === 0) throw new Error("No quedan documentos por redactar en esta categoría.");
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: filas.map((f) => f.id) }));
  refresh();
}

/** Pone el ID MGA que faltaba al confirmar el paquete y rehace los documentos con él. */
export async function completarMga(input: z.infer<typeof completarMgaSchema>) {
  await requireUser();
  const { proyectoId, mga } = completarMgaSchema.parse(input);
  const { plan } = (await paqueteVigente(proyectoId)).paquete;
  if (!plan?.fichaMaestra || !faltaIdMga(plan.fichaMaestra)) throw new Error("El paquete ya tiene ID MGA. Actualiza la página.");
  const fichaMaestra = { ...plan.fichaMaestra, datos: conDatoDelEquipo(plan.fichaMaestra.datos, "ID MGA", mga, "Lo agregó el equipo después de confirmar") };
  const huella = fichaMaestra.huellaInterna ? await guardarIdMga(proyectoId, mga) : null;
  if (huella) fichaMaestra.huellaInterna = huella;
  const filas = await encolarPaquete({ proyectoId, actualizado: plan.updatedAt, fichaMaestra });
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: filas.map((f) => f.id) }));
  refresh();
}

/** Quita del paquete un documento que propuso Hugo, o lo devuelve. Su Word se queda en el expediente. */
export async function quitarCertificado(input: { proyectoId: string; certificadoId: string; quitar: boolean }) {
  await requireUser();
  const { proyectoId, certificadoId, quitar } = certificadoDelProyectoSchema.extend({ quitar: z.boolean() }).parse(input);
  const { tipos } = await paqueteEditable(proyectoId);

  const cambio = await descartarCertificado({ proyectoId, id: certificadoId, descartado: quitar, tipos: tipos.filter((t) => t.propuesto).map((t) => t.id) });
  if (!cambio) throw new Error("Ese documento va siempre en el paquete");
  await inngest.send(revisionCertificadosSolicitada.create({ proyectoId }));
  refresh();
}

/** El equipo agrega un documento al paquete (un alcalde, una cotización) y Hugo lo redacta. */
export async function agregarCertificado(input: { proyectoId: string; tipo: string; ambito: string }) {
  await requireUser();
  const { proyectoId, tipo: idTipo, ambito } = agregarCertificadoSchema.parse(input);
  const { proyecto, tipos, paquete } = await paqueteEditable(proyectoId);
  const tipo = tipos.find((t) => t.id === idTipo && t.propuesto);
  if (!tipo) throw new Error("Ese documento no aplica a este proyecto");

  if (paquete.desactualizado) throw new Error("Cambiaron los datos o las fuentes del proyecto. Prepara otra propuesta.");
  const normalizado = tipo.alcance === "municipio" ? ambitoNormalizado(ambito, proyecto.municipios) : ambito;
  if (!normalizado) throw new Error("El municipio no figura en la ficha del proyecto.");
  const fila = await agregarAlPaquete({
    proyectoId,
    tipo: tipo.id,
    ambito: normalizado,
    indicaciones: paquete.plan?.indicaciones ?? null,
  });
  await inngest.send(certificadosSolicitados.create({ proyectoId, planificar: false, ids: [fila.id] }));
  refresh();
}
