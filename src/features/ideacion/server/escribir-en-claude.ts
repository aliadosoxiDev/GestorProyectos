import "server-only";
import type { z } from "zod";
import { expedienteConMetadatos } from "@/db/expediente";
import type { CalculoIdea, Ideacion, PerfilIdea, RespuestaIdea } from "@/db/schema";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { preferenciasProyecto } from "@/features/conversaciones/server/preferencias";
import type { DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { documentosConsultables } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { inngest } from "@/inngest/client";
import { ideacionEntregada } from "@/inngest/events";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { crearIdeacion } from "../data/crear-ideacion";
import { obtenerFicha } from "../data/obtener-ficha";
import { obtenerUltimaIdeacion } from "../data/obtener-ultima-ideacion";
import { marcarIdeacionFallida } from "../data/marcar-ideacion-fallida";
import { observacionesDeAlcance, textoAlcanceIdeador } from "../domain/alcance-idea";
import { calculosDeLlamadas, calculosVigentes, sumarCalculos } from "../domain/calculos";
import { fuentesSinArchivo, observacionSinArchivo } from "../domain/documento-de-fuente";
import { contradiceLaFicha, ESCRITA_EN_CLAUDE, informeDeClaude, paginasSinHallazgo, type HallazgoDeClaude } from "../domain/entrega";
import { IdeacionNoDisponibleError } from "../domain/estados";
import { normalizarPerfil, revisarForma } from "../domain/forma";
import { textoDecisiones } from "../domain/preguntas";
import { dotacionEnPrefactibilidad, reconstruccionSinAcreditar, seccionesVacias } from "../domain/validacion";
import type { perfilIdeaSchema } from "../schemas";
import { CATALOGO_CLASIFICACION, INSTRUCCIONES } from "./agente-ideador";
import { herramientasLecturaExpediente } from "./consultar-sin-idea";
import { corregirCitasConExpediente, cotejoConExpediente } from "./cotejo-expediente";
import { TERRITORIOS_OXI, textoFicha } from "./ficha";
import { prepararIdeacion, revisarLaAnterior } from "./lanzar-idea";

const COMO_SE_ENTREGA = `=== CÓMO SE HACE DESDE CLAUDE ===
Las reglas de abajo son las que sigue Hugo. Aquí el perfil lo escribes tú con la persona.
- Antes de escribir, lee el expediente: verExpediente para saber qué hay, buscarEnExpediente y leerDocumentoExpediente para cada cifra, y calcularTablasExpediente o cruzarTablasExpediente para totales y conteos. La población casi siempre está en una tabla por sede o por municipio aunque ningún documento traiga el total.
- Lee también leerIdea (lo que ya hay y su dictamen) y leerMemoria. La norma está en buscarEnReferencia y los productos de la MGA en buscarCatalogoDnp.
- Si una duda cambia el proyecto de fondo, pregúntasela a la persona. Lo que decida va en decisiones, con sus palabras. No pongas ahí algo que solo propusiste tú.
- Si buscas en internet, manda en investigacion cada dato que uses, con la página que abriste. Una página citada en fuentes que no esté ahí no se recibe.
- Cada total o conteo que calculaste va en cuentas con la misma entrada que usaste en la herramienta. El código la repite, y sin eso la cifra sale como no respaldada.
- Muéstrale el perfil a la persona antes de entregarlo con entregarIdea. El código revisa forma, cifras, fuentes y alcance, y si algo no cuadra te devuelve los errores sin guardar.
- Después lo revisa el validador de Hugo en unos minutos. Lee su dictamen con leerIdea y ofrécele a la persona corregir lo que señale. Aprobar la idea se hace en la app.`;

/** Lo mismo que recibe Hugo para armar la idea, sin lo que Claude lee con sus otras herramientas. Null si el proyecto no existe. */
export async function guiaIdeaParaClaude(proyectoId: string, criterios: string): Promise<string | null> {
  const [proyecto, alcance, preferencias, ultima] = await Promise.all([
    obtenerFicha(proyectoId),
    obtenerAlcanceConfirmado(proyectoId),
    preferenciasProyecto(proyectoId),
    obtenerUltimaIdeacion(proyectoId),
  ]);
  if (!proyecto) return null;
  if (proyecto.estado !== "ideacion") throw new IdeacionNoDisponibleError("Solo se escribe la idea de un proyecto en ideación");
  const anterior = ultima?.perfil ? ultima : null;
  return [
    COMO_SE_ENTREGA,
    `=== REGLAS DE LA IDEA ===\n${INSTRUCCIONES}`,
    CATALOGO_CLASIFICACION,
    TERRITORIOS_OXI,
    textoFicha(proyecto),
    preferencias,
    criterios,
    anterior ? textoDecisiones(anterior.respuestas) : "",
    anterior ? "=== IDEA ANTERIOR ===\nYa hay una, está en leerIdea. Cambia lo que pide la persona y lo que eso arrastra, y conserva lo demás. Entrega el perfil completo, no solo lo que cambió." : "",
    alcance ? textoAlcanceIdeador(alcance) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Herramientas que cuentan, por su nombre en el conector. */
export const HERRAMIENTAS_DE_CUENTAS = ["calcularTablasExpediente", "cruzarTablasExpediente", "calcular"] as const;
export type CuentaDeClaude = { herramienta: (typeof HERRAMIENTAS_DE_CUENTAS)[number]; entrada: Record<string, unknown> };

/**
 * Repite las cuentas que hizo Claude. No se le recibe el resultado: así una
 * cifra solo queda respaldada si la da el código con el expediente de hoy.
 */
async function repetirCuentas(cuentas: readonly CuentaDeClaude[], documentos: readonly DocumentoConMetadatos[]) {
  const herramientas = { ...herramientasLecturaExpediente(documentos), calcular: herramientaCalcular };
  const calculos: CalculoIdea[] = [];
  const errores: string[] = [];
  for (const [i, { herramienta, entrada }] of cuentas.entries()) {
    const { inputSchema, execute } = herramientas[herramienta] as unknown as { inputSchema: z.ZodType; execute: (entrada: unknown, opciones: object) => Promise<unknown> };
    const leida = inputSchema.safeParse(entrada);
    if (!leida.success) {
      errores.push(`La cuenta ${i + 1} no tiene la entrada de ${herramienta}: ${leida.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join(", ")}`);
      continue;
    }
    const output = await execute(leida.data, { toolCallId: "claude", messages: [], context: undefined });
    const hechas = calculosDeLlamadas([{ toolName: herramienta, input: leida.data, output }], documentos);
    if (hechas.length === 0) errores.push(`La cuenta ${i + 1} (${herramienta}) no dio ninguna cifra: ${JSON.stringify(output).slice(0, 400)}`);
    calculos.push(...hechas);
  }
  return { calculos, errores };
}

export type EntregaDeIdea = {
  proyectoId: string;
  autor: string;
  hiloId: string;
  perfil: z.output<typeof perfilIdeaSchema>;
  investigacion: HallazgoDeClaude[];
  cuentas: CuentaDeClaude[];
  decisiones: RespuestaIdea[];
  /** Qué cambia frente a la idea que ya había. */
  queCambia: string | null;
  /** Recibirla aunque queden avisos: el validador los vuelve a poner en su dictamen. */
  aceptarAvisos: boolean;
};

export type ResultadoIdea = { recibida: true } | { recibida: false; errores: string[]; avisos: string[] };

const enTexto = (o: { detalle: string; sugerencia: string }) => `${o.detalle} ${o.sugerencia}`;

/** Lo que revisa el código antes de recibirla. Los errores no se aceptan nunca y los avisos, solo si la persona los conoce. */
async function revisarEntrega({ proyectoId, ...entrega }: EntregaDeIdea, base: Ideacion | null) {
  const [proyecto, documentos, alcance, indice] = await Promise.all([
    obtenerFicha(proyectoId),
    expedienteConMetadatos(proyectoId),
    obtenerAlcanceConfirmado(proyectoId),
    obtenerIndice(),
  ]);
  if (!proyecto) throw new Error(`El proyecto ${proyectoId} no existe`);

  const informe = informeDeClaude(base?.investigacion ?? null, entrega.investigacion);
  const cuentas = await repetirCuentas(entrega.cuentas, documentos);
  const calculos = sumarCalculos(calculosVigentes(base?.calculos ?? [], documentos), cuentas.calculos);
  const { perfil } = await corregirCitasConExpediente(normalizarPerfil(entrega.perfil), documentos, alcance);
  const { observaciones: sinRespaldo } = await cotejoConExpediente(perfil, documentos, calculos, alcance);
  // Los mismos nombres que acepta el validador.
  const nombres = [...documentos.map((d) => d.nombre), ...documentosConsultables(indice, "chat", null).map((d) => d.titulo), ...(alcance ? [DOCUMENTO_ALCANCE] : [])];
  const sinPagina = paginasSinHallazgo(perfil, informe);
  return {
    perfil,
    informe,
    calculos,
    errores: [
      ...revisarForma(perfil).map(enTexto),
      ...contradiceLaFicha(perfil, proyecto),
      ...cuentas.errores,
      ...(sinPagina.length > 0 ? [`Estas páginas están en fuentes y no en investigacion: ${sinPagina.join(", ")}. Manda ahí el dato que leíste en cada una, o quita la fuente.`] : []),
    ],
    avisos: [
      ...observacionesDeAlcance(perfil, alcance),
      ...sinRespaldo,
      ...observacionSinArchivo(fuentesSinArchivo(perfil.fuentes, nombres)),
      ...dotacionEnPrefactibilidad(perfil, proyecto.fase),
      ...reconstruccionSinAcreditar(perfil, proyecto.modalidad),
      ...seccionesVacias(perfil),
    ].map(enTexto),
  };
}

const paginasDe = (idea: Ideacion | null) => idea?.traza.flatMap((e) => (e.tipo === "investigacion" ? e.paginas : [])) ?? [];

/** Las páginas y la propuesta en la traza: de ahí las toma un ajuste que se base en esta idea. */
function trazaDeEntrega(perfil: PerfilIdea, investigacion: readonly HallazgoDeClaude[], base: Ideacion | null): Ideacion["traza"] {
  const en = new Date().toISOString();
  const paginas = [...new Map([...paginasDe(base), ...investigacion].map(({ url, titulo }) => [url, { url, titulo }])).values()];
  return [
    ...(paginas.length > 0 ? [{ tipo: "investigacion" as const, en, consultas: [], paginas, hallazgos: true, ...(investigacion.length === 0 && { reutilizada: true }) }] : []),
    { tipo: "propuesta", en, ronda: 1, nombre: perfil.nombre, enClaude: true },
  ];
}

/**
 * Recibe una idea escrita en Claude. Pasa por los mismos controles de código
 * que la de Hugo y queda en manos del validador, que corre en Inngest porque
 * tarda más de lo que Claude espera una respuesta.
 */
export async function recibirIdeaDeClaude(entrega: EntregaDeIdea): Promise<ResultadoIdea> {
  const { proyectoId, autor, hiloId, investigacion, decisiones, queCambia, aceptarAvisos } = entrega;
  const revision = await revisarEntrega(entrega, (await prepararIdeacion(proyectoId)).basadaEn);
  const { errores, avisos, perfil, informe, calculos } = revision;
  if (errores.length > 0 || (avisos.length > 0 && !aceptarAvisos)) return { recibida: false, errores, avisos };

  // Otra vez: revisar toma unos segundos y alguien pudo lanzar o aprobar una idea mientras tanto.
  const { basadaEn } = await prepararIdeacion(proyectoId);
  await revisarLaAnterior({ basadaEn, autor, comentario: queCambia });
  const { id: ideacionId } = await crearIdeacion({
    proyectoId,
    iniciadaPor: autor,
    indicaciones: ["Idea escrita en Claude.", queCambia].filter(Boolean).join(" "),
    basadaEn: basadaEn?.id ?? null,
    respuestas: [...(basadaEn?.respuestas ?? []), ...decisiones],
    origen: "equipo",
    hiloId,
    entregada: { perfil, modelo: ESCRITA_EN_CLAUDE, investigacion: informe, calculos, traza: trazaDeEntrega(perfil, investigacion, basadaEn) },
  });
  try {
    await inngest.send(ideacionEntregada.create({ ideacionId, proyectoId }));
  } catch (err) {
    await marcarIdeacionFallida({ ideacionId, error: "No se pudo pedir la revisión del validador. Entrégala otra vez desde Claude." });
    throw err;
  }
  return { recibida: true };
}
