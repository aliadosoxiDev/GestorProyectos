import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { mcpClientes: [] } }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/db/expediente", async (original) => ({ ...(await original<object>()), expedienteConMetadatos: vi.fn(async () => []) }));
const buscarProyectosPorReferencia = vi.fn();
vi.mock("@/features/chat/data/buscar-proyectos-por-referencia", () => ({ buscarProyectosPorReferencia }));

const { expedienteConMetadatos } = await import("@/db/expediente");
const { herramientasMcp } = await import("./herramientas");
const { porTramos, TRAMO } = await import("./herramienta-mcp");
const { comoTexto, MAX_CARACTERES, responderHerramienta } = await import("./servidor");

const herramienta = (nombre: string) => herramientasMcp().find((h) => h.nombre === nombre)!;
const proyecto = (id: string) => ({ id, nombre: `Proyecto ${id}`, bpin: null, idMga: null, entidad: null });

beforeEach(() => {
  buscarProyectosPorReferencia.mockReset().mockResolvedValue([proyecto("p1")]);
  vi.mocked(expedienteConMetadatos).mockClear();
});

describe("herramientasMcp", () => {
  // La lista completa va aquí a propósito: agregar una herramienta que cambie algo es una decisión, no un descuido.
  it("expone solo estas herramientas, y solo escriben las notas, la ideación, los certificados y las propuestas de alcance", () => {
    expect(herramientasMcp().map((h) => h.nombre)).toEqual([
      "verCartera", "consultarProyecto", "queFalta", "leerAlcance", "proponerAlcanceDesdeLibro", "proponerCambioAlcance", "leerIdea", "leerEvaluacion", "leerDocumentoTecnico", "leerCertificados", "leerFormatos", "leerRadicacion",
      "leerChats", "buscarEnChats", "leerMemoria", "verDrive", "verHistorial", "leerVersion", "verArchivosDeHugo", "leerArchivoDeHugo",
      "leerPresupuesto", "leerModeloMga", "verExpediente",
      "buscarEnExpediente", "leerDocumentoExpediente", "leerTablasExpediente", "calcularTablasExpediente", "cruzarTablasExpediente",
      "guardarNota",
      "idear", "responderPreguntasIdea", "leerGuiaIdea", "buscarCatalogoDnp", "entregarIdea",
      "prepararCertificados", "leerGuiaCertificado", "verHojasExcel", "armarTabla", "entregarCertificado",
      "calcular",
      "verRequisitos", "leerCriterios", "leerMisChatsDeInicio",
      "verIndiceBiblioteca", "buscarEnReferencia", "leerReferencia",
      "consultar_precios_unitarios", "consultar_acuerdo_marco", "consultar_honorarios",
    ]);
    expect(herramientasMcp().filter((h) => h.escribe).map((h) => h.nombre)).toEqual(["proponerAlcanceDesdeLibro", "proponerCambioAlcance", "guardarNota", "idear", "responderPreguntasIdea", "entregarIdea", "prepararCertificados", "entregarCertificado"]);
  });

  it("las del expediente piden el proyecto además de lo suyo", () => {
    expect(Object.keys(herramienta("buscarEnExpediente").esquema.shape)).toEqual(["proyecto", "consulta", "documento"]);
    expect(herramienta("buscarEnExpediente").esquema.safeParse({ consulta: "matrícula" }).success).toBe(false);
  });

  it("lee el expediente del proyecto que se nombró", async () => {
    await herramienta("verExpediente").ejecutar({ proyecto: "Proyecto p1" }, "persona-1");
    expect(buscarProyectosPorReferencia).toHaveBeenCalledWith("Proyecto p1");
    expect(expedienteConMetadatos).toHaveBeenCalledWith("p1");
  });

  it("con una referencia ambigua devuelve los candidatos y no lee nada", async () => {
    buscarProyectosPorReferencia.mockResolvedValue([proyecto("p1"), proyecto("p2")]);
    const r = await herramienta("buscarEnExpediente").ejecutar({ proyecto: "Proyecto", consulta: "matrícula" }, "persona-1");
    expect(r).toMatchObject({ candidatos: [{ nombre: "Proyecto p1" }, { nombre: "Proyecto p2" }] });
    expect(expedienteConMetadatos).not.toHaveBeenCalled();
  });

  it("dice que no hay proyecto en vez de fallar", async () => {
    buscarProyectosPorReferencia.mockResolvedValue([]);
    expect(await herramienta("queFalta").ejecutar({ proyecto: "Nada" }, "persona-1")).toHaveProperty("error");
  });
});

describe("porTramos", () => {
  const largo = "a".repeat(TRAMO) + "b".repeat(10);
  const leer = porTramos({ ...herramienta("verCartera"), ejecutar: async () => largo });

  it("entrega el texto entero en tramos que caben en una respuesta", async () => {
    const primero = (await leer.ejecutar({}, "persona-1")) as string;
    expect(primero).toContain(`sigue con desde=${TRAMO}`);
    expect(comoTexto(primero)).toBe(primero);
    const ultimo = (await leer.ejecutar({ desde: TRAMO }, "persona-1")) as string;
    expect(ultimo).toContain("Es el final");
    expect(ultimo.endsWith("b".repeat(10))).toBe(true);
    expect(await leer.ejecutar({ desde: largo.length }, "persona-1")).toHaveProperty("error");
  });
});

describe("respuestas", () => {
  it("avisa cuando corta un resultado que no cabe", () => {
    const texto = comoTexto("a".repeat(MAX_CARACTERES + 1));
    expect(texto.startsWith("[Resultado incompleto")).toBe(true);
    expect(comoTexto({ ok: true })).toBe('{"ok":true}');
  });

  it("un fallo no le cuenta a Claude los detalles internos", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const h = { ...herramienta("verCartera"), ejecutar: async () => { throw new Error("postgres://clave"); } };
    const r = await responderHerramienta(h, {}, "persona-1");
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r)).not.toContain("postgres");
  });
});
