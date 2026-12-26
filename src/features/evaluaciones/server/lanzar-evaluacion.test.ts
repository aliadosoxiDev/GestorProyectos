import { beforeEach, expect, it, vi } from "vitest";

const hayCambiosSinCopiar = vi.hoisted(() => vi.fn());
const huellaEvaluacion = vi.hoisted(() => vi.fn());
const createdAt = new Date("2026-12-01T12:00:00Z");

vi.mock("@/features/expediente/server/sincronizar-drive", () => ({ hayCambiosSinCopiar }));
vi.mock("@/features/proyectos/data/obtener-clasificacion", () => ({ obtenerClasificacion: vi.fn() }));
vi.mock("@/inngest/client", () => ({ inngest: { send: vi.fn() } }));
vi.mock("../data/crear-evaluacion", () => ({ crearEvaluacion: vi.fn() }));
vi.mock("../data/marcar-fallida", () => ({ marcarFallida: vi.fn() }));
vi.mock("../data/obtener-insumos", () => ({ obtenerInsumos: async () => ({}) }));
vi.mock("../data/obtener-ultima-evaluacion", () => ({ obtenerUltimaEvaluacion: async () => ({ huella: "h", estado: "aprobada", createdAt }) }));
vi.mock("./huella", () => ({ huellaEvaluacion }));

const { evaluacionSinCambios } = await import("./lanzar-evaluacion");

beforeEach(() => {
  vi.clearAllMocks();
  huellaEvaluacion.mockResolvedValue("h");
  hayCambiosSinCopiar.mockResolvedValue(false);
});

it("no repite la evaluación si ni el expediente ni la carpeta de Drive cambiaron", async () => {
  expect(await evaluacionSinCambios("p")).toBe(createdAt);
});

it("evalúa de nuevo si la carpeta de Drive tiene cambios sin copiar", async () => {
  hayCambiosSinCopiar.mockResolvedValue(true);
  expect(await evaluacionSinCambios("p")).toBeNull();
});

it("no consulta Drive si el expediente ya cambió", async () => {
  huellaEvaluacion.mockResolvedValue("otra");
  expect(await evaluacionSinCambios("p")).toBeNull();
  expect(hayCambiosSinCopiar).not.toHaveBeenCalled();
});
