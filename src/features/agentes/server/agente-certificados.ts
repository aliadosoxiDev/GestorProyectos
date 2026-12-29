import "server-only";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { certificadosDelProyecto, firmaCertificado, nombreCertificado, tipoCertificado } from "@/features/certificados/domain/catalogo";
import { esperaAClaude } from "@/features/certificados/domain/entrega";
import { paqueteEnProceso } from "@/features/certificados/domain/estados";
import { etapaPropuesta, motivoParaNoPreparar } from "@/features/certificados/domain/preparar";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { motivoProyectoCerrado } from "../domain/fases";
import type { registroAccion } from "./conversar-fase";

/** Holgado: pasarse rechaza la llamada y gasta un paso. */
const MAX_INDICACIONES = 8000;

/** Lo que Hugo hace con los certificados de la entidad, en cualquier hilo del proyecto. */
export const TAREAS_CERTIFICADOS = `Con los certificados de la entidad territorial y las solicitudes de cotización (carpeta Certificados). Abajo, en CERTIFICADOS DE LA ENTIDAD, está si el proyecto tiene paquete y en qué va:
- Si tiene paquete, los certificados salen de ahí y de ningún otro lado. Cuando el equipo pida hacer, armar o redactar los certificados, propón preparar el paquete con prepararCertificados: queda como tarjeta y, al confirmarla una persona, se arma el anexo de sedes o activos y la lista de documentos que van. Después el equipo confirma esa lista en la carpeta Certificados y ahí se redactan los Word. No los hagas con generarDocumento, tampoco como borrador: quedarían dos versiones del mismo certificado, y la suelta sale sin el anexo ni la revisión cruzada. Si piden uno solo, es lo mismo: sale del paquete.
- En esa respuesta di qué documentos van siempre, cuáles dependen del expediente y qué dato del expediente puede frenar una firma. No des por descartado un documento que depende del expediente: eso lo decide la propuesta al leerlo.
- En qué va el paquete lo dice solo esa sección. Si la memoria u otro chat cuentan que ya se hicieron certificados sueltos, que quedó una tarjeta o que un certificado no aplica, eso no cambia nada: propón el paquete aquí, avisa que los sueltos no se firman y no repitas como hecho lo que descartaron.
- Si ya hay una propuesta por confirmar o un paquete confirmado, no lo vuelvas a preparar: di en qué va y qué le toca al equipo en la carpeta.
- Si no tiene paquete, puedes hacer el borrador con generarDocumento. Di en tu respuesta que es una copia de trabajo. La carpeta Certificados todavía no los redacta en esa modalidad: no digas que la versión oficial sale de ahí ni ofrezcas preparar el paquete.
- Si falta la modalidad, todavía no se sabe si hay paquete: dilo y pide que la elijan y la guarden en la carpeta Certificados antes de armar certificados.`;

/** Lo que cambia mientras el proyecto está en Ideación: el paquete sale de datos que todavía se mueven. */
const EN_IDEACION = `El paquete también se puede preparar en Ideación, antes de aprobar la idea: si el equipo lo pide, usa prepararCertificados en ese mismo turno y no lo dejes para después. No lo propongas por tu cuenta en esta etapa. Di en una frase que, al aprobar la idea o pasar a Estructuración, la propuesta queda desactualizada y hay que prepararla otra vez.`;

type Paquete = Pick<ContextoFase, "certificados"> & { proyecto: Pick<ContextoFase["proyecto"], "modalidad"> };

/** Lo que hace falta para proponerlo: además del paquete, si el proyecto sigue abierto y tiene expediente. */
export type ContextoCertificados = Paquete & { proyecto: Pick<ContextoFase["proyecto"], "modalidad" | "estado">; documentos: readonly unknown[] };

const ESTADO = { pendiente: "En cola", redactando: "Redactándose", listo: "Redactados", fallido: "Con error, hay que rehacerlos" } as const;

/** El paquete de certificados como lo lee Hugo: qué documentos lleva, en qué va y qué sigue. */
export function seccionCertificados({ proyecto, certificados: paquete }: Paquete): string {
  const cabecera = "=== CERTIFICADOS DE LA ENTIDAD (carpeta Certificados) ===";
  const { tipos, motivo } = certificadosDelProyecto(proyecto);
  if (!proyecto.modalidad) return `${cabecera}\nFalta la modalidad del proyecto. ${motivo}`;
  if (motivo) return `${cabecera}\nEl proyecto no tiene paquete en la carpeta. ${motivo}`;

  const linea = (t: (typeof tipos)[number]) => `- ${t.nombre}. ${firmaCertificado(t)}`;
  const vigentes = paquete.certificados.filter((c) => !c.descartado);
  const nombres = (estado: keyof typeof ESTADO) =>
    vigentes.flatMap((c) => {
      const tipo = c.estado === estado && !esperaAClaude(c) ? tipoCertificado(c.tipo) : undefined;
      return tipo ? [nombreCertificado(tipo, c.ambito)] : [];
    });
  const enClaude = vigentes.filter(esperaAClaude).flatMap((c) => tipoCertificado(c.tipo) ? [nombreCertificado(tipoCertificado(c.tipo)!, c.ambito)] : []);
  const porEstado = (Object.keys(ESTADO) as (keyof typeof ESTADO)[]).flatMap((e) => {
    const lista = nombres(e);
    return lista.length > 0 ? [`${ESTADO[e]} (${lista.length}): ${lista.join(", ")}.`] : [];
  });

  return [
    cabecera,
    "El proyecto tiene paquete en la carpeta.",
    `Van siempre:\n${tipos.filter((t) => !t.propuesto).map(linea).join("\n")}`,
    `Dependen del expediente:\n${tipos.filter((t) => t.propuesto).map(linea).join("\n")}`,
    `En qué va: ${enQueVa(paquete)}`,
    ...porEstado,
    ...(enClaude.length > 0 ? [`El equipo los va a redactar en Claude, no hay error (${enClaude.length}): ${enClaude.join(", ")}.`] : []),
  ].join("\n");
}

function enQueVa(paquete: Paquete["certificados"]): string {
  if (paqueteEnProceso(paquete)) return "Hugo está trabajando en el paquete ahora.";
  switch (etapaPropuesta(paquete)) {
    case "por_confirmar":
      return "hay una propuesta lista que espera que el equipo la confirme en la carpeta. Sin eso no se redacta nada.";
    case "confirmada":
      return "el equipo confirmó la propuesta. Lo que falte se redacta o se rehace en la carpeta.";
    case "desactualizada":
      return "cambiaron los datos o los documentos de donde salió la propuesta: hay que preparar otra.";
    case "ninguna":
      return paquete.plan?.estado === "fallido"
        ? `la última propuesta no terminó: ${paquete.plan.error ?? "sin detalle"}. Hay que prepararla otra vez.`
        : "nadie ha preparado la propuesta todavía.";
  }
}

/** Por qué Hugo no puede proponer el paquete aunque se lo pidan, o null. Una propuesta vigente no cuenta: se puede rehacer. */
export const motivoSinCertificados = ({ proyecto, certificados }: Paquete): string | null =>
  motivoParaNoPreparar({ modalidad: proyecto.modalidad, paquete: certificados, rehacer: true });

export function herramientasCertificados(contexto: ContextoCertificados, registro: ReturnType<typeof registroAccion>) {
  return {
    prepararCertificados: tool({
      description:
        "Propone preparar el paquete de certificados de la entidad y solicitudes de cotización: queda como tarjeta bajo tu respuesta y, cuando una persona la confirma, se arma el anexo y la lista de documentos que van. Tarda unos minutos. " +
        "Los Word se redactan después, cuando el equipo confirme esa lista en la carpeta Certificados. Úsala cuando pidan hacer, armar o redactar certificados.",
      inputSchema: z.object({
        dichoPorElEquipo: z
          .string()
          .max(MAX_INDICACIONES)
          .optional()
          .describe("Lo que el equipo escribió en este chat para los certificados (quién firma, el nombre oficial, un documento que manda), con sus palabras. Manda sobre el expediente al redactar: no pongas cifras, resúmenes ni conclusiones tuyas o de la memoria. Si el equipo solo pidió los certificados, no lo llenes."),
        rehacer: z.boolean().optional().describe("true solo si el equipo pidió reemplazar una propuesta o un paquete que sigue vigente."),
      }),
      execute: async ({ dichoPorElEquipo, rehacer = false }) => {
        const { proyecto, certificados, documentos } = contexto;
        const cerrado = motivoProyectoCerrado(proyecto.estado);
        if (cerrado) return { error: cerrado };
        if (documentos.length === 0) return { error: "El expediente no tiene documentos: no hay de dónde armar los certificados." };
        const motivo = motivoParaNoPreparar({ modalidad: proyecto.modalidad, paquete: certificados, rehacer });
        if (motivo) return { error: motivo };
        return registro.anotar({ tipo: "preparar_certificados", indicaciones: dichoPorElEquipo?.trim() || null, ...(rehacer ? { forzar: true } : {}) });
      },
    }),
  };
}

/**
 * Los certificados para un turno de Ideación, que tiene sus propias
 * instrucciones: qué hace Hugo con ellos, en qué va el paquete y la
 * herramienta, si ahora se puede usar.
 */
export function certificadosEnIdeacion(contexto: ContextoCertificados, registro: ReturnType<typeof registroAccion>): { instrucciones: string; seccion: string; herramientas: ToolSet } {
  return {
    instrucciones: `${TAREAS_CERTIFICADOS}\n\n${EN_IDEACION}`,
    seccion: seccionCertificados(contexto),
    herramientas: motivoSinCertificados(contexto) ? {} : herramientasCertificados(contexto, registro),
  };
}
