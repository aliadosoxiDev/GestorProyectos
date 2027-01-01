import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { expedienteConMetadatos } from "@/db/expediente";
import { faseProyecto, lineaInversion, modalidad, opcionVinculacion, type Formulacion, type LineaInversion, type MensajeFase } from "@/db/schema";
import { listarMensajesHiloFase } from "@/features/agentes/data/listar-mensajes-hilo-fase";
import type { Catalogo } from "@/features/catalogos/catalogo";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { listarCertificados } from "@/features/certificados/data/listar-certificados";
import { nombreCertificado, tipoCertificado } from "@/features/certificados/domain/catalogo";
import { fichaParaLeer } from "../ficha-certificados";
import { esperaAClaude, redactadoEnClaude } from "@/features/certificados/domain/entrega";
import { listarConversaciones } from "@/features/chat/data/listar-conversaciones";
import { obtenerConversacion } from "@/features/chat/data/obtener-conversacion";
import { textoDe } from "@/features/chat/texto-mensaje";
import { buscarHilos } from "@/features/conversaciones/data/buscar-hilos";
import { leerMemoria } from "@/features/conversaciones/data/leer-memoria";
import { listarHilos } from "@/features/conversaciones/data/listar-hilos";
import { textoPlano } from "@/features/conversaciones/domain/palabras-busqueda";
import { tituloVisible } from "@/features/conversaciones/hilos";
import { obtenerCriteriosLinea } from "@/features/criterios/data/obtener-criterios-linea";
import { revisarElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";
import { cambiosDeLaEvaluacion, evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import type { CambiosExpediente } from "@/features/evaluaciones/domain/cambios-expediente";
import { revisarDriveMcp } from "./revisar-drive-mcp";
import { nombreFormato } from "@/features/formatos/domain/vista";
import { obtenerVistaFormatos } from "@/features/formatos/server/obtener-vista-formatos";
import { obtenerDatosDocumento } from "@/features/formulacion/data/obtener-datos-documento";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { documentoEnTexto } from "@/features/formulacion/domain/documento-texto";
import { documentoConDatos } from "@/features/formulacion/vistas";
import { obtenerIdeaParaLeer } from "@/features/ideacion/data/obtener-idea-para-leer";
import { municipiosConSoporte } from "@/features/mga/server/municipios-con-soporte";
import { listarObservaciones } from "@/features/radicacion/data/listar-observaciones";
import { obtenerInsumosRadicacion } from "@/features/radicacion/data/obtener-insumos-radicacion";
import { revisarRadicacion } from "@/features/radicacion/domain/controles";
import { listarCatalogo } from "@/features/requisitos/data/listar-catalogo";
import { listarCertificadosRedactados } from "../data/listar-certificados-redactados";
import { listarExcepciones } from "../data/listar-excepciones";
import { listarHistorial } from "../data/listar-historial";
import { listarPropuestasCriterios } from "../data/listar-propuestas-criterios";
import { obtenerEvaluacion, type EvaluacionCompleta } from "../data/obtener-evaluacion";
import { obtenerVersionArchivo, obtenerVersionFormulacion, obtenerVersionIdea, obtenerVersionModelo } from "../data/obtener-version";
import { documentoParaEditar } from "./editar-capitulo";
import { seContradice } from "../contradiccion";
import { DESAPARECIO, deProyecto, porTramos, type HerramientaMcp } from "./herramienta-mcp";
import { textoIdea } from "./texto-idea";

const seccion = (titulo: string, valor: unknown) => `=== ${titulo} ===\n${typeof valor === "string" ? valor : JSON.stringify(valor, null, 1)}`;
const junto = (...partes: (string | false | null | undefined)[]) => partes.filter(Boolean).join("\n\n");

type VigenciaEvaluacion = { desactualizada: boolean; cambios: CambiosExpediente | null };

function textoEvaluacion(e: EvaluacionCompleta, vigencia?: VigenciaEvaluacion): string {
  const avisoVigencia =
    vigencia?.desactualizada
      ? vigencia.cambios
        ? {
            aviso: "La evaluación quedó desactualizada porque el expediente cambió después de correrla. No la tomes como vigente para los documentos o requisitos afectados.",
            nuevos: vigencia.cambios.nuevos,
            actualizados: vigencia.cambios.actualizados,
            eliminados: vigencia.cambios.eliminados,
            requisitosAfectados: vigencia.cambios.requisitos,
          }
        : {
            aviso: "Se subieron o actualizaron documentos después de esta evaluación: puede no reflejarlos.",
          }
      : undefined;
  return junto(
    seccion("EVALUACIÓN DEL EXPEDIENTE", {
      fecha: e.createdAt, estado: e.estado, error: e.error,
      ...(vigencia && { desactualizada: vigencia.desactualizada }),
      ...(avisoVigencia && { cambiosDesdeEvaluacion: avisoVigencia }),
      resumen: e.resumen, riesgos: e.riesgos, comentarioRevision: e.comentarioRevision,
      documentosQueNoLeyo: e.documentosOmitidos, referenciaQueNoLeyo: e.referenciaOmitida,
    }),
    seccion(
      "REQUISITOS",
      e.resultados
        .toSorted((a, b) => a.requisito.orden - b.requisito.orden)
        .map((r) => ({
          codigo: r.codigo, nombre: r.nombre, obligatorio: r.obligatorio, veredicto: r.veredicto, ...(seContradice(r) && { aviso: "El veredicto no es el que sale de sus comprobaciones: se corrigió uno y no las otras. Díselo a la persona." }), justificacion: r.justificacion,
          documentosSoporte: r.documentosSoporte, accionRequerida: r.accionRequerida, seExigeDesde: r.requisito.exigibleDesde,
          verificaCon: r.requisito.verificaCon, responsable: r.requisito.responsable, comprobaciones: r.comprobaciones, discrepancias: r.discrepancias,
        })),
    ),
    e.cartaSolicitud && seccion("BORRADOR DE CARTA PARA PEDIR LOS SOPORTES", e.cartaSolicitud),
    seccion("DOCUMENTOS QUE RECIBIÓ LA EVALUACIÓN", e.versiones.map(({ nombre, cobertura, leida }) => ({ nombre, cobertura, leida }))),
  );
}

/** El documento como se ve en el PDF. Uno aprobado queda con los datos con que se armó. */
async function textoDocumento(proyectoId: string, f: Formulacion): Promise<string> {
  const datos = f.estado === "aprobada" && f.datos ? f.datos : await obtenerDatosDocumento(proyectoId);
  return junto(
    seccion("DOCUMENTO TÉCNICO", { fecha: f.createdAt, estado: f.estado, error: f.error, indicaciones: f.indicaciones, comentarioRevision: f.comentarioRevision, documentosQueNoLeyo: f.documentosOmitidos }),
    f.validacion &&
      seccion("DICTAMEN DEL VALIDADOR", {
        ...((f.validacion.edicion ?? 0) !== f.edicionesDocumento && { aviso: "El documento cambió después de este dictamen." }),
        pasa: f.validacion.pasa, resumen: f.validacion.resumen, observaciones: f.validacion.observaciones,
      }),
    f.documento ? seccion("CONTENIDO", documentoEnTexto(documentoConDatos(f.documento, datos))) : "Todavía no hay contenido redactado.",
  );
}

/** Lo que se escribió, y lo que Hugo cambió o propuso con ese mensaje, sin el antes y el después completos. */
const mensajeLegible = (m: MensajeFase) => {
  const cambios = m.edicion?.map((e) => (e.tipo === "capitulo" ? { capitulo: e.capitulo, fragmentos: e.fragmentos } : e.tipo === "modelo" ? { modeloMga: e.cambios } : e));
  return junto(
    `[${m.en}] ${m.de === "hugo" ? "Hugo" : "Equipo"}${m.etapa ? ` (${m.etapa})` : ""}:\n${m.texto}`,
    !!cambios?.length && `Cambios que hizo${m.deshecha ? ", deshechos después por el equipo" : ""}: ${JSON.stringify(cambios)}`,
    m.accion && `Acción: ${JSON.stringify(m.accion)}`,
    !!m.hallazgos?.length && `Hallazgos: ${JSON.stringify(m.hallazgos)}`,
  );
};

async function leerConversacion(id: string, proyectoId: string | null, usuarioId: string) {
  const conversacion = await obtenerConversacion(id, proyectoId, usuarioId);
  return conversacion ? conversacion.mensajes.map((m) => `${m.role === "user" ? "Tú" : "Hugo"}:\n${textoDe(m)}`).join("\n\n") : null;
}

const CHAT = { chat: z.uuid().optional().describe("El id de un chat de la lista, para leerlo. Sin él, la lista.") };

/** Las lecturas del proyecto que Hugo tiene repartidas entre su contexto y las carpetas del escritorio. */
export function lecturasDelProyecto(): HerramientaMcp[] {
  return [
    deProyecto(
      {
        nombre: "leerIdea",
        titulo: "Leer la idea del proyecto",
        descripcion:
          "La ficha de la idea de un proyecto, la que se trabaja en Ideación: la necesidad que escribió el equipo, problema, causas y efectos, población, objetivos, alternativa, localización, costo estimado, clasificación, soportes, " +
          "datos por confirmar y fuentes, con el dictamen del validador, las decisiones del equipo, la investigación y la elegibilidad. Úsala siempre que pregunten por la idea, la ficha o el perfil, antes de pedirle el texto a la persona.",
      },
      async (proyectoId) => {
        const idea = await obtenerIdeaParaLeer(proyectoId);
        if (!idea) return DESAPARECIO;
        const { proyecto } = idea;
        const elegibilidad = proyecto.modalidad
          ? revisarElegibilidad({ ...proyecto, municipiosSustentados: await municipiosConSoporte(proyecto) })
          : "Se revisa cuando el proyecto tenga modalidad.";
        return junto(textoIdea(idea), seccion("ELEGIBILIDAD EN EL RÉGIMEN", elegibilidad));
      },
    ),
    deProyecto(
      {
        nombre: "leerEvaluacion",
        titulo: "Leer la evaluación completa",
        descripcion: "La última evaluación del expediente, entera: cada requisito con su veredicto, justificación, comprobaciones con evidencia, soportes y acción requerida, los riesgos, la carta para pedir soportes y qué documentos leyó. Para revisar si está bien no empieces aquí, porque el veredicto de Hugo te inclina: lee leerGuiaRevision y el expediente, y deja esta para después de responder.",
      },
      async (proyectoId) => {
        const [evaluacion, documentos] = await Promise.all([obtenerEvaluacion(proyectoId), expedienteConMetadatos(proyectoId)]);
        if (!evaluacion) return "El expediente todavía no se ha evaluado.";
        const entrada = { documentos, evaluacion };
        const desactualizada = evaluacionDesactualizada(entrada);
        return textoEvaluacion(evaluacion, { desactualizada, cambios: desactualizada ? cambiosDeLaEvaluacion(entrada) : null });
      },
    ),
    deProyecto(
      {
        nombre: "leerDocumentoTecnico",
        titulo: "Leer el documento técnico",
        descripcion:
          "El documento técnico de la MGA que redactó Hugo, con todos sus capítulos, tablas, árboles y cifras, su estado y el dictamen del validador. " +
          "Con `paraEditar`, el texto tal como está guardado, con sus marcadores sin resolver y la `version` que pide editarCapitulo.",
        esquema: z.object({
          paraEditar: z.boolean().optional(),
          capitulo: z.string().trim().min(1).max(60).optional().describe("Con `paraEditar`: el id de un capítulo. Sin él, la lista."),
        }),
      },
      async (proyectoId, { paraEditar, capitulo }) => {
        if (paraEditar || capitulo) return documentoParaEditar(proyectoId, capitulo as string | undefined);
        const f = await obtenerUltimaFormulacion(proyectoId);
        return f ? textoDocumento(proyectoId, f) : "El documento técnico todavía no se ha redactado.";
      },
    ),
    deProyecto(
      {
        nombre: "leerCertificados",
        titulo: "Leer los certificados",
        descripcion:
          "El paquete de certificados de la entidad y las solicitudes de cotización. Sin `certificado`: la propuesta, la ficha con los datos comunes y su fuente, la revisión cruzada, lo que impide enviarlo y cada documento con su estado y sus pendientes. " +
          "Con `certificado`, el texto completo de ese documento.",
        esquema: z.object({ certificado: z.string().trim().min(1).max(300).optional().describe("El nombre de un certificado, o una parte, como sale en el paquete.") }),
      },
      async (proyectoId, { certificado }) => {
        const [paquete, redactados] = await Promise.all([listarCertificados(proyectoId), certificado ? listarCertificadosRedactados(proyectoId) : []]);
        const { plan } = paquete;
        if (!plan && paquete.certificados.length === 0) return "El proyecto todavía no tiene certificados.";
        const documentos = paquete.certificados.map((c) => {
          const tipo = tipoCertificado(c.tipo);
          return {
            id: c.id, nombre: tipo ? nombreCertificado(tipo, c.ambito) : `${c.tipo} ${c.ambito}`.trim(), estado: esperaAClaude(c) ? "espera a que lo redacten en Claude" : c.estado, redactadoEnClaude: redactadoEnClaude(c), descartado: c.descartado, motivo: c.motivo,
            indicaciones: c.indicaciones, error: c.error, archivo: c.documento?.nombre ?? null, pendientes: c.pendientes, fuentes: c.fuentes,
          };
        });
        if (certificado) {
          const buscado = textoPlano(certificado as string);
          const exactos = documentos.filter((d) => textoPlano(d.nombre) === buscado);
          const elegidos = exactos.length > 0 ? exactos : documentos.filter((d) => textoPlano(d.nombre).includes(buscado));
          if (elegidos.length === 0) return { error: "Ningún certificado se llama así.", nombres: documentos.map((d) => d.nombre) };
          const textos = new Map(redactados.map((r) => [r.id, r.contenido]));
          return junto(...elegidos.map(({ id, nombre, ...d }) => seccion(nombre, { ...d, contenido: textos.get(id) ?? "Todavía no se ha redactado." })));
        }
        return junto(
          seccion("PAQUETE DE CERTIFICADOS", {
            desactualizado: paquete.desactualizado, alcance: paquete.alcance, cambiosEnElExpediente: paquete.cambiosExpediente, control: paquete.control,
            plan: plan && { estado: plan.estado, error: plan.error, indicaciones: plan.indicaciones, resumen: plan.resumen, avisos: plan.avisos, anexo: plan.anexo?.nombre ?? null, fichaMaestra: plan.fichaMaestra && fichaParaLeer(plan.fichaMaestra), revision: plan.revision },
          }),
          seccion("DOCUMENTOS", documentos.map((d) => ({ ...d, id: undefined }))),
        );
      },
    ),
    deProyecto(
      {
        nombre: "leerFormatos",
        titulo: "Ver los formatos de la ART",
        descripcion: "Los formatos de la ART del proyecto: cuáles llenó Hugo, con qué archivo y qué les falta, cuáles siguen y por qué, y cuáles ya trajo el equipo. El contenido de cada uno se lee con leerDocumentoExpediente.",
      },
      async (proyectoId) => {
        const idea = await obtenerIdeaParaLeer(proyectoId);
        if (!idea) return DESAPARECIO;
        const vista = await obtenerVistaFormatos(idea.proyecto);
        return {
          ideaAprobada: vista.ideaAprobada,
          formatos: vista.formatos.map((f) => ({ nombre: nombreFormato(f.formato), estado: f.estado, archivo: f.documento?.nombre ?? null, camposLlenados: f.llenados, pendientes: f.pendientes, error: f.error })),
          siguen: vista.diferidos,
          yaEnElExpediente: vista.enExpediente.map((e) => ({ nombre: e.nombre, archivos: e.archivos.map((a) => a.nombre) })),
        };
      },
    ),
    deProyecto(
      {
        nombre: "leerRadicacion",
        titulo: "Leer la radicación",
        descripcion: "Los controles para declarar el proyecto listo para radicar y cuáles lo impiden, las excepciones a requisitos con su motivo, y las observaciones de la ART o del ministerio con su plazo y la respuesta del equipo.",
      },
      async (proyectoId) => {
        const [insumos, excepciones, observaciones] = await Promise.all([obtenerInsumosRadicacion(proyectoId), listarExcepciones(proyectoId), listarObservaciones(proyectoId)]);
        if (!insumos) return DESAPARECIO;
        return {
          estadoDelProyecto: insumos.estado,
          controles: revisarRadicacion(insumos).controles.map(({ titulo, cumple, detalle, resuelve, aviso }) => ({ titulo, cumple, detalle, resuelve, soloAviso: aviso })),
          excepciones,
          observaciones: observaciones.map(({ emisor, entidad, texto, recibidaEl, plazo, respuesta, respondidaEn }) => ({ emisor, entidad, texto, recibidaEl, plazo, respuesta, respondidaEn })),
        };
      },
    ),
    deProyecto(
      {
        nombre: "leerChats",
        titulo: "Leer los chats del proyecto",
        descripcion: "Los chats del equipo con Hugo en un proyecto, de todas las etapas, y los que la persona conectada tuvo por su cuenta. Sin `chat`, la lista con su id. Con `chat`, la conversación completa. Son antecedentes: no prueban una cifra.",
        esquema: z.object(CHAT),
      },
      async (proyectoId, { chat }, usuarioId) => {
        const hilos = await listarHilos(proyectoId);
        if (!chat) {
          const propias = await listarConversaciones(proyectoId, usuarioId);
          return {
            delEquipo: hilos.map((h) => ({ chat: h.id, titulo: tituloVisible(h), etapa: h.fase, ultimoMovimiento: h.updatedAt })),
            soloTuyos: propias.map((c) => ({ chat: c.id, titulo: c.titulo, ultimoMovimiento: c.updatedAt })),
          };
        }
        const hilo = hilos.find((h) => h.id === chat);
        if (!hilo) return (await leerConversacion(chat as string, proyectoId, usuarioId)) ?? { error: "Ese chat no está en el proyecto. Usa un id de la lista." };
        const mensajes = await listarMensajesHiloFase(hilo.id);
        return seccion(`CHAT: ${tituloVisible(hilo)}`, mensajes.map(mensajeLegible).join("\n\n") || "No tiene mensajes.");
      },
    ),
    deProyecto(
      {
        nombre: "buscarEnChats",
        titulo: "Buscar en los chats del proyecto",
        descripcion: "Busca en los mensajes de los chats del equipo de un proyecto, de todas las etapas. Usa de dos a cinco palabras clave. Para leer el chat entero, pasa su `hiloId` a leerChats.",
        esquema: z.object({ consulta: z.string().trim().min(2).max(120) }),
      },
      // Hugo excluye de la búsqueda su chat abierto. Aquí no hay ninguno.
      (proyectoId, { consulta }) => buscarHilos(proyectoId, randomUUID(), consulta as string),
    ),
    deProyecto(
      {
        nombre: "leerMemoria",
        titulo: "Leer la memoria del proyecto",
        descripcion: "Las instrucciones que el equipo le dejó a Hugo para un proyecto y el resumen de lo que se ha hablado y acordado. Son antecedentes: no prueban una cifra.",
      },
      async (proyectoId) => {
        const { instrucciones, resumen } = await leerMemoria(proyectoId);
        return instrucciones || resumen ? { instrucciones, resumen } : "El proyecto todavía no tiene memoria.";
      },
    ),
    deProyecto(
      {
        nombre: "revisarDrive",
        titulo: "Revisar y sincronizar la carpeta de Drive",
        descripcion:
          "Revisa en este momento la carpeta de Google Drive vinculada al proyecto: muestra novedades frente al expediente, busca un archivo si lo indicas y pide la sincronización si falta algo por copiar. " +
          "Solo agrega o versiona en el expediente, nunca borra de Drive ni repite la copia si se llama dos veces seguidas.",
        escribe: true,
        idempotente: true,
        externa: true,
        esquema: z.object({
          archivo: z.string().trim().min(1).max(300).optional().describe("Nombre del archivo que se busca en la carpeta, si preguntas por uno en particular."),
        }),
      },
      (proyectoId, { archivo }) => revisarDriveMcp(proyectoId, (archivo as string | undefined) || null),
    ),
    deProyecto(
      {
        nombre: "verHistorial",
        titulo: "Ver las versiones anteriores",
        descripcion: "Todas las versiones guardadas de un proyecto, con su fecha y su id: ideas, evaluaciones, documentos técnicos, fotos del modelo MGA y archivos reemplazados o quitados del expediente. Para leer una, usa leerVersion.",
      },
      (proyectoId) => listarHistorial(proyectoId),
    ),
    deProyecto(
      {
        nombre: "leerVersion",
        titulo: "Leer una versión anterior",
        descripcion: "Lee completa una versión de verHistorial. Puede no ser la vigente: dilo al citarla.",
        esquema: z.object({ tipo: z.enum(["idea", "evaluacion", "documento_tecnico", "modelo_mga", "archivo"]), id: z.uuid().describe("El id que sale en verHistorial.") }),
      },
      async (proyectoId, entrada) => (await leerVersion(proyectoId, entrada.tipo as string, entrada.id as string)) ?? { error: "Esa versión no está en el proyecto. Usa un id de verHistorial con su tipo." },
    ),
  ].map(porTramos);
}

async function leerVersion(proyectoId: string, tipo: string, id: string): Promise<unknown> {
  switch (tipo) {
    case "idea":
      return obtenerVersionIdea(proyectoId, id);
    case "evaluacion": {
      const evaluacion = await obtenerEvaluacion(proyectoId, id);
      return evaluacion && textoEvaluacion(evaluacion);
    }
    case "documento_tecnico": {
      const f = await obtenerVersionFormulacion(proyectoId, id);
      return f && textoDocumento(proyectoId, f);
    }
    case "modelo_mga":
      return obtenerVersionModelo(proyectoId, id);
    default: {
      const archivo = await obtenerVersionArchivo(proyectoId, id);
      return archivo && { ...archivo, texto: archivo.texto ?? "No tiene texto extraído." };
    }
  }
}

/** Lo que no es de un proyecto: las listas de requisitos, los criterios y los chats de inicio de la persona. */
export function lecturasGenerales(): HerramientaMcp[] {
  const herramientas: HerramientaMcp[] = [
    {
      nombre: "verRequisitos",
      titulo: "Ver la lista de requisitos",
      descripcion: "La lista de requisitos de la ART con que se evalúa un proyecto, según su modalidad, opción de vinculación y fase: qué pide cada uno, desde cuándo se exige, quién lo expide y sus comprobaciones con la norma.",
      esquema: z.object({
        modalidad: z.enum(modalidad.enumValues).describe("oxi_tradicional es la ordinaria."),
        opcion: z.enum(opcionVinculacion.enumValues),
        fase: z.enum(faseProyecto.enumValues),
      }),
      ejecutar: async (catalogo) =>
        (await listarCatalogo(catalogo as Catalogo)).map((r) => ({
          codigo: r.codigo, nombre: r.nombre, descripcion: r.descripcion, categoria: r.categoria, documento: r.documento, responsable: r.responsable, obligatorio: r.obligatorio,
          exigibleDesde: r.exigibleDesde, verificaCon: r.verificaCon, exceptuable: r.exceptuable, comprobaciones: r.comprobaciones, activo: r.activo,
        })),
    },
    {
      nombre: "leerCriterios",
      titulo: "Leer los criterios de una línea",
      descripcion: "Lo que el equipo aprendió de proyectos aprobados y de las observaciones de los ministerios en una línea de inversión, y los cambios que esperan revisión. La normativa manda sobre un criterio.",
      esquema: z.object({ linea: z.enum(lineaInversion.enumValues) }),
      ejecutar: async (entrada) => {
        const linea = entrada.linea as LineaInversion;
        const [criterios, propuestas] = await Promise.all([obtenerCriteriosLinea(linea), listarPropuestasCriterios(linea)]);
        return {
          linea: NOMBRES_LINEA_INVERSION[linea],
          aprobados: criterios ? { contenido: criterios.contenido, fuentes: criterios.fuentes, actualizados: criterios.updatedAt } : "Esta línea todavía no tiene criterios.",
          sinAprobar: propuestas,
        };
      },
    },
    {
      nombre: "leerMisChatsDeInicio",
      titulo: "Leer mis chats de la página de inicio",
      descripcion: "Los chats que la persona conectada tuvo con Hugo en la página de inicio, sobre todos los proyectos. Cada quien ve solo los suyos. Sin `chat`, la lista con su id. Con `chat`, la conversación.",
      esquema: z.object(CHAT),
      ejecutar: async ({ chat }, usuarioId) =>
        chat
          ? ((await leerConversacion(chat as string, null, usuarioId)) ?? { error: "Ese chat no está entre los tuyos. Usa un id de la lista." })
          : (await listarConversaciones(null, usuarioId)).map((c) => ({ chat: c.id, titulo: c.titulo, ultimoMovimiento: c.updatedAt })),
    },
  ];
  return herramientas.map(porTramos);
}
