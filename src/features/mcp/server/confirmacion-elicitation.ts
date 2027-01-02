import "server-only";
import { createHash, createHmac } from "node:crypto";
import {
  acceptedContent,
  CLIENT_CAPABILITIES_META_KEY,
  createRequestStateCodec,
  inputRequired,
  inputResponse,
  type RequestStateCodec,
  type ServerContext,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import type { CambioAlcance, FichaMaestra } from "@/db/schema";
import { env } from "@/env";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { porMunicipio, sigueVigente, totalesPorComponente } from "@/features/alcance/domain/alcance";
import { confirmarCambioDe } from "@/features/alcance/server/confirmar-cambio";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { obtenerProyectoCertificados } from "@/features/certificados/data/obtener-proyecto-certificados";
import { CERTIFICADOS_OXI_R, certificadosDelProyecto } from "@/features/certificados/domain/catalogo";
import { paqueteEnProceso } from "@/features/certificados/domain/estados";
import { confirmarCertificadosDe } from "@/features/certificados/server/confirmar-certificados";
import type { Aprobacion } from "@/features/certificados/schemas";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { deProyecto, type HerramientaMcp } from "./herramienta-mcp";

/** Tope de texto del formulario: si lo que hay que mostrar no cabe, se confirma en la app. */
export const MAX_MENSAJE_FORMULARIO = 3500;
const TTL_ESTADO_SEGUNDOS = 300;
const CLAVE_ELICIT = "confirmar";

const confirmacionFormularioSchema = z.object({
  confirmar: z.boolean().describe("Marca esta casilla para confirmar."),
});

type EstadoCambioAlcance = {
  tipo: "alcance";
  usuarioId: string;
  proyectoId: string;
  propuestaId: string;
  version: string;
  huella: string;
};

type EstadoPaqueteCertificados = {
  tipo: "certificados";
  usuarioId: string;
  proyectoId: string;
  propuestaId: string;
  version: string;
  aprobacion: Omit<Aprobacion, "proyectoId" | "version" | "redacta">;
};

/** El formulario con las preguntas de Hugo (`formulario-preguntas-idea.ts`). */
type EstadoPreguntasIdea = {
  tipo: "preguntas";
  usuarioId: string;
  proyectoId: string;
  propuestaId: string;
  version: string;
};

export type EstadoConfirmacion = EstadoCambioAlcance | EstadoPaqueteCertificados | EstadoPreguntasIdea;

/** Deriva una clave HMAC-SHA256 de 32 bytes del secreto existente del servidor (`SUPABASE_SECRET_KEY`). */
export function crearCodecEstado(ttlSeconds = TTL_ESTADO_SEGUNDOS): RequestStateCodec<EstadoConfirmacion> {
  const clave = createHmac("sha256", env.SUPABASE_SECRET_KEY).update("hugo:mcp:request-state:v1").digest();
  return createRequestStateCodec<EstadoConfirmacion>({
    key: clave,
    ttlSeconds,
    bind: (ctx) => `${ctx.mcpReq.method}\0${String(ctx.http?.authInfo?.extra?.usuarioId ?? "")}`,
  });
}

/**
 * Comprueba en cada llamada si el cliente declaró soporte de formularios (elicitation.form).
 * En protocolo 2025 (sin envelope) o sin capacidad `elicitation.form`, pedir un formulario haría que el SDK responda 400.
 */
export function clienteAdmiteFormularios(ctx?: ServerContext): boolean {
  const envelope = ctx?.mcpReq?.envelope as Record<string, unknown> | undefined;
  const caps = envelope?.[CLIENT_CAPABILITIES_META_KEY] as { elicitation?: Record<string, unknown> } | undefined;
  if (!caps?.elicitation || typeof caps.elicitation !== "object") return false;
  const e = caps.elicitation;
  return e.form !== undefined || (e.form === undefined && e.url === undefined);
}

export const huellaTexto = (texto: string) => createHash("sha256").update(texto).digest("hex").slice(0, 16);

/** Colapsa saltos de línea para que ningún campo imite secciones del formulario. */
export const unaLinea = (texto: string) => texto.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

function nombreUsuarioDe(ctx?: ServerContext): string {
  const nombre = ctx?.http?.authInfo?.extra?.usuarioNombre;
  return typeof nombre === "string" && nombre.trim() ? nombre.trim() : "Usuario";
}

/**
 * Las sedes que entran, por municipio y con sus totales. La primera carga de un alcance trae cientos y una por una no
 * caben. La app también las muestra agrupadas. Lo que sale o cambia nunca se resume: ahí un error borra algo que había.
 */
function resumenDeEntradas(entran: CambioAlcance["diferencia"]["entran"], enlace: string): string[] {
  const totales = totalesPorComponente(entran).map((t) => {
    const aparte = [t.sinCantidad > 0 && `${t.sinCantidad} sin cantidad definida`, t.porConfirmar > 0 && `${t.porConfirmar} por confirmar`].filter(Boolean).join(", ");
    return `- ${unaLinea(t.nombre)}: ${t.cantidad} en ${t.activos}${aparte ? ` (${aparte})` : ""}`;
  });
  return [
    `Entran (${entran.length}), resumidas por municipio:`,
    ...porMunicipio(entran).map((m) => `- ${unaLinea(m.municipio)}: ${m.activos.length}`),
    ...(totales.length > 0 ? ["Lo que reciben en total:", ...totales] : []),
    `Esto es un resumen y no nombra cada una. La lista completa está en ${enlace}`,
  ];
}

/** Todo el cambio, una línea por sede. Con `resumirEn`, el enlace a la lista completa, las que entran van resumidas. */
function textoCambioAlcance(cambio: CambioAlcance, resumirEn?: string): string {
  const lineas: string[] = [
    "Confirmar cambio de alcance",
    `Motivo: ${unaLinea(cambio.motivo)}`,
    `Fuente: ${unaLinea(cambio.fuente)}`,
  ];
  const { municipios, entran, salen, cambian } = cambio.diferencia;
  if (municipios) {
    lineas.push(`Municipios antes: ${municipios.antes.map(unaLinea).join(", ") || "(ninguno)"}`);
    lineas.push(`Municipios después: ${municipios.despues.map(unaLinea).join(", ") || "(ninguno)"}`);
  }
  if (entran.length > 0 && resumirEn) {
    lineas.push(...resumenDeEntradas(entran, resumirEn));
  } else if (entran.length > 0) {
    lineas.push(`Entran (${entran.length}):`);
    for (const a of entran) {
      const comps = a.componentes.map((c) => `${unaLinea(c.nombre)}: ${c.cantidad ?? "por definir"}`).join(", ");
      lineas.push(`- [${unaLinea(a.codigo)}] ${unaLinea(a.nombre)} (${unaLinea(a.municipio)})${comps ? ` -> ${comps}` : ""}`);
    }
  }
  if (salen.length > 0) {
    lineas.push(`Salen (${salen.length}):`);
    for (const a of salen) {
      lineas.push(`- [${unaLinea(a.codigo)}] ${unaLinea(a.nombre)} (${unaLinea(a.municipio)})`);
    }
  }
  if (cambian.length > 0) {
    lineas.push(`Cambian (${cambian.length}):`);
    for (const a of cambian) {
      const detalle = a.campos
        .map((c) => `${unaLinea(c.campo)}: ${unaLinea(c.antes ?? "(vacío)")} -> ${unaLinea(c.despues ?? "(vacío)")}`)
        .join(", ");
      lineas.push(`- [${unaLinea(a.codigo)}] ${unaLinea(a.nombre)} (${unaLinea(a.municipio)}): ${detalle}`);
    }
  }
  if (cambio.avisos.length > 0) {
    lineas.push(`Avisos: ${cambio.avisos.map(unaLinea).join(" | ")}`);
  }
  return lineas.join("\n");
}

function resumenAprobacionCertificados(
  fichaMaestra: FichaMaestra,
): { aprobacion: Omit<Aprobacion, "proyectoId" | "version" | "redacta">; texto: string } | { error: string } {
  const { seleccion, control } = fichaMaestra;
  if (!seleccion) return { error: "La propuesta todavía no tiene lista de documentos." };
  if (seleccion.aprobadas) return { error: "El paquete de certificados ya fue confirmado." };
  if (!control || control.errores.length > 0) {
    return { error: `El anexo tiene errores que deben corregirse antes de confirmar: ${control?.errores.join("; ") ?? "sin control"}.` };
  }

  const dato = (campo: string) => fichaMaestra.datos.find((d) => d.campo === campo)?.valor?.trim() ?? "";
  const nombre = dato("Nombre del proyecto");
  if (!nombre) return { error: "Falta el nombre del proyecto en la ficha maestra. Confírmalo en la app." };
  const mgaCrudo = dato("ID MGA");
  const mga = /^\d{1,20}$/.test(mgaCrudo) ? mgaCrudo : "";

  const propuestas = seleccion.propuestas;
  const deTipo = (tipo: "alcalde" | "sectorial" | "etnico" | "cotizacion") =>
    propuestas.filter((p) => p.tipo === tipo).map((p) => p.ambito);

  const fijos = CERTIFICADOS_OXI_R.filter((t) => !t.propuesto).map((t) => t.nombre);
  const alcaldes = deTipo("alcalde");
  const sectorial = deTipo("sectorial");
  const etnico = deTipo("etnico");
  const cotizacion = deTipo("cotizacion");

  const lineas: string[] = [
    "Confirmar paquete de certificados para redactar en Claude",
    `Nombre del proyecto: ${unaLinea(nombre)}`,
    `ID MGA: ${unaLinea(mga) || "(sin ID MGA, quedará por completar)"}`,
    `Versión del anexo: ${unaLinea(fichaMaestra.versionAnexo ?? "")}`,
    `Documentos fijos (${fijos.length}): ${fijos.map(unaLinea).join(", ")}`,
    ...(alcaldes.length > 0 ? [`Alcaldes (${alcaldes.length}): ${alcaldes.map(unaLinea).join(", ")}`] : []),
    ...(sectorial.length > 0 ? [`Secretarías (${sectorial.length}): ${sectorial.map(unaLinea).join(", ")}`] : []),
    ...(etnico.length > 0 ? [`Planes de vida o etnodesarrollo (${etnico.length}): ${etnico.map(unaLinea).join(", ")}`] : []),
    ...(cotizacion.length > 0 ? [`Solicitudes de cotización (${cotizacion.length}): ${cotizacion.map(unaLinea).join(", ")}`] : []),
    "Al confirmar, el paquete queda listo para redactarse en Claude uno por uno (no lanza a Hugo).",
  ];

  return {
    aprobacion: { nombre, mga, sectorial, etnico, cotizacion, exclusiones: "" },
    texto: lineas.join("\n"),
  };
}

async function ejecutarConfirmarCambioAlcance(
  proyectoId: string,
  entrada: { cambioId?: string },
  usuarioId: string,
  ctx: ServerContext | undefined,
  origen: string,
  codec: RequestStateCodec<EstadoConfirmacion>,
) {
  const enlace = `${origen}${rutaEscritorio(proyectoId, "alcance")}`;
  if (!clienteAdmiteFormularios(ctx)) {
    return {
      confirmado: false,
      motivo: "Este cliente no admite formularios de confirmación en el chat. Confirma el cambio de alcance en la app.",
      enlace,
    };
  }

  const respuesta = inputResponse(ctx?.mcpReq?.inputResponses, CLAVE_ELICIT);
  const estado = ctx?.mcpReq?.requestState<EstadoConfirmacion>();

  // Segunda vuelta: ya respondió el formulario.
  if (respuesta.kind !== "missing") {
    if (respuesta.kind !== "elicit") {
      return { confirmado: false, error: "Respuesta de confirmación no válida.", enlace };
    }
    if (respuesta.action !== "accept") {
      return {
        confirmado: false,
        accion: respuesta.action,
        mensaje: "No se confirmó el cambio de alcance. Nada cambió en el proyecto.",
        enlace,
      };
    }
    const contenido = acceptedContent(ctx?.mcpReq?.inputResponses, CLAVE_ELICIT, confirmacionFormularioSchema);
    if (contenido?.confirmar !== true) {
      return {
        confirmado: false,
        mensaje: "No se marcó la casilla de confirmación. Nada cambió en el proyecto.",
        enlace,
      };
    }
    if (!estado || estado.tipo !== "alcance" || estado.usuarioId !== usuarioId || estado.proyectoId !== proyectoId) {
      return {
        confirmado: false,
        error: "La solicitud de confirmación ya no corresponde a este proyecto o usuario. Pídela de nuevo.",
        enlace,
      };
    }

    // Revisa de nuevo en la base que siga siendo exactamente el mismo cambio y revisión.
    const [cambios, alcance] = await Promise.all([listarCambiosAlcance(proyectoId), obtenerAlcance(proyectoId)]);
    const cambio = cambios.find((c) => c.id === estado.propuestaId);
    const revisionActual = alcance?.revision ?? 0;
    if (!cambio || cambio.estado !== "pendiente") {
      return { confirmado: false, error: "Alguien ya confirmó o descartó este cambio.", enlace };
    }
    if (String(revisionActual) !== estado.version || huellaTexto(textoCambioAlcance(cambio)) !== estado.huella) {
      return {
        confirmado: false,
        error: "La propuesta o el alcance cambiaron mientras confirmabas. Revisa de nuevo antes de confirmar.",
        enlace,
      };
    }

    const fallo = await confirmarCambioDe({
      proyectoId,
      cambioId: cambio.id,
      usuario: { id: usuarioId, nombre: nombreUsuarioDe(ctx) },
    });
    if (fallo) return { confirmado: false, error: fallo.error, enlace };
    return {
      confirmado: true,
      cambioId: cambio.id,
      mensaje: "Cambio de alcance confirmado y guardado.",
      enlace,
    };
  }

  // Primera vuelta: prepara el detalle completo y solicita confirmación con formulario.
  const [cambios, alcance] = await Promise.all([listarCambiosAlcance(proyectoId), obtenerAlcance(proyectoId)]);
  const pendientes = cambios.filter((c) => c.estado === "pendiente");
  if (pendientes.length === 0) {
    return { confirmado: false, error: "No hay cambios de alcance pendientes por confirmar.", enlace };
  }
  const cambio = entrada.cambioId
    ? pendientes.find((c) => c.id === entrada.cambioId)
    : pendientes.length === 1
      ? pendientes[0]
      : undefined;
  if (!cambio) {
    return {
      confirmado: false,
      error: entrada.cambioId
        ? "Ese cambio de alcance no existe o ya se resolvió."
        : "Hay varios cambios de alcance pendientes. Indica el cambioId que quieres confirmar.",
      pendientes: pendientes.map((c) => ({ cambioId: c.id, motivo: c.motivo, fuente: c.fuente })),
      enlace,
    };
  }

  const estadoActual = alcance ?? { activos: [], revision: 0 };
  if (!sigueVigente(cambio, estadoActual)) {
    return {
      confirmado: false,
      error: "El alcance cambió después de esta propuesta. Descártala en la app y propón el cambio de nuevo.",
      enlace,
    };
  }

  const completo = textoCambioAlcance(cambio);
  const mensaje = completo.length <= MAX_MENSAJE_FORMULARIO ? completo : textoCambioAlcance(cambio, enlace);
  if (mensaje.length > MAX_MENSAJE_FORMULARIO) {
    return {
      confirmado: false,
      motivo: "El cambio de alcance es demasiado largo para el formulario del chat, aun con las sedes que entran resumidas por municipio. Confírmalo en la app.",
      enlace,
    };
  }

  const requestState = await codec.mint(
    {
      tipo: "alcance",
      usuarioId,
      proyectoId,
      propuestaId: cambio.id,
      version: String(estadoActual.revision),
      // Del detalle completo, no del resumen: cambiar una sede por otra del mismo municipio también cuenta.
      huella: huellaTexto(completo),
    },
    ctx,
  );

  return inputRequired({
    inputRequests: {
      [CLAVE_ELICIT]: inputRequired.elicit({
        message: mensaje,
        requestedSchema: confirmacionFormularioSchema,
      }),
    },
    requestState,
  });
}

async function ejecutarConfirmarPaqueteCertificados(
  proyectoId: string,
  usuarioId: string,
  ctx: ServerContext | undefined,
  origen: string,
  codec: RequestStateCodec<EstadoConfirmacion>,
) {
  const enlace = `${origen}${rutaEscritorio(proyectoId, "certificados")}`;
  if (!clienteAdmiteFormularios(ctx)) {
    return {
      confirmado: false,
      motivo: "Este cliente no admite formularios de confirmación en el chat. Confirma el paquete en la carpeta Certificados de la app.",
      enlace,
    };
  }

  const respuesta = inputResponse(ctx?.mcpReq?.inputResponses, CLAVE_ELICIT);
  const estado = ctx?.mcpReq?.requestState<EstadoConfirmacion>();

  // Segunda vuelta: ya respondió el formulario.
  if (respuesta.kind !== "missing") {
    if (respuesta.kind !== "elicit") {
      return { confirmado: false, error: "Respuesta de confirmación no válida.", enlace };
    }
    if (respuesta.action !== "accept") {
      return {
        confirmado: false,
        accion: respuesta.action,
        mensaje: "No se confirmó el paquete de certificados. Nada cambió en el proyecto.",
        enlace,
      };
    }
    const contenido = acceptedContent(ctx?.mcpReq?.inputResponses, CLAVE_ELICIT, confirmacionFormularioSchema);
    if (contenido?.confirmar !== true) {
      return {
        confirmado: false,
        mensaje: "No se marcó la casilla de confirmación. Nada cambió en el proyecto.",
        enlace,
      };
    }
    if (!estado || estado.tipo !== "certificados" || estado.usuarioId !== usuarioId || estado.proyectoId !== proyectoId) {
      return {
        confirmado: false,
        error: "La solicitud de confirmación ya no corresponde a este proyecto o usuario. Pídela de nuevo.",
        enlace,
      };
    }

    // Revisa de nuevo en BD antes de guardar.
    const paquete = await listarCertificados(proyectoId);
    const { plan } = paquete;
    if (
      !plan?.fichaMaestra ||
      !plan.anexo ||
      paquete.desactualizado ||
      plan.updatedAt.toISOString() !== estado.propuestaId ||
      plan.fichaMaestra.versionAnexo !== estado.version
    ) {
      return {
        confirmado: false,
        error: "La propuesta del paquete de certificados cambió mientras confirmabas. Revisa de nuevo antes de confirmar.",
        enlace,
      };
    }

    try {
      const { ids } = await confirmarCertificadosDe(
        {
          proyectoId,
          version: estado.version,
          ...estado.aprobacion,
          redacta: "claude",
        },
        { planActualizado: new Date(estado.propuestaId) },
      );
      return {
        confirmado: true,
        documentos: ids.length,
        redacta: "claude",
        mensaje: "Paquete confirmado para redactar en Claude. Empieza con leerGuiaCertificado y entrega uno por uno con entregarCertificado.",
        enlace,
      };
    } catch (err) {
      return {
        confirmado: false,
        error: err instanceof Error ? err.message : "No se pudo confirmar el paquete de certificados.",
        enlace,
      };
    }
  }

  // Primera vuelta: carga la propuesta y arma el formulario completo.
  const proyecto = await obtenerProyectoCertificados(proyectoId);
  if (!proyecto) return { confirmado: false, error: "Proyecto no encontrado.", enlace };
  const { motivo } = certificadosDelProyecto(proyecto);
  if (motivo) return { confirmado: false, error: motivo, enlace };
  const paquete = await listarCertificados(proyectoId);
  if (paqueteEnProceso(paquete)) {
    return { confirmado: false, error: "Hugo ya está trabajando en los certificados de este proyecto.", enlace };
  }
  const { plan } = paquete;
  if (!plan?.fichaMaestra || !plan.anexo || paquete.desactualizado) {
    return { confirmado: false, error: "Prepara de nuevo el anexo con prepararCertificados antes de confirmar.", enlace };
  }

  const resumen = resumenAprobacionCertificados(plan.fichaMaestra);
  if ("error" in resumen) return { confirmado: false, error: resumen.error, enlace };

  if (resumen.texto.length > MAX_MENSAJE_FORMULARIO) {
    return {
      confirmado: false,
      motivo: "El paquete de certificados es demasiado largo para mostrarlo completo en el formulario del chat. Confírmalo en la app.",
      enlace,
    };
  }

  const requestState = await codec.mint(
    {
      tipo: "certificados",
      usuarioId,
      proyectoId,
      propuestaId: plan.updatedAt.toISOString(),
      version: plan.fichaMaestra.versionAnexo ?? "",
      aprobacion: resumen.aprobacion,
    },
    ctx,
  );

  return inputRequired({
    inputRequests: {
      [CLAVE_ELICIT]: inputRequired.elicit({
        message: resumen.texto,
        requestedSchema: confirmacionFormularioSchema,
      }),
    },
    requestState,
  });
}

export function herramientasConfirmacionMcp(
  origen = "",
  codec?: RequestStateCodec<EstadoConfirmacion>,
): HerramientaMcp[] {
  if (!env.mcpFormularios) return [];
  const estadoCodec = codec ?? crearCodecEstado();
  return [
    deProyecto(
      {
        nombre: "confirmarCambioAlcance",
        titulo: "Confirmar un cambio de alcance",
        descripcion:
          "Abre un formulario para que la persona confirme en el chat un cambio de alcance ya propuesto. " +
          "Si entran muchas sedes, el formulario las resume por municipio. Si el cliente no admite formularios o aun así no cabe, devuelve el enlace a la carpeta Alcance: no lo dividas en varias propuestas. El modelo no confirma por su cuenta.",
        escribe: true,
        idempotente: true,
        esquema: z.object({
          cambioId: z.uuid().optional().describe("Id del cambio pendiente, si hay más de uno."),
        }),
      },
      (proyectoId, entrada, usuarioId, ctx) =>
        ejecutarConfirmarCambioAlcance(proyectoId, entrada as { cambioId?: string }, usuarioId, ctx, origen, estadoCodec),
    ),
    deProyecto(
      {
        nombre: "confirmarPaqueteCertificados",
        titulo: "Confirmar el paquete de certificados para Claude",
        descripcion:
          "Abre un formulario para que la persona confirme en el chat la propuesta de certificados para redactarlos en Claude. " +
          "Si el cliente no admite formularios o el paquete completo no cabe, devuelve el enlace a la carpeta Certificados. El modelo no confirma por su cuenta.",
        escribe: true,
        idempotente: true,
        esquema: z.object({}),
      },
      (proyectoId, _entrada, usuarioId, ctx) =>
        ejecutarConfirmarPaqueteCertificados(proyectoId, usuarioId, ctx, origen, estadoCodec),
    ),
  ];
}
