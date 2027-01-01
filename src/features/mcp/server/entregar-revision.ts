import "server-only";
import { z } from "zod";
import type { FaseHilo } from "@/db/schema";
import { ubicarCita } from "@/features/agentes/domain/soportes";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { PREFIJO_CHAT_CLAUDE } from "@/features/conversaciones/hilos";
import { obtenerDatosDocumento } from "@/features/formulacion/data/obtener-datos-documento";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { capituloPorId } from "@/features/formulacion/domain/capitulos";
import { documentoEnTexto } from "@/features/formulacion/domain/documento-texto";
import { dictamenVigente, formulacionEnProceso } from "@/features/formulacion/domain/estados";
import { documentoConDatos, reemplazarMarcadores, valoresMarcadores } from "@/features/formulacion/vistas";
import { obtenerIdeaParaLeer } from "@/features/ideacion/data/obtener-idea-para-leer";
import { ESCRITA_EN_CLAUDE } from "@/features/ideacion/domain/entrega";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { textosDeClaude, tocaLoDeClaude } from "../autoria";
import { guardarCambio } from "../data/guardar-cambio";
import { listarEdiciones } from "../data/listar-ediciones";
import { versionDelDocumento } from "./editar-capitulo";
import { DESAPARECIO } from "./herramienta-mcp";
import { motivoSinGuardar, notaDeClaude, versionVieja, YA_ESTABA } from "./respuesta-cambio";

/** La lista de control. Se responde entera: un punto que no se pudo revisar se dice. */
export const PUNTOS = {
  cifras: { nombre: "Cifras", que: "Cada cifra está en el documento que la respalda y no cambia de una parte a otra." },
  poblacion: { nombre: "Población", que: "Las personas afectadas y las beneficiadas son las mismas en toda la pieza y dicen de dónde salen." },
  plazos: { nombre: "Plazos", que: "La duración, las fechas y los hitos coinciden entre sí y con el cronograma." },
  alcance: { nombre: "Alcance", que: "Los municipios, las sedes, los componentes y las cantidades son los de leerAlcance." },
  presupuesto: { nombre: "Presupuesto", que: "El total y los valores por componente son los de leerPresupuesto, o el rango de la idea tiene una base." },
  fuentes: { nombre: "Fuentes", que: "Lo que se afirma cita un documento original que lo dice, no uno escrito por Hugo o por Claude." },
} as const;
export type Punto = keyof typeof PUNTOS;
const IDS = Object.keys(PUNTOS) as [Punto, ...Punto[]];
const NOMBRE_RESULTADO = { bien: "bien", con_hallazgos: "con hallazgos", no_pude: "no se pudo revisar" } as const;

const puntoSchema = z.object({
  resultado: z.enum(["bien", "con_hallazgos", "no_pude"]),
  nota: z.string().trim().min(15).max(600).describe("Contra qué lo comparaste, o por qué no pudiste."),
});

export const revisionSchema = z.object({
  pieza: z.enum(["documento", "idea"]),
  version: z.string().trim().min(1).max(40).describe("La de leerGuiaRevision."),
  puntos: z.object(Object.fromEntries(IDS.map((id) => [id, puntoSchema])) as Record<Punto, typeof puntoSchema>),
  hallazgos: z
    .array(
      z.object({
        punto: z.enum(IDS),
        fragmento: z.string().trim().min(12).max(500).describe("Frase literal de la pieza donde está el problema."),
        problema: z.string().trim().min(15).max(800),
        sugerencia: z.string().trim().min(10).max(800),
        severidad: z.enum(["alta", "media", "baja"]),
        soporte: z.object({ documento: z.string().trim().min(1).max(300), fragmento: z.string().trim().min(12).max(500) }).optional().describe("Frase literal del expediente que lo muestra."),
      }),
    )
    .max(20),
});
export type Revision = z.infer<typeof revisionSchema>;

type Pieza = {
  nombre: string;
  fase: FaseHilo;
  ideacionId: string | null;
  id: string;
  version: string;
  texto: string;
  /** Las palabras que escribió Claude en ella: no se revisa a sí mismo. */
  deClaude: ReturnType<typeof textosDeClaude>;
  /** El dictamen de Hugo, que se muestra al entregar. */
  dictamen: unknown;
};

/** Todos los textos de un objeto, uno por línea: para buscar una frase sin las comillas escapadas del JSON. */
const textosDe = (valor: unknown): string[] =>
  typeof valor === "string" ? [valor] : Array.isArray(valor) ? valor.flatMap(textosDe) : valor && typeof valor === "object" ? Object.values(valor).flatMap(textosDe) : [];

async function piezaDocumento(proyectoId: string): Promise<Pieza | { error: string }> {
  const f = await obtenerUltimaFormulacion(proyectoId);
  if (!f?.documento || formulacionEnProceso(f.estado)) return { error: "No hay un documento técnico terminado para revisar. Puede que Hugo lo esté redactando." };
  const [datos, ediciones] = await Promise.all([f.estado === "aprobada" && f.datos ? f.datos : obtenerDatosDocumento(proyectoId), listarEdiciones(proyectoId)]);
  const valores = valoresMarcadores(datos);
  const deClaude = textosDeClaude(ediciones.filter((e) => !e.deshecha), f.id, (t) => reemplazarMarcadores(t, valores));
  const texto = documentoEnTexto(documentoConDatos(f.documento, datos));
  return {
    nombre: "el documento técnico", fase: "formulacion", ideacionId: null, id: f.id, deClaude, texto,
    // El texto trae cifras del modelo, el presupuesto y el cronograma, que cambian sin editar el documento.
    version: `${versionDelDocumento(f)}-${huellaTexto(texto).slice(0, 8)}`,
    dictamen: f.validacion ? { ...(!dictamenVigente(f) && { aviso: "El documento cambió después de este dictamen." }), pasa: f.validacion.pasa, resumen: f.validacion.resumen, observaciones: f.validacion.observaciones } : "Todavía no tiene dictamen.",
  };
}

async function piezaIdea(proyectoId: string): Promise<Pieza | { error: string }> {
  const idea = await obtenerIdeaParaLeer(proyectoId);
  if (!idea) return DESAPARECIO;
  const { propuesta } = idea;
  if (!propuesta?.perfil) return { error: "El proyecto todavía no tiene una idea propuesta para revisar." };
  if (propuesta.modelo === ESCRITA_EN_CLAUDE) return { error: "Esta idea la escribiste tú: revisarla no sería una segunda opinión. La revisa el validador de Hugo, y su dictamen sale en leerIdea." };
  return {
    nombre: "la idea", fase: "ideacion", ideacionId: propuesta.id, id: propuesta.id, deClaude: [],
    version: `${propuesta.id.slice(0, 8)}-${huellaTexto(JSON.stringify(propuesta.perfil)).slice(0, 8)}`,
    texto: `Las citas [n] son la posición, desde 1, en "fuentes".\n${JSON.stringify(propuesta.perfil, null, 2)}`,
    dictamen: propuesta.validacion ?? "Todavía no tiene dictamen.",
  };
}

const leerPieza = (proyectoId: string, pieza: Revision["pieza"]) => (pieza === "documento" ? piezaDocumento(proyectoId) : piezaIdea(proyectoId));

const capitulosDeClaude = (pieza: Pieza) => [...new Set(pieza.deClaude.map((d) => capituloPorId(d.capitulo)?.titulo ?? d.capitulo))];

/** La pieza para una segunda lectura, con la lista de control y sin el dictamen de Hugo. */
export async function guiaDePieza(proyectoId: string, cual: Revision["pieza"]) {
  const pieza = await leerPieza(proyectoId, cual);
  if ("error" in pieza) return pieza;
  const propios = capitulosDeClaude(pieza);
  return [
    `=== CÓMO SE REVISA ${pieza.nombre.toUpperCase()} ===`,
    `version: ${pieza.version}`,
    "Es una segunda lectura. Hugo ya dejó su dictamen y no está aquí a propósito: sale al entregar. No lo busques antes.",
    `Responde los seis puntos, todos. Si no pudiste revisar uno, dilo con no_pude:\n${IDS.map((id) => `- ${id}: ${PUNTOS[id].que}`).join("\n")}`,
    "Compara con el expediente, leerAlcance y leerPresupuesto, no con tu memoria. Cada hallazgo copia la frase exacta de la pieza. Si todo está bien, entrega la lista sin hallazgos: no los inventes.",
    "No reabras lo que el equipo ya decidió. Entrega con entregarRevision, que la deja en el chat del proyecto. No cambia la pieza ni su dictamen, ni impide aprobarla.",
    propios.length > 0 ? `Estos capítulos tienen texto que escribiste tú: ${propios.join(", ")}. Ese texto no lo revisas: los hallazgos sobre él no se reciben.` : "",
    `=== ${pieza.nombre.toUpperCase()} ===\n${pieza.texto}`,
  ].filter(Boolean).join("\n\n");
}

/** Recibe la revisión completa y la deja en el chat. No toca la pieza ni su dictamen. */
export async function entregarRevision(proyectoId: string, entrada: Revision, usuarioId: string) {
  const { version, puntos, hallazgos } = entrada;
  const releer = `pide leerGuiaRevision con pieza ${entrada.pieza}`;
  const pieza = await leerPieza(proyectoId, entrada.pieza);
  if ("error" in pieza) return pieza;
  if (version !== pieza.version) return versionVieja(releer);

  const problemas: { donde: string; error: string }[] = [];
  for (const id of IDS) {
    const suyos = hallazgos.filter((h) => h.punto === id).length;
    if (puntos[id].resultado === "con_hallazgos" && suyos === 0) problemas.push({ donde: `puntos.${id}`, error: "Dice con_hallazgos y no trae ninguno." });
    if (puntos[id].resultado === "bien" && suyos > 0) problemas.push({ donde: `puntos.${id}`, error: `Dice bien y trae ${suyos === 1 ? "un hallazgo" : `${suyos} hallazgos`}.` });
  }
  const textoDePieza = [pieza.texto, ...(entrada.pieza === "idea" ? textosDe(JSON.parse(pieza.texto.slice(pieza.texto.indexOf("{")))) : [])].join("\n");
  const enPieza = [{ documento: "pieza", texto: textoDePieza, paginas: null }];
  hallazgos.forEach((h, i) => {
    const donde = `hallazgos.${i + 1}.fragmento`;
    if ("error" in ubicarCita("pieza", h.fragmento, enPieza)) problemas.push({ donde, error: `«${h.fragmento.slice(0, 80)}» no está en ${pieza.nombre}. Copia la frase tal cual.` });
    else if (tocaLoDeClaude(pieza.texto, h.fragmento, pieza.deClaude)) problemas.push({ donde, error: "Esa frase incluye texto que escribiste tú. Cita solo lo de Hugo. Si lo tuyo está mal, corrígelo con editarCapitulo cuando la persona lo pida." });
  });
  const conSoporte = hallazgos.flatMap((h, i) => (h.soporte ? [{ ...h.soporte, i }] : []));
  const { lecturas, citas, errores } = await lecturasDeCitas(proyectoId, conSoporte);
  const soportes = new Map<number, string>();
  for (const c of citas) {
    const ubicada = errores.find((e) => e.documento === c.documento) ?? ubicarCita(c.documento, c.fragmento, lecturas);
    if ("error" in ubicada) problemas.push({ donde: `hallazgos.${c.i + 1}.soporte`, error: ubicada.error });
    else soportes.set(c.i, `${c.documento}${ubicada.pagina ? `, página ${ubicada.pagina}` : ""}: «${ubicada.fragmento}»`);
  }
  if (problemas.length > 0) return { error: "La revisión no se recibió. Corrige esto y entrégala completa otra vez.", problemas };

  const sinSoporte = hallazgos.length - soportes.size;
  const propios = capitulosDeClaude(pieza);
  const { resultado, chat } = await guardarCambio({
    proyectoId, usuarioId, fase: pieza.fase, ideacionId: pieza.ideacionId, pieza: `revision:${pieza.id}`,
    chat: `${PREFIJO_CHAT_CLAUDE}Revisión de ${pieza.nombre}`, entrega: ["entregarRevision", entrada],
    equipo: `Le pedí a Claude una segunda lectura de ${pieza.nombre}.`,
    hugo: notaDeClaude(
      `Segunda lectura de ${pieza.nombre}, versión ${version}. Es una opinión: no cambia nada, no reemplaza el dictamen y no impide aprobar.`,
      IDS.map((id) => `- **${PUNTOS[id].nombre}**, ${NOMBRE_RESULTADO[puntos[id].resultado]}. ${puntos[id].nota}`).join("\n"),
      ...hallazgos.map((h, i) => `**${i + 1}. ${PUNTOS[h.punto].nombre}, severidad ${h.severidad}.** ${h.problema}\n\nDice: «${h.fragmento}»\n\nSugerencia: ${h.sugerencia}${soportes.has(i) ? `\n\nSoporte: ${soportes.get(i)}` : ""}`),
      hallazgos.length === 0 && "No encontró problemas en lo que pudo revisar.",
      sinSoporte > 0 && `${sinSoporte === 1 ? "Un hallazgo no cita" : `${sinSoporte} hallazgos no citan`} un documento del expediente: hay que comprobarlos.`,
      propios.length > 0 && `No revisó lo que el mismo Claude escribió en ${propios.join(", ")}.`,
    ),
  });
  if (resultado !== "guardado" && resultado !== "ya_estaba") return motivoSinGuardar(resultado, releer);
  return {
    recibida: true, ...(resultado === "ya_estaba" && { aviso: YA_ESTABA }), chat,
    donde: "En la app, dentro del proyecto, en el selector de chats de Hugo. La ve todo el equipo, y Hugo la lee si siguen en ese chat.",
    dictamenDeHugo: pieza.dictamen,
    noComprobado: "El código comprobó que cada frase y cada soporte existen, no que el problema sea cierto.",
    sigue: "Compárala con el dictamen de Hugo y dile a la persona en qué coinciden y en qué no. Los cambios los decide ella.",
  };
}
