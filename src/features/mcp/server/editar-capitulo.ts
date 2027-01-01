import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { formulaciones, type Formulacion } from "@/db/schema";
import { aplicarOperacionesCapitulo, mismoValor } from "@/features/agentes/domain/edicion";
import { motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { ubicarCita } from "@/features/agentes/domain/soportes";
import { operacionesCapituloSchema, textoCapitulo } from "@/features/agentes/server/agente-formulacion";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { PREFIJO_CHAT_CLAUDE } from "@/features/conversaciones/hilos";
import { obtenerDatosDocumento } from "@/features/formulacion/data/obtener-datos-documento";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { CAPITULOS, capituloPorId } from "@/features/formulacion/domain/capitulos";
import { dictamenVigente } from "@/features/formulacion/domain/estados";
import { MARCADORES, valoresMarcadores, type Marcador } from "@/features/formulacion/vistas";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { formulacionEditada } from "@/inngest/events";
import { marcadoresRotos, revisarCifrasNuevas } from "../control-capitulo";
import { entregaGuardada, guardarCambio } from "../data/guardar-cambio";
import { DESAPARECIO } from "./herramienta-mcp";
import { DESHACER, motivoSinGuardar, notaDeClaude, versionVieja, YA_ESTABA } from "./respuesta-cambio";

export const edicionCapituloSchema = z.object({
  capitulo: z.string().trim().min(1).max(60).describe("El id del capítulo."),
  version: z.string().trim().min(1).max(40).describe("La que trae leerDocumentoTecnico con paraEditar."),
  operaciones: operacionesCapituloSchema,
  citas: z
    .array(z.object({ documento: z.string().trim().min(1).max(300), fragmento: z.string().trim().min(12).max(500).describe("Frase literal, con la cifra.") }))
    .max(20)
    .optional()
    .describe("De qué documento del expediente sale cada cifra o dato nuevo."),
  motivo: z.string().trim().min(5).max(500).describe("Qué cambia y por qué, para el equipo."),
  aceptarAvisos: z.boolean().optional().describe("true solo después de mostrarle los avisos a la persona y de que decida guardar así."),
});
export type EdicionCapitulo = z.infer<typeof edicionCapituloSchema>;

/** Sube con cada cambio del documento, también al deshacer. */
export const versionDelDocumento = (f: Pick<Formulacion, "id" | "edicionesDocumento">) => `${f.id.slice(0, 8)}-${f.edicionesDocumento}`;

/** El documento que se puede cambiar ahora, o por qué no. */
async function documentoEditable(proyectoId: string) {
  const [estado, f] = await Promise.all([obtenerEstadoProyecto(proyectoId), obtenerUltimaFormulacion(proyectoId)]);
  if (!estado) return DESAPARECIO;
  const cerrado = motivoProyectoCerrado(estado);
  if (cerrado) return { error: cerrado };
  if (!f?.documento) return { error: "El documento técnico todavía no se ha redactado. Se pide en la app." };
  if (f.estado !== "esperando_revision") return { error: "Solo se cambia en su sitio un documento que espera revisión. Para otro caso, la persona pide una versión nueva en la app." };
  return { ...f, documento: f.documento };
}

/** El documento como está guardado: lo que hay que copiar para cambiarlo. */
export async function documentoParaEditar(proyectoId: string, capitulo?: string) {
  const f = await documentoEditable(proyectoId);
  if (!("documento" in f)) return f;
  const version = versionDelDocumento(f);
  const indice = CAPITULOS.map((c) => ({ id: c.id, titulo: c.titulo, caracteres: textoCapitulo(f.documento.capitulos.find((d) => d.id === c.id))?.length ?? 0 }));
  if (!capitulo) return { version, capitulos: indice, sigue: "Pide uno por su id en `capitulo`." };
  const plantilla = capituloPorId(capitulo);
  const texto = textoCapitulo(f.documento.capitulos.find((c) => c.id === capitulo));
  if (!plantilla || !texto) return { error: `No hay un capítulo redactado con id "${capitulo}".`, capitulos: indice };
  const valores = valoresMarcadores(await obtenerDatosDocumento(proyectoId));
  return {
    version, capitulo, titulo: plantilla.titulo, texto,
    marcadores: (Object.keys(MARCADORES) as Marcador[]).map((m) => ({ marcador: `{{${m}}}`, que: MARCADORES[m], valorDeHoy: valores[m] ?? "por confirmar" })),
    reglas: "Copia el texto a buscar tal cual, sin los signos de formato (#, -, |). Conserva los marcadores. Las tablas y los árboles que dicen «Aquí va» los arma el código con el modelo MGA y el presupuesto: no se cambian aquí.",
  };
}

/** Pide validar y armar el PDF otra vez, como cuando Hugo cambia un capítulo. Lo guardado queda aunque falle. */
async function avisarEdicion(formulacionId: string): Promise<{ pdf: string }> {
  try {
    await inngest.send(formulacionEditada.create({ formulacionId }));
    return { pdf: "Hugo vuelve a validar el documento y arma el PDF en unos minutos. Hasta entonces el documento no se puede aprobar." };
  } catch (err) {
    console.error(`editarCapitulo: no se pudo avisar del cambio en ${formulacionId}:`, err);
    return { pdf: "El cambio quedó guardado, pero no se pudo pedir el PDF nuevo: el que hay es de antes. Repite la misma entrega para pedirlo otra vez o que la persona lo arme en la app, en la carpeta del documento técnico. Díselo." };
  }
}

const releer = "pide leerDocumentoTecnico con `paraEditar` y el capítulo";

/** Cambia un capítulo en su sitio, con los mismos controles de Hugo y los que pide no tener un turno. */
export async function editarCapitulo(proyectoId: string, entrada: EdicionCapitulo, usuarioId: string) {
  const { capitulo: id, version, operaciones, citas: pedidas = [], motivo, aceptarAvisos } = entrada;
  const entrega = ["editarCapitulo", version, id, operaciones];
  const previa = await entregaGuardada({ proyectoId, usuarioId, entrega });
  if (previa === "deshecho") return motivoSinGuardar(previa, releer);
  const f = await documentoEditable(proyectoId);
  if (!("documento" in f)) return previa ? { guardado: true, aviso: `${YA_ESTABA} Después cambió el estado del documento: ${f.error}` } : f;
  if (previa) {
    // Si el aviso falló la primera vez, este reintento es el que lo arregla.
    const pendiente = !dictamenVigente(f) || f.pdfDeEdicion < f.edicionesDocumento;
    return { guardado: true, aviso: YA_ESTABA, version: versionDelDocumento(f), ...(pendiente && (await avisarEdicion(f.id))) };
  }
  if (version !== versionDelDocumento(f)) return versionVieja(releer);

  const plantilla = capituloPorId(id);
  const antes = f.documento.capitulos.find((c) => c.id === id);
  if (!plantilla || !antes) return { error: `No hay un capítulo redactado con id "${id}".`, capitulos: f.documento.capitulos.map((c) => c.id) };
  const aplicado = aplicarOperacionesCapitulo(antes, operaciones);
  if ("error" in aplicado) return { error: aplicado.error.replace("de leerCapitulo", "de leerDocumentoTecnico con paraEditar") };
  const { capitulo: despues, fragmentos } = aplicado;
  if (mismoValor(antes, despues)) return { guardado: false, sigue: "El capítulo queda igual. No se guardó nada." };
  const roto = marcadoresRotos(textoCapitulo(antes) ?? "", textoCapitulo(despues) ?? "");
  if (roto) return { error: `${roto} No se guardó nada.` };

  const [datos, { lecturas, citas, errores }] = await Promise.all([obtenerDatosDocumento(proyectoId), lecturasDeCitas(proyectoId, pedidas)]);
  const problemas = errores.map((e) => e.error);
  const fuentes: string[] = [];
  for (const c of citas) {
    if (errores.some((e) => e.documento === c.documento)) continue;
    const ubicada = ubicarCita(c.documento, c.fragmento, lecturas);
    if ("error" in ubicada) problemas.push(ubicada.error);
    else fuentes.push(`${c.documento}${ubicada.pagina ? `, página ${ubicada.pagina}` : ""}: «${ubicada.fragmento}»`);
  }
  if (problemas.length > 0) return { error: "Hay citas que no se pudieron comprobar. No se guardó nada.", problemas };

  const { avisos, sinCotejar } = revisarCifrasNuevas(fragmentos, citas, lecturas, datos);
  if (avisos.length > 0 && !aceptarAvisos) {
    return { guardado: false, avisos, sinCotejar, sigue: "No se guardó nada. Corrige lo que puedas. Lo demás muéstraselo a la persona y, si decide guardarlo así, repite la entrega con `aceptarAvisos: true`: los avisos quedan escritos en el chat." };
  }

  const { resultado, chat } = await guardarCambio({
    proyectoId, usuarioId, fase: "formulacion", pieza: `documento:${f.id}`, chat: `${PREFIJO_CHAT_CLAUDE}Documento técnico`, entrega,
    equipo: `Cambié desde Claude el capítulo ${plantilla.titulo}.`,
    hugo: notaDeClaude(
      `Cambió el capítulo ${plantilla.titulo}. ${motivo}`,
      fuentes.length > 0 && `De dónde sale:\n${fuentes.map((x) => `- ${x}`).join("\n")}`,
      avisos.length > 0 && `Quedó guardado con estos avisos, sin resolver:\n${avisos.map((a) => `- ${a}`).join("\n")}`,
      `Sin comprobar:\n${sinCotejar.map((s) => `- ${s}`).join("\n")}`,
    ),
    // Otro capítulo también cuenta: puede haber cambiado lo que Claude leyó para escribir este.
    comprobar: async (tx) => {
      const [fila] = await tx.select({ ediciones: formulaciones.edicionesDocumento }).from(formulaciones).where(eq(formulaciones.id, f.id)).for("update");
      return fila?.ediciones === f.edicionesDocumento;
    },
    edicion: [{ tipo: "capitulo", formulacionId: f.id, capitulo: id, antes, despues, fragmentos }],
  });
  if (resultado !== "guardado" && resultado !== "ya_estaba") return motivoSinGuardar(resultado, releer);
  const [aviso, ahora] = await Promise.all([avisarEdicion(f.id), obtenerUltimaFormulacion(proyectoId)]);
  return {
    guardado: true, ...(resultado === "ya_estaba" && { aviso: YA_ESTABA }), capitulo: plantilla.titulo, cambios: fragmentos, ...(avisos.length > 0 && { avisosAceptados: avisos }), sinCotejar,
    ...(ahora?.id === f.id && { version: versionDelDocumento(ahora) }), ...aviso, chat, deshacer: DESHACER,
  };
}
