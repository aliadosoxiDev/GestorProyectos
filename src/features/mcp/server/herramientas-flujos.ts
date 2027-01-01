import "server-only";
import { z } from "zod";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES } from "@/features/catalogos/origenes";
import { TIPOLOGIAS_IDS } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";
import { evaluacionSinCambios, lanzarEvaluacion, motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { lanzarFormatosDe } from "@/features/formatos/server/lanzar-formatos";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { motivoParaNoRedactar, redactarDocumento } from "@/features/formulacion/server/lanzar-formulacion";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { lanzarArmado, motivoParaNoArmar } from "@/features/presupuesto/server/lanzar-armado";
import { crearProyectoDesdeMcp } from "@/features/proyectos/data/buscar-proyectos-parecidos";
import { rutaEscritorio, type IdCarpeta } from "@/features/proyectos/domain/escritorio";
import { crearProyectoSchema } from "@/features/proyectos/schemas";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { NOMBRE_ETAPA_PENDIENTE, queFalta, type InsumosQueFalta, type Pendiente } from "@/features/radicacion/domain/que-falta";
import { herramientaQueFalta } from "@/features/radicacion/server/herramienta-que-falta";
import { inngest } from "@/inngest/client";
import { nombreCortoSolicitado } from "@/inngest/events";
import { DESAPARECIO, deProyecto, type HerramientaMcp } from "./herramienta-mcp";

type TrabajoHugo = "evaluar" | "armar_presupuesto" | "redactar_documento" | "llenar_formatos";

const CARPETA_DE_TRABAJO: Record<TrabajoHugo, { carpeta: IdCarpeta; pieza?: string; donde: string }> = {
  evaluar: { carpeta: "evaluacion", pieza: "requisitos", donde: "Carpeta Requisitos y revisión, en la app." },
  armar_presupuesto: { carpeta: "presupuesto", donde: "Carpeta Presupuesto y cronograma, en la app." },
  redactar_documento: { carpeta: "documento", donde: "Carpeta Documento técnico, en la app." },
  llenar_formatos: { carpeta: "idea", pieza: "formatos", donde: "Carpeta Idea, sección Formatos, en la app." },
};

function enlaceCarpeta(origen: string, proyectoId: string, carpeta: IdCarpeta, pieza?: string) {
  return `${origen}${rutaEscritorio(proyectoId, carpeta, pieza)}`;
}

async function ejecutarPedirAHugo(
  proyectoId: string,
  usuarioId: string,
  entrada: { trabajo: TrabajoHugo; indicaciones?: string; forzar?: boolean; rehacer?: boolean; formato?: string },
  origen: string,
): Promise<object> {
  const { trabajo, indicaciones, forzar = false, rehacer = false, formato } = entrada;
  const destino = CARPETA_DE_TRABAJO[trabajo];
  const enlace = enlaceCarpeta(origen, proyectoId, destino.carpeta, destino.pieza);

  if (trabajo === "evaluar") {
    const motivo = await motivoParaNoEvaluar(proyectoId);
    if (motivo) return { error: motivo, trabajo, donde: destino.donde, enlace };
    if (!forzar) {
      const evaluadaEn = await evaluacionSinCambios(proyectoId);
      if (evaluadaEn) {
        return {
          error:
            "Nada cambió en el expediente ni en la ficha desde la última evaluación. Pregunta a la persona si quiere repetirla de todos modos y, si dice que sí, vuelve a pedir con forzar en true.",
          evaluadaEn: evaluadaEn.toISOString(),
          trabajo,
          donde: destino.donde,
          enlace,
        };
      }
    }
    try {
      const evaluacion = await lanzarEvaluacion({ proyectoId, iniciadaPor: usuarioId });
      return {
        lanzado: true,
        trabajo,
        evaluacionId: evaluacion.id,
        sigue: "Hugo está evaluando el expediente en unos minutos. No consultes sin parar: avisa a la persona y, cuando pregunte, mira el resultado con leerEvaluacion.",
        donde: destino.donde,
        enlace,
      };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "";
      if (mensaje.includes("ya está evaluando")) return { error: mensaje, trabajo, donde: destino.donde, enlace };
      throw err;
    }
  }

  if (trabajo === "armar_presupuesto") {
    const motivo = await motivoParaNoArmar(proyectoId);
    if (motivo) return { error: motivo, trabajo, donde: destino.donde, enlace };
    const actual = await obtenerPresupuesto(proyectoId);
    if (actual?.presupuesto && actual.estado !== "armando" && !rehacer) {
      return {
        error:
          "El proyecto ya tiene un presupuesto armado. Pregunta a la persona si quiere que Hugo lo vuelva a armar (conservando lo que corrigió el equipo) y, si dice que sí, repite con rehacer en true.",
        trabajo,
        donde: destino.donde,
        enlace,
      };
    }
    try {
      await lanzarArmado(proyectoId);
      return {
        lanzado: true,
        trabajo,
        sigue: "Hugo está armando el presupuesto y el cronograma en unos minutos. Avisa a la persona y, cuando pregunte, revisa con leerPresupuesto.",
        donde: destino.donde,
        enlace,
      };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "";
      if (mensaje.includes("ya está armando")) return { error: mensaje, trabajo, donde: destino.donde, enlace };
      throw err;
    }
  }

  if (trabajo === "redactar_documento") {
    const motivo = await motivoParaNoRedactar(proyectoId);
    if (motivo) return { error: motivo, trabajo, donde: destino.donde, enlace };
    const ultima = await obtenerUltimaFormulacion(proyectoId);
    if (ultima && (ultima.estado === "esperando_revision" || ultima.estado === "aprobada")) {
      const cual = ultima.estado === "aprobada" ? "aprobado" : "en revisión";
      if (!rehacer) {
        return {
          error: `El proyecto ya tiene un documento técnico ${cual}. Pregunta a la persona si quiere otra versión y qué debe cambiar. Si dice que sí, repite con rehacer en true e indicaciones.`,
          trabajo,
          donde: destino.donde,
          enlace,
        };
      }
      if (!indicaciones) {
        return {
          error: "Para rehacer el documento técnico, di en indicaciones qué debe cambiar. Si la persona no lo ha dicho, pregúntaselo.",
          trabajo,
          donde: destino.donde,
          enlace,
        };
      }
    }
    try {
      const documentoRechazadoId = ultima?.estado === "esperando_revision" ? ultima.id : null;
      const formulacion = await redactarDocumento({
        proyectoId,
        iniciadaPor: usuarioId,
        indicaciones: indicaciones || null,
      });
      return {
        lanzado: true,
        trabajo,
        formulacionId: formulacion.id,
        ...(documentoRechazadoId ? { documentoRechazadoId } : {}),
        sigue: documentoRechazadoId
          ? `El documento anterior (${documentoRechazadoId}) quedó rechazado con tus indicaciones y Hugo está redactando la nueva versión en varios minutos. Mira el avance con leerDocumentoTecnico.`
          : "Hugo está redactando el documento técnico en varios minutos. Avisa a la persona y, cuando pregunte, mira el avance con leerDocumentoTecnico.",
        donde: destino.donde,
        enlace,
      };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : "";
      if (mensaje.includes("ya está redactando") || mensaje.includes("formulación") || mensaje.includes("Proyecto no encontrado")) {
        return { error: mensaje, trabajo, donde: destino.donde, enlace };
      }
      throw err;
    }
  }

  const res = await lanzarFormatosDe({ proyectoId, formato, exigirPendientes: true });
  if (!res.ok) return { error: res.error, trabajo, donde: destino.donde, enlace };
  return {
    lanzado: true,
    trabajo,
    formatos: res.formatos,
    sigue: "Hugo está llenando los formatos en unos minutos. Avisa a la persona y, cuando pregunte, mira el estado con leerFormatos.",
    donde: destino.donde,
    enlace,
  };
}

const esquemaCrearProyectoMcp = z.object({
  nombre: z.string().trim().min(3).describe("Nombre del proyecto (mínimo 3 caracteres)."),
  descripcion: z.string().trim().min(1).max(5000).describe("Necesidad o problema que atiende el proyecto."),
  origen: z.enum(ORIGENES).optional().describe("propio (por defecto) o externo si lo formuló un tercero."),
  formuladoPor: z.string().trim().max(200).optional().describe("Quién lo formuló, si origen es externo."),
  modalidad: z.enum(MODALIDADES).optional().describe("Modalidad de Obras por Impuestos, si ya se conoce."),
  opcion: z.enum(OPCIONES).optional().describe("Opción de vinculación (convenio o fiducia), si ya se conoce."),
  fase: z.enum(FASES).optional().describe("Fase de presentación (fase_1, fase_2, fase_3), si ya se conoce."),
  entidad: z.string().trim().max(200).optional().describe("Entidad territorial beneficiaria."),
  contribuyente: z.string().trim().max(200).optional().describe("Contribuyente que financia, si ya se conoce."),
  departamento: z.string().trim().max(100).optional().describe("Departamento principal (DIVIPOLA)."),
  municipios: z.array(z.string().trim().min(1).max(100)).max(200).optional().describe("Municipios del departamento principal."),
  otrosTerritorios: z
    .array(
      z.object({
        departamento: z.string().trim().min(1),
        municipios: z.array(z.string().trim().min(1).max(100)).max(200),
        entidad: z.string().trim().max(200).nullable().optional(),
      }),
    )
    .optional()
    .describe("Departamentos adicionales, si cubre más de uno."),
  lineaInversion: z.enum(LINEAS_INVERSION).optional().describe("Línea de inversión, si ya se conoce."),
  tipoIntervencion: z.enum(TIPOS).optional().describe("Tipo de intervención (obra, dotacion, etc.), si ya se conoce."),
  tipologia: z.enum(TIPOLOGIAS_IDS).optional().describe("Tipología del Anexo 1, si aplica a la línea."),
  bpin: z.string().trim().max(20).optional().describe("BPIN de 13 o 14 dígitos, si ya existe."),
  idMga: z.string().trim().max(12).optional().describe("ID MGA (solo números), si ya existe."),
  crearDeTodosModos: z
    .boolean()
    .optional()
    .describe("true solo si la persona ya vio los proyectos parecidos y confirmó crear uno nuevo."),
});

async function ejecutarCrearProyecto(
  entrada: z.infer<typeof esquemaCrearProyectoMcp>,
  usuarioId: string,
  origenUrl: string,
): Promise<object> {
  const { idMga: idMgaCrudo, crearDeTodosModos = false, otrosTerritorios, ...resto } = entrada;
  const idMga = idMgaCrudo?.trim() || null;
  if (idMga && !/^\d+$/.test(idMga)) {
    return { error: "Revisa los campos del proyecto.", errores: { idMga: ["Solo números, sin espacios ni guiones"] } };
  }

  const parsed = crearProyectoSchema.safeParse({
    ...resto,
    estado: "ideacion",
    origen: resto.origen ?? "propio",
    otrosTerritorios: otrosTerritorios?.map((t) => ({ ...t, entidad: t.entidad ?? null })),
  });
  if (!parsed.success) {
    return {
      error: "Faltan datos o hay valores inválidos para crear el proyecto.",
      errores: z.flattenError(parsed.error).fieldErrors,
    };
  }
  if (parsed.data.estado !== "ideacion") {
    return { error: "Todo proyecto empieza en Ideación.", errores: { estado: ["Todo proyecto empieza en Ideación"] } };
  }

  const resultado = await crearProyectoDesdeMcp(
    {
      ...parsed.data,
      idMga,
      creadoPor: usuarioId,
    },
    { crearDeTodosModos },
  );

  if (resultado.estado === "reintento") {
    return {
      creado: true,
      yaExistia: true,
      proyectoId: resultado.proyecto.id,
      nombre: resultado.proyecto.nombre,
      estado: resultado.proyecto.estado,
      enlaceExpediente: enlaceCarpeta(origenUrl, resultado.proyecto.id, "expediente"),
      enlaceProyecto: `${origenUrl}${rutaEscritorio(resultado.proyecto.id)}`,
      sigue:
        "Ese proyecto ya se había creado hace un momento. Comparte el enlace al expediente para subir archivos o vincular Google Drive.",
    };
  }

  if (resultado.estado === "parecidos") {
    return {
      error:
        "Ya hay proyectos parecidos en Aliados Oxi. Pregunta a la persona si se refiere a uno de estos antes de crear un duplicado.",
      parecidos: resultado.parecidos.map((p) => ({
        nombre: p.nombre,
        bpin: p.bpin,
        idMga: p.idMga,
        entidad: p.entidad,
        estado: p.estado,
        motivos: p.motivos,
        enlace: `${origenUrl}${rutaEscritorio(p.id)}`,
      })),
      sigue: "Si la persona confirma que es un proyecto distinto, vuelve a llamar crearProyecto con crearDeTodosModos en true.",
    };
  }

  const { proyecto } = resultado;
  await inngest
    .send(nombreCortoSolicitado.create({ proyectoId: proyecto.id }))
    .catch((err: unknown) => console.error("crearProyecto MCP: no se pudo pedir nombre corto:", err));

  return {
    creado: true,
    proyectoId: proyecto.id,
    nombre: proyecto.nombre,
    estado: "ideacion",
    enlaceExpediente: enlaceCarpeta(origenUrl, proyecto.id, "expediente"),
    enlaceProyecto: `${origenUrl}${rutaEscritorio(proyecto.id)}`,
    sigue:
      "El proyecto quedó creado en Ideación. Comparte el enlace al expediente para que la persona suba los documentos o vincule una carpeta de Google Drive; luego pueden armar la idea.",
  };
}

type QuienSiguientePaso = "Claude" | "Hugo" | "Claude o Hugo" | "persona en la app" | "esperar";

type SiguientePasoMcp = {
  que: string;
  quien: QuienSiguientePaso;
  como: string;
  enlace: string;
};

const CARPETA_PIEZA_ALCANCE: Record<string, { carpeta: IdCarpeta; pieza?: string }> = {
  idea: { carpeta: "idea", pieza: "ficha" },
  presupuesto: { carpeta: "presupuesto" },
  evaluacion: { carpeta: "evaluacion", pieza: "requisitos" },
  mga: { carpeta: "mga", pieza: "identificacion" },
  formatos: { carpeta: "idea", pieza: "formatos" },
  documento: { carpeta: "documento" },
};

const ETIQUETA_QUIEN: Record<Pendiente["quien"], QuienSiguientePaso> = {
  persona: "persona en la app",
  hugo: "Hugo",
  claude_o_hugo: "Claude o Hugo",
  esperar: "esperar",
};

function destinoDePendiente(primero: Pendiente, insumos: InsumosQueFalta): { carpeta: IdCarpeta; pieza?: string } {
  switch (primero.codigo) {
    case "alcance_por_confirmar":
      return { carpeta: "alcance" };
    case "alcance_anterior": {
      const primeraPieza = insumos.alcance.atrasadas[0];
      return (primeraPieza && CARPETA_PIEZA_ALCANCE[primeraPieza]) || { carpeta: "alcance" };
    }
    case "idea":
      return { carpeta: "idea", pieza: "ficha" };
    case "expediente":
      return { carpeta: "expediente" };
    case "elegibilidad":
      return { carpeta: "idea", pieza: "elegibilidad" };
    case "presupuesto":
      return { carpeta: "presupuesto" };
    case "afectaciones":
      return { carpeta: "mga", pieza: "afectaciones" };
    case "requisitos":
      return { carpeta: "evaluacion", pieza: insumos.evaluacion?.estado === "esperando_revision" ? "revision" : "requisitos" };
    case "documento_tecnico":
      return { carpeta: "documento" };
    case "modelo_mga":
    case "datos_respaldados":
      return { carpeta: "mga", pieza: "identificacion" };
    case "evaluacion":
      return { carpeta: "mga", pieza: "evaluacion" };
    case "observaciones":
      return { carpeta: "radicacion", pieza: "observaciones" };
    case "declarar_listo":
      return { carpeta: "radicacion", pieza: "controles" };
  }
}

function comoResolver(primero: Pendiente, insumos: InsumosQueFalta): string {
  if (primero.quien === "esperar") {
    return "Hugo está trabajando en este paso. Espera a que termine y vuelve a consultar.";
  }
  if (primero.quien === "persona") {
    if (primero.codigo === "idea" && insumos.idea?.estado === "esperando_respuestas") {
      return "La persona responde las preguntas de Hugo (puedes leerlas con leerIdea y mandarlas con responderPreguntasIdea).";
    }
    return primero.resuelve;
  }
  switch (primero.codigo) {
    case "idea":
      return insumos.idea?.estado === "esperando_revision"
        ? "Corrige las observaciones del validador con entregarIdea (rehacer en true) o pídelo a Hugo con idear."
        : "Lanza a Hugo con idear, o redacta la idea en Claude con leerGuiaIdea y entregarIdea.";
    case "presupuesto":
      return "Pide el armado a Hugo con pedirAHugo (armar_presupuesto) o ármalo/corrígelo con entregarPresupuesto o corregirPresupuesto.";
    case "requisitos":
      return "Lanza la evaluación con pedirAHugo (evaluar) o revisa requisitos puntuales con corregirRequisito.";
    case "documento_tecnico":
      return primero.quien === "hugo"
        ? "Pide la redacción a Hugo con pedirAHugo (redactar_documento)."
        : "Ajusta los capítulos observados con editarCapitulo o pide a Hugo una nueva versión con pedirAHugo (redactar_documento).";
    case "modelo_mga":
    case "datos_respaldados":
      return "Ajusta el modelo con editarModeloMga o pídelo a Hugo en la app.";
    case "evaluacion":
      return "Ajusta los datos de evaluación económica con editarModeloMga o corregirPresupuesto.";
    default:
      return primero.resuelve;
  }
}

function siguientePasoPara(
  primero: Pendiente | undefined,
  insumos: InsumosQueFalta,
  nota: string | null,
  proyectoId: string,
  origen: string,
): SiguientePasoMcp {
  if (!primero) {
    return {
      que: nota ?? "Sin pendientes en el gestor.",
      quien: "persona en la app",
      como: "Revisa el estado en la carpeta Radicación.",
      enlace: enlaceCarpeta(origen, proyectoId, "radicacion", "controles"),
    };
  }

  const destino = destinoDePendiente(primero, insumos);
  return {
    que: primero.titulo,
    quien: ETIQUETA_QUIEN[primero.quien],
    como: comoResolver(primero, insumos),
    enlace: enlaceCarpeta(origen, proyectoId, destino.carpeta, destino.pieza),
  };
}

export function herramientaQueFaltaMcp(origen = ""): HerramientaMcp {
  return deProyecto(
    {
      nombre: "queFalta",
      titulo: "Ver qué le falta a un proyecto",
      descripcion:
        `${herramientaQueFalta("").queFalta.description as string} ` +
        "Termina con siguientePaso: qué sigue, quién puede hacerlo (Claude, Hugo o persona en la app) y el enlace directo.",
    },
    async (proyectoId) => {
      const insumos = await obtenerInsumosRadicacion(proyectoId);
      if (!insumos) return DESAPARECIO;
      const { pendientes, nota } = queFalta(insumos);
      return {
        ...(nota ? { nota } : {}),
        pendientes: pendientes.map((p) => ({
          etapa: NOMBRE_ETAPA_PENDIENTE[p.etapa],
          que: p.titulo,
          falta: p.detalle,
          resuelve: p.resuelve,
        })),
        siguientePaso: siguientePasoPara(pendientes[0], insumos, nota, proyectoId, origen),
      };
    },
  );
}

export function herramientasFlujosMcp(origen = ""): HerramientaMcp[] {
  return [
    {
      nombre: "crearProyecto",
      titulo: "Crear un proyecto nuevo",
      descripcion:
        "Crea un proyecto nuevo en Aliados Oxi (siempre empieza en Ideación) con las mismas validaciones de la app. " +
        "Avisa si ya existe uno parecido por nombre, BPIN o ID MGA para no duplicarlo, devuelve el enlace para subir archivos o vincular Google Drive y un reintento no crea otro.",
      escribe: true,
      idempotente: true,
      esquema: esquemaCrearProyectoMcp,
      ejecutar: (entrada, usuarioId) =>
        ejecutarCrearProyecto(entrada as z.infer<typeof esquemaCrearProyectoMcp>, usuarioId, origen),
    },
    deProyecto(
      {
        nombre: "pedirAHugo",
        titulo: "Pedir un trabajo a Hugo",
        descripcion:
          "Lanza en segundo plano uno de los trabajos de Hugo que hoy tienen botón en la app: evaluar el expediente, armar el presupuesto, redactar el documento técnico o llenar los formatos de la ART. " +
          "Aplica los mismos controles que la app y no lanza dos corridas seguidas. " +
          "Las aprobaciones (idea, evaluación, documento técnico) y declarar listo para radicar NO se hacen aquí: siempre las hace una persona en la app. Para idear usa idear y para certificados usa prepararCertificados.",
        escribe: true,
        idempotente: true,
        esquema: z.object({
          trabajo: z
            .enum(["evaluar", "armar_presupuesto", "redactar_documento", "llenar_formatos"])
            .describe("Qué trabajo lanzar: evaluar, armar_presupuesto, redactar_documento o llenar_formatos."),
          indicaciones: z
            .string()
            .trim()
            .max(3000)
            .optional()
            .describe("Solo para redactar_documento: indicaciones o ajustes para esta versión."),
          forzar: z
            .boolean()
            .optional()
            .describe("Solo para evaluar: true si la persona confirmó repetir la evaluación aunque nada cambió."),
          rehacer: z
            .boolean()
            .optional()
            .describe("Solo para redactar_documento o armar_presupuesto: true si ya existe uno y la persona pidió rehacerlo."),
          formato: z
            .string()
            .trim()
            .min(1)
            .max(80)
            .optional()
            .describe("Solo para llenar_formatos: id de un formato puntual si solo se rehace ese."),
        }),
      },
      (proyectoId, entrada, usuarioId) =>
        ejecutarPedirAHugo(
          proyectoId,
          usuarioId,
          entrada as { trabajo: TrabajoHugo; indicaciones?: string; forzar?: boolean; rehacer?: boolean; formato?: string },
          origen,
        ),
    ),
  ];
}
