import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  documentos, evaluaciones, formulaciones, ideaciones, mensajesFase, presupuestos, proyectos, resultadosRequisito, textosDocumento,
  type CapituloDocumento, type ResultadoComprobacion, type Veredicto,
} from "@/db/schema";
import { deshacerEdicionFase } from "@/features/agentes/data/deshacer-edicion-fase";
import { esNotaExterna } from "@/features/agentes/domain/nota-externa";
import { ESCRITA_EN_CLAUDE } from "@/features/ideacion/domain/entrega";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { crearDocumentoConVersion, crearEvaluacion, crearProyecto, crearRequisitos, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { cronogramaCompleto, presupuestoCompleto } from "@test/fixtures/presupuesto";

const enviar = vi.hoisted(() => vi.fn());
vi.mock("@/inngest/client", async () => {
  const { Inngest } = await import("inngest");
  return { inngest: Object.assign(new Inngest({ id: "prueba" }), { send: enviar }) };
});

import { herramientasMcp } from "./herramientas";

const proyecto = "Sedes de prueba";
let proyectoId: string;
let usuarioId: string;

/** Como llega de Claude: pasa por el esquema. */
async function usar(nombre: string, entrada: object = {}, en = proyecto) {
  const h = herramientasMcp().find((x) => x.nombre === nombre)!;
  return (await h.ejecutar(h.esquema.parse({ proyecto: en, ...entrada }), usuarioId)) as Record<string, never>;
}
/** Compara y después guarda con el comprobante, como cuando la persona lo pide. */
async function guardar(entrada: object, en = proyecto) {
  const primera = (await usar("corregirRequisito", entrada, en)) as { comprobante?: string };
  return primera.comprobante ? usar("corregirRequisito", { ...entrada, comprobante: primera.comprobante }, en) : primera;
}
async function soporte(nombre: string, texto: string, id = proyectoId) {
  await crearDocumentoConVersion(id, nombre);
  const [doc] = await db.select().from(documentos).where(eq(documentos.nombre, nombre));
  await db.insert(textosDocumento).values({ versionId: doc.versionActualId!, version: VERSION_EXTRACCION, estado: "texto", paginas: 1, texto, caracteres: texto.length });
}
const mensajes = () => db.select().from(mensajesFase).orderBy(desc(mensajesFase.createdAt), desc(mensajesFase.id));
const deshacer = async () => deshacerEdicionFase({ proyectoId, mensajeId: (await mensajes())[0].id, usuarioId });

beforeEach(async () => {
  enviar.mockReset().mockResolvedValue({});
  usuarioId = await crearUsuario();
  proyectoId = (await crearProyecto({ nombre: proyecto, estado: "en_evaluacion" })).id;
});

const comprobacion = (id: string, pregunta: string, otra: Partial<ResultadoComprobacion> = {}): ResultadoComprobacion => ({
  id, pregunta, fuente: "Anexo 1", condicion: null, respuesta: "no", evidencia: "Evidencia de Hugo", votos: null, ...otra,
});
const LISTA = [
  comprobacion("A.1", "¿Está el certificado de tradición del predio?"),
  comprobacion("A.2", "¿Está la licencia ambiental?", { respuesta: "si" }),
  comprobacion("A.3", "¿Está el permiso de ocupación de cauce?", { condicion: "Si la obra interviene un río" }),
];

async function conEvaluacion(filas: { codigo: string; veredicto: Veredicto; comprobaciones?: ResultadoComprobacion[]; obligatorio?: boolean; discrepancias?: number }[]) {
  const requisitos = await crearRequisitos(filas.map(({ codigo }) => ({ codigo })));
  const { id: evaluacionId } = await crearEvaluacion(proyectoId);
  await db.update(evaluaciones).set({ estado: "esperando_revision" }).where(eq(evaluaciones.id, evaluacionId));
  await db.insert(resultadosRequisito).values(
    filas.map(({ codigo, veredicto, comprobaciones = [], obligatorio = true, discrepancias = 0 }, i) => ({
      evaluacionId, requisitoId: requisitos[i].id, codigo, nombre: `Requisito ${codigo}`, obligatorio, veredicto, justificacion: "Justificación de Hugo", comprobaciones,
      discrepancias: Array.from({ length: discrepancias }, () => ({ veredicto: "cumple" as const, corridas: 1, justificacion: "Otra corrida" })),
    })),
  );
  return evaluacionId;
}
const fila = async (codigo: string) => (await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.codigo, codigo)))[0];
const guia = async (codigo: string) => ((await usar("leerGuiaRevision", { pieza: "evaluacion", codigo })) as unknown as { requisitos: { version: string }[] }).requisitos[0];

describe("leerGuiaRevision, evaluación", () => {
  it("trae solo lo dudoso, sin el veredicto de Hugo ni por qué está ahí", async () => {
    await conEvaluacion([
      { codigo: "R-1", veredicto: "cumple" },
      { codigo: "R-2", veredicto: "cumple", obligatorio: false },
      { codigo: "R-3", veredicto: "no_cumple" },
      { codigo: "R-4", veredicto: "no_cumple", discrepancias: 1 },
      { codigo: "R-5", veredicto: "parcial", comprobaciones: LISTA },
    ]);
    const r = (await usar("leerGuiaRevision", { pieza: "evaluacion" })) as unknown as { requisitos: { codigo: string }[]; otros: object[]; sobreLosOtros: string };
    expect(r.requisitos.map((x) => x.codigo)).toEqual(["R-1", "R-4", "R-5"]);
    // Los otros se nombran sin decir qué puso Hugo: un «no cumple» equivocado solo se nota al leer el expediente.
    expect(r.otros).toEqual([{ codigo: "R-2", nombre: "Requisito R-2" }, { codigo: "R-3", nombre: "Requisito R-3" }]);
    expect(r.sobreLosOtros).toContain("pide su guía con `codigo`");
    const texto = JSON.stringify(r.requisitos);
    for (const pista of ["Hugo", "Otra corrida", "parcial", "discrepancia", "veredicto\":"]) expect(texto).not.toContain(pista);
    expect((await guia("R-3")) as object).toMatchObject({ codigo: "R-3" });
  });

  it("dice por qué no hay nada que revisar", async () => {
    expect(await usar("leerGuiaRevision", { pieza: "evaluacion" })).toHaveProperty("error");
    const id = await conEvaluacion([{ codigo: "R-1", veredicto: "parcial" }]);
    await db.update(evaluaciones).set({ estado: "aprobada" }).where(eq(evaluaciones.id, id));
    expect(await usar("leerGuiaRevision", { pieza: "evaluacion" })).toMatchObject({ error: expect.stringContaining("no está en revisión") });
  });
});

describe("corregirRequisito", () => {
  const TRADICION = "Certificado de tradición y libertad. Matrícula 290-1234 a nombre del municipio.";
  const bien = async () => ({
    codigo: "R-5", version: (await guia("R-5")).version,
    respuestas: [
      { id: "A.1", respuesta: "si", explicacion: "El predio es del municipio.", cita: { documento: "Predio.pdf", fragmento: "Matrícula 290-1234 a nombre del municipio" } },
      { id: "A.2", respuesta: "no", explicacion: "No hay licencia en el expediente.", buscado: ["permiso ambiental"] },
      { id: "A.3", respuesta: "no_aplica", explicacion: "La obra no toca ningún río." },
    ],
  });
  beforeEach(async () => {
    await conEvaluacion([{ codigo: "R-5", veredicto: "parcial", comprobaciones: LISTA }, { codigo: "R-6", veredicto: "cumple" }]);
    await soporte("Predio.pdf", TRADICION);
  });

  it("primero compara, guarda solo si lo piden, y el equipo lo deshace entero", async () => {
    const antes = await fila("R-5");
    const entrada = await bien();
    const primera = await usar("corregirRequisito", entrada);
    expect(primera).toMatchObject({ guardado: false, hoy: { justificacion: "Justificación de Hugo" }, respuestasDistintas: [{ id: "A.1" }, { id: "A.2" }, { id: "A.3" }] });
    expect(await fila("R-5")).toEqual(antes);
    expect(await mensajes()).toHaveLength(0);

    // Sin la comparación, con un comprobante inventado o con otra entrada no se guarda.
    const comprobante = (primera as unknown as { comprobante: string }).comprobante;
    expect(await usar("corregirRequisito", { ...entrada, comprobante: "inventado" })).toMatchObject({ guardado: false, error: expect.stringContaining("comprobante") });
    const otra = structuredClone(entrada);
    otra.respuestas[1].explicacion = "Lo que la persona no vio.";
    expect(await usar("corregirRequisito", { ...otra, comprobante })).toMatchObject({ guardado: false });
    expect(await mensajes()).toHaveLength(0);

    expect(await usar("corregirRequisito", { ...entrada, comprobante })).toMatchObject({ guardado: true });
    const ahora = await fila("R-5");
    expect(ahora).toMatchObject({ veredicto: "parcial", accionRequerida: "Aportar o completar: ¿Está la licencia ambiental?", documentosSoporte: ["Predio.pdf"] });
    expect(ahora.comprobaciones.map((c) => [c.respuesta, c.votos])).toEqual([["si", null], ["no", null], ["no_aplica", null]]);
    expect(ahora.comprobaciones[1].evidencia).toContain("Se buscó en el expediente «licencia ambiental», «permiso ambiental»");
    const [nota, equipo] = await mensajes();
    expect(esNotaExterna(nota)).toBe(true);
    expect(equipo.autor).toBe(usuarioId);

    // Un reintento no se repite ni sale como versión vieja.
    expect(await usar("corregirRequisito", { ...entrada, comprobante })).toMatchObject({ guardado: true, aviso: expect.stringContaining("ya estaba") });
    expect(await mensajes()).toHaveLength(2);
    expect((await deshacer()).resultado).toBe("deshecha");
    expect({ ...(await fila("R-5")), updatedAt: null }).toEqual({ ...antes, updatedAt: null });
    expect(await usar("corregirRequisito", { ...entrada, comprobante })).toMatchObject({ error: expect.stringContaining("deshizo") });
    // Con la versión nueva sí se puede volver a guardar, si la persona lo pide.
    expect(await guardar(await bien())).toMatchObject({ guardado: true });
  });

  it("el veredicto sale de las respuestas: no se acepta otro", async () => {
    const entrada = await bien();
    const juicio = { veredicto: "cumple", justificacion: "A mi juicio el requisito está cumplido." };
    expect(await usar("corregirRequisito", { ...entrada, juicio })).toMatchObject({ error: expect.stringContaining("lo calcula el código") });
    expect(await usar("corregirRequisito", { codigo: "R-6", version: (await guia("R-6")).version, respuestas: entrada.respuestas })).toMatchObject({ error: expect.stringContaining("no tiene comprobaciones") });
  });

  it.each<[string, number, object, string]>([
    ["una cita inventada", 0, { cita: { documento: "Predio.pdf", fragmento: "El predio está saneado y sin deudas" } }, "no está en lo leído"],
    ["un «si» sin cita", 0, { cita: undefined }, "necesita `cita`"],
    ["decir que no está algo que sí está", 0, { respuesta: "no", cita: undefined, buscado: ["marcianos verdes"] }, "sí encontró algo"],
    ["un «no aplica» donde siempre aplica", 1, { respuesta: "no_aplica" }, "aplica siempre"],
  ])("no recibe %s", async (_, i, cambio, error) => {
    const entrada = await bien();
    entrada.respuestas[i] = { ...entrada.respuestas[i], ...cambio } as never;
    const r = (await guardar(entrada)) as unknown as { problemas: { donde: string; error: string }[] };
    expect(r.problemas).toEqual([expect.objectContaining({ donde: LISTA[i].id, error: expect.stringContaining(error) })]);
    expect(await mensajes()).toHaveLength(0);
  });

  it("pide todas las respuestas, una sola vez", async () => {
    const entrada = await bien();
    expect(await usar("corregirRequisito", { ...entrada, respuestas: entrada.respuestas.slice(1) })).toMatchObject({ error: expect.stringContaining("A.1") });
    expect(await usar("corregirRequisito", { ...entrada, respuestas: [...entrada.respuestas, entrada.respuestas[0]] })).toMatchObject({ error: expect.stringContaining("repetidas") });
  });

  it("encuentra por el nombre un documento sin texto, y avisa de los que no pudo buscar", async () => {
    await crearDocumentoConVersion(proyectoId, "Plano escaneado.pdf");
    expect(await usar("corregirRequisito", await bien())).toMatchObject({ noComprobado: [expect.any(String), expect.stringContaining("Plano escaneado.pdf")] });
  });

  it("por el nombre de un archivo sin texto no pide una cita imposible: deja escrito que una persona lo mire", async () => {
    const nombre = "Licencia ambiental pendiente.pdf";
    await crearDocumentoConVersion(proyectoId, nombre);
    const entrada = await bien();
    const r = (await usar("corregirRequisito", entrada)) as unknown as { problemas: { error: string }[] };
    expect(r.problemas).toEqual([{ donde: "A.2", error: expect.stringContaining("leerDocumentoExpediente") }]);
    expect(r.problemas[0].error).not.toContain("cítalo");
    expect(await guardar({ ...entrada, ilegibles: [nombre] })).toMatchObject({ guardado: true, noComprobado: expect.arrayContaining([expect.stringContaining(`tiene que mirar ${nombre}`)]) });
    expect((await fila("R-5")).comprobaciones[1].evidencia).toContain(`Falta que una persona mire ${nombre}`);
    expect((await mensajes())[0].texto).toContain(nombre);
  });

  it("si la pregunta no dice qué buscar, la ausencia queda como no comprobada", async () => {
    const lista = [comprobacion("B.1", "¿Se aporta el certificado vigente?", { respuesta: "si" })];
    await db.update(resultadosRequisito).set({ comprobaciones: lista, veredicto: "cumple" }).where(eq(resultadosRequisito.codigo, "R-6"));
    const r = await guardar({ codigo: "R-6", version: (await guia("R-6")).version, respuestas: [{ id: "B.1", respuesta: "no", explicacion: "No aparece el certificado." }] });
    expect(r).toMatchObject({ guardado: true, noComprobado: expect.arrayContaining([expect.stringContaining("sin comprobar que falte lo de B.1")]) });
    expect((await fila("R-6")).comprobaciones[0].evidencia).toContain("No comprobado");
  });

  it("no deja negar la licencia que sí está buscando solo el verbo de la pregunta", async () => {
    await soporte("Anexo.pdf", "Licencia ambiental otorgada para la intervención del río Claro.");
    const lista = [comprobacion("B.1", "¿Se adjunta la licencia ambiental?", { respuesta: "si" })];
    await db.update(resultadosRequisito).set({ comprobaciones: lista, veredicto: "cumple" }).where(eq(resultadosRequisito.codigo, "R-6"));
    const r = await guardar({ codigo: "R-6", version: (await guia("R-6")).version, respuestas: [{ id: "B.1", respuesta: "no", explicacion: "No se adjunta la licencia.", buscado: ["adjunta licencia"] }] });
    expect(r).toMatchObject({ problemas: [{ donde: "B.1", pasajes: [{ documento: "Anexo.pdf" }] }] });
  });

  it("avisa cuando Hugo corrigió el veredicto y las respuestas quedaron como estaban", async () => {
    await db.update(resultadosRequisito).set({ veredicto: "no_cumple" }).where(eq(resultadosRequisito.codigo, "R-5"));
    expect(await guia("R-5")).toMatchObject({ aviso: expect.stringContaining("se contradice") });
    expect(await usar("leerEvaluacion")).toContain("El veredicto no es el que sale de sus comprobaciones");
    await db.update(resultadosRequisito).set({ veredicto: "parcial" }).where(eq(resultadosRequisito.codigo, "R-5"));
    expect(await guia("R-5")).not.toHaveProperty("aviso");
    expect(await usar("leerEvaluacion")).not.toContain("El veredicto no es el que sale");
  });

  it("encuentra lo que busca aunque el documento lo diga en plural", async () => {
    await soporte("Oficio.pdf", "La corporación relaciona las licencias ambientales vigentes de la obra.");
    expect(await usar("corregirRequisito", await bien())).toMatchObject({ problemas: [{ donde: "A.2", pasajes: [{ documento: "Oficio.pdf" }] }] });
  });

  it("sin lista el veredicto es de Claude, necesita soporte y se ve distinto", async () => {
    const base = { codigo: "R-6", version: (await guia("R-6")).version };
    const juicio = { veredicto: "parcial", justificacion: "La matrícula está, falta el avalúo.", falta: "El avalúo comercial" };
    expect(await usar("corregirRequisito", { ...base, juicio })).toMatchObject({ error: expect.stringContaining("al menos una cita") });
    const citas = [{ documento: "Predio.pdf", fragmento: "Matrícula 290-1234 a nombre" }];
    expect(await guardar({ ...base, juicio: { ...juicio, citas } })).toMatchObject({ guardado: true });
    expect((await fila("R-6")).justificacion).toMatch(/^El veredicto es un juicio de Claude/);
  });

  it("rechaza la versión vieja y la de otro proyecto", async () => {
    const entrada = await bien();
    await db.update(resultadosRequisito).set({ justificacion: "Hugo la cambió" }).where(eq(resultadosRequisito.codigo, "R-5"));
    expect(await usar("corregirRequisito", entrada)).toMatchObject({ error: expect.stringContaining("no es la vigente") });
    const otro = await crearProyecto({ nombre: "Ajeno", estado: "en_evaluacion" });
    expect(await usar("corregirRequisito", entrada, "Ajeno")).toHaveProperty("error");
    await db.insert(evaluaciones).values({ proyectoId: otro.id, estado: "esperando_revision" });
    expect(await usar("corregirRequisito", entrada, "Ajeno")).toMatchObject({ error: expect.stringContaining("no está en la última evaluación") });
    expect((await fila("R-5")).justificacion).toBe("Hugo la cambió");
  });

  it("de dos correcciones distintas a la vez entra una", async () => {
    const una = await bien();
    const otra = structuredClone(una);
    otra.respuestas[1].explicacion = "Otra explicación distinta de la primera.";
    const r = await Promise.all([una, otra].map((e) => guardar(e)));
    expect(r.filter((x) => "guardado" in x)).toHaveLength(1);
    expect(r.filter((x) => "error" in x)).toHaveLength(1);
    expect(await mensajes()).toHaveLength(2);
  });
});

const capitulo = (id: string, ...textos: string[]): CapituloDocumento => ({ id, bloques: textos.map((texto) => ({ tipo: "parrafo", texto })), apartados: [] });
async function conDocumento() {
  await db.update(proyectos).set({ estado: "en_formulacion" }).where(eq(proyectos.id, proyectoId));
  const documento = {
    nombreCorto: "Sedes", duracionMeses: 8, arbolProblemas: null, arbolObjetivos: null, vacios: [],
    capitulos: [capitulo("justificacion", "La obra beneficia a {{poblacion_objetivo}} personas.", "El municipio tiene 12 sedes dañadas."), capitulo("problema", "Las sedes quedaron inseguras tras el sismo.")],
  };
  const validacion = { pasa: false, resumen: "Dictamen secreto de Hugo", observaciones: [] };
  const [f] = await db.insert(formulaciones).values({ proyectoId, estado: "esperando_revision", documento, validacion }).returning();
  return f.id;
}
const doc = async () => (await db.select().from(formulaciones).where(eq(formulaciones.proyectoId, proyectoId)))[0];
const parrafos = async () => (await doc()).documento!.capitulos[0].bloques.map((b) => (b as { texto: string }).texto);

describe("editarCapitulo", () => {
  const leer = async () => (await usar("leerDocumentoTecnico", { paraEditar: true, capitulo: "justificacion" })) as unknown as { version: string; texto: string };
  const edicion = async (otra: object = {}) => ({
    capitulo: "justificacion", version: (await leer()).version, motivo: "El acta nueva suma dos sedes.",
    operaciones: [{ operacion: "reemplazar", buscar: "12 sedes dañadas", reemplazo: "14 sedes dañadas" }],
    citas: [{ documento: "Acta.pdf", fragmento: "Se registran 14 sedes con daño" }], ...otra,
  });
  beforeEach(async () => {
    await conDocumento();
    await soporte("Acta.pdf", "Acta de visita. Se registran 14 sedes con daño estructural. Costo de 320 millones.");
  });

  it("entrega el texto con los marcadores, cambia, pide el PDF y se deshace", async () => {
    expect((await leer()).texto).toContain("{{poblacion_objetivo}}");
    const entrada = await edicion();
    const r = await usar("editarCapitulo", entrada);
    expect(r).toMatchObject({ guardado: true, version: (await leer()).version });
    expect(r.version).not.toBe(entrada.version);
    expect((await parrafos())[1]).toBe("El municipio tiene 14 sedes dañadas.");
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][0]).toMatchObject({ name: "formulacion/editada", data: { formulacionId: (await doc()).id } });
    expect((await mensajes())[0].texto).toContain("Acta.pdf");
    expect((await deshacer()).resultado).toBe("deshecha");
    expect((await parrafos())[1]).toBe("El municipio tiene 12 sedes dañadas.");
  });

  it("si no se pudo pedir el PDF lo dice, y el reintento lo pide sin cambiar dos veces", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    enviar.mockRejectedValueOnce(new Error("caído"));
    const entrada = await edicion();
    expect(await usar("editarCapitulo", entrada)).toMatchObject({ guardado: true, pdf: expect.stringContaining("no se pudo pedir el PDF") });
    expect(await usar("editarCapitulo", entrada)).toMatchObject({ aviso: expect.stringContaining("ya estaba"), pdf: expect.stringContaining("vuelve a validar") });
    expect((await doc()).edicionesDocumento).toBe(1);
  });

  it.each<[string, object, string]>([
    ["quitar un marcador", { operaciones: [{ operacion: "reemplazar", buscar: "{{poblacion_objetivo}}", reemplazo: "1.200" }] }, "{{poblacion_objetivo}}"],
    ["un texto que sale dos veces", { operaciones: [{ operacion: "reemplazar", buscar: "a", reemplazo: "o" }] }, "aparece \\d+ veces"],
    ["una cita inventada", { citas: [{ documento: "Acta.pdf", fragmento: "Se registran 41 sedes con daño" }] }, "no se pudieron comprobar"],
    ["una versión vieja", { version: "00000000-0" }, "no es la vigente"],
  ])("no recibe %s", async (_, otra, error) => {
    expect(await usar("editarCapitulo", await edicion(otra))).toMatchObject({ error: expect.stringMatching(new RegExp(error.replace(/[{}]/g, "\\$&"))) });
    expect((await doc()).edicionesDocumento).toBe(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("con una cifra que la cita no trae no guarda hasta que la persona decida, y el aviso queda escrito", async () => {
    const entrada = await edicion({ operaciones: [{ operacion: "agregarParrafo", despuesDe: "12 sedes dañadas", texto: "La obra cuesta 420 millones." }] });
    expect(await usar("editarCapitulo", entrada)).toMatchObject({ guardado: false, avisos: [expect.stringContaining("420")] });
    expect((await doc()).edicionesDocumento).toBe(0);
    expect(await usar("editarCapitulo", { ...entrada, aceptarAvisos: true })).toMatchObject({ guardado: true });
    expect((await mensajes())[0].texto).toMatch(/sin resolver:\n- «420 millones»/);
  });

  it("de dos cambios a la vez sobre el mismo capítulo entra uno", async () => {
    const una = await edicion();
    const r = await Promise.all([una, { ...una, operaciones: [{ operacion: "reemplazar", buscar: "dañadas", reemplazo: "afectadas" }] }].map((e) => usar("editarCapitulo", e)));
    expect(r.filter((x) => "guardado" in x)).toHaveLength(1);
    expect((await doc()).edicionesDocumento).toBe(1);
  });

  it("no entra si otro capítulo cambia mientras se guarda", async () => {
    const entrada = await edicion();
    const f = await doc();
    // Mientras se guarda la de Claude, otra transacción tiene bloqueado el documento y cambia el otro capítulo.
    let pendiente!: Promise<Record<string, never>>;
    await db.transaction(async (tx) => {
      await tx.update(formulaciones).set({
        documento: { ...f.documento!, capitulos: [f.documento!.capitulos[0], capitulo("problema", "Hugo cambió el problema.")] }, edicionesDocumento: f.edicionesDocumento + 1,
      }).where(eq(formulaciones.id, f.id));
      pendiente = usar("editarCapitulo", entrada);
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(await pendiente).toMatchObject({ error: expect.stringContaining("ya no está como lo leíste") });
    expect((await parrafos())[1]).toContain("12 sedes");
    expect(await mensajes()).toHaveLength(0);
  });

  it("no cambia un documento aprobado", async () => {
    const entrada = await edicion();
    await db.update(formulaciones).set({ estado: "aprobada" });
    expect(await usar("editarCapitulo", entrada)).toMatchObject({ error: expect.stringContaining("espera revisión") });
  });
});

describe("entregarRevision", () => {
  const nota = "Lo comparé con el acta de visita.";
  const puntos = (otros: object = {}) => ({ ...Object.fromEntries(["cifras", "poblacion", "plazos", "alcance", "presupuesto", "fuentes"].map((p) => [p, { resultado: "bien", nota }])), ...otros });
  const hallazgo = { punto: "alcance", fragmento: "El municipio tiene 12 sedes dañadas", problema: "El acta dice que son 14 sedes.", sugerencia: "Cambiar la cifra de sedes.", severidad: "alta" };
  const conHallazgo = { puntos: puntos({ alcance: { resultado: "con_hallazgos", nota } }), hallazgos: [hallazgo] };
  const version = async (pieza: string) => /version: (\S+)/.exec((await usar("leerGuiaRevision", { pieza })) as unknown as string)![1];

  it("la del documento queda en el chat, no lo cambia ni toca el dictamen, y muestra el de Hugo al entregar", async () => {
    await conDocumento();
    expect(await usar("leerGuiaRevision", { pieza: "documento" })).not.toContain("secreto");
    const antes = await doc();
    const entrada = { pieza: "documento", version: await version("documento"), ...conHallazgo };
    const [a, b] = await Promise.all([usar("entregarRevision", entrada), usar("entregarRevision", entrada)]);
    expect([a, b].filter((r) => "aviso" in r)).toHaveLength(1);
    expect(a).toMatchObject({ recibida: true, dictamenDeHugo: { resumen: "Dictamen secreto de Hugo" } });
    expect(await doc()).toEqual(antes);
    const [m, ...resto] = await mensajes();
    expect(resto).toHaveLength(1);
    expect(m.texto).toContain("Un hallazgo no cita un documento");
    expect(enviar).not.toHaveBeenCalled();
  });

  it("no se recibe sin todos los puntos ni con puntos que se contradicen", async () => {
    await conDocumento();
    const base = { pieza: "documento", version: await version("documento") };
    const cinco = puntos({ fuentes: undefined });
    await expect(usar("entregarRevision", { ...base, puntos: cinco, hallazgos: [] })).rejects.toThrow();
    expect(await usar("entregarRevision", { ...base, puntos: puntos(), hallazgos: [hallazgo] })).toMatchObject({ problemas: [{ donde: "puntos.alcance" }] });
    expect(await usar("entregarRevision", { ...base, puntos: conHallazgo.puntos, hallazgos: [] })).toMatchObject({ problemas: [{ donde: "puntos.alcance" }] });
    expect(await mensajes()).toHaveLength(0);
  });

  it("rechaza una frase que no está, un soporte inventado y lo que escribió el mismo Claude", async () => {
    await conDocumento();
    await soporte("Acta.pdf", "Se registran 14 sedes con daño estructural.");
    const { version: paraEditar } = (await usar("leerDocumentoTecnico", { paraEditar: true })) as unknown as { version: string };
    await usar("editarCapitulo", { capitulo: "problema", version: paraEditar, motivo: "Lo pidió el equipo.", operaciones: [{ operacion: "agregarParrafo", despuesDe: "tras el sismo", texto: "Los estudiantes reciben clase en carpas." }] });
    const entregar = async (otro: object) =>
      usar("entregarRevision", { pieza: "documento", version: await version("documento"), ...conHallazgo, hallazgos: [{ ...hallazgo, ...otro }] });
    expect(await entregar({ fragmento: "El municipio tiene 13 sedes dañadas" })).toMatchObject({ problemas: [{ donde: "hallazgos.1.fragmento" }] });
    expect(await entregar({ soporte: { documento: "Acta.pdf", fragmento: "Se registran 15 sedes" } })).toMatchObject({ problemas: [{ donde: "hallazgos.1.soporte" }] });
    expect(await entregar({ fragmento: "Los estudiantes reciben clase en carpas" })).toMatchObject({ problemas: [{ error: expect.stringContaining("que escribiste tú") }] });
    expect(await entregar({ fragmento: "Las sedes quedaron inseguras tras el sismo" })).toMatchObject({ recibida: true });
    expect(await entregar({ soporte: { documento: "Acta.pdf", fragmento: "Se registran 14 sedes" } })).toMatchObject({ recibida: true });
  });

  it("la versión cambia si cambia lo que se ve, aunque nadie edite el documento", async () => {
    await conDocumento();
    await db.insert(presupuestos).values({ proyectoId, estado: "listo", presupuesto: presupuestoCompleto, cronograma: cronogramaCompleto });
    const antes = await version("documento");
    expect(await version("documento")).toBe(antes);
    const cronograma = { ...cronogramaCompleto, actividades: cronogramaCompleto.actividades.map((a) => ({ ...a, semanas: a.semanas + 20 })) };
    await db.update(presupuestos).set({ cronograma }).where(eq(presupuestos.proyectoId, proyectoId));
    expect(await usar("entregarRevision", { pieza: "documento", version: antes, puntos: puntos(), hallazgos: [] })).toMatchObject({ error: expect.stringContaining("no es la vigente") });
  });

  it("revisa la idea de Hugo y no la que escribió Claude, con una versión que cambia si cambia la idea", async () => {
    const perfil = { ...perfilBase, resumen: 'Se reparan las sedes "dañadas" por el sismo.' };
    const [idea] = await db.insert(ideaciones).values({ proyectoId, estado: "esperando_revision", perfil }).returning();
    const entrada = { pieza: "idea", version: await version("idea"), ...conHallazgo, hallazgos: [{ ...hallazgo, fragmento: 'Se reparan las sedes "dañadas" por el sismo' }] };
    expect(await usar("entregarRevision", entrada)).toMatchObject({ recibida: true });
    await db.update(ideaciones).set({ perfil: { ...perfil, problema: "Otro problema" } }).where(eq(ideaciones.id, idea.id));
    expect(await usar("entregarRevision", { ...entrada, puntos: puntos(), hallazgos: [] })).toMatchObject({ error: expect.stringContaining("no es la vigente") });
    await db.update(ideaciones).set({ modelo: ESCRITA_EN_CLAUDE }).where(eq(ideaciones.id, idea.id));
    expect(await usar("leerGuiaRevision", { pieza: "idea" })).toMatchObject({ error: expect.stringContaining("la escribiste tú") });
    expect(await usar("entregarRevision", entrada)).toHaveProperty("error");
  });
});
