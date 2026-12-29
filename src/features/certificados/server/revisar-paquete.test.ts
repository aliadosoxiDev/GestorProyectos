import { describe, expect, it, vi } from "vitest";
import { revisarPaquete } from "./revisar-paquete";

const mocks = vi.hoisted(() => ({
  listar: vi.fn(),
  contenidos: vi.fn(),
  guardar: vi.fn(),
  generar: vi.fn(),
  archivos: vi.fn().mockResolvedValue(null),
  hojas: vi.fn(),
}));

vi.mock("../data/listar-certificados", () => ({ listarCertificados: mocks.listar }));
vi.mock("../data/contenidos-para-revision", () => ({ contenidosParaRevision: mocks.contenidos }));
vi.mock("../data/archivos-del-paquete", () => ({ archivosDelPaquete: mocks.archivos }));
vi.mock("@/features/expediente/server/lector-libros", () => ({ hojasDelArchivo: mocks.hojas }));
vi.mock("../data/guardar-revision", () => ({ guardarRevision: mocks.guardar }));
vi.mock("@/lib/ai/models", () => ({ modelo: () => "prueba", opcionesAnthropic: () => ({}) }));
vi.mock("ai", () => ({ generateText: mocks.generar, Output: { object: vi.fn() } }));

describe("revisión independiente", () => {
  const plan = { estado: "listo", fichaMaestra: { datos: [{ campo: "ID MGA", valor: "123" }] }, updatedAt: new Date() };

  it("espera a que termine el paquete y omite una revisión vigente", async () => {
    mocks.listar.mockResolvedValueOnce({ clave: null, plan }).mockResolvedValueOnce({ clave: "v1", plan: { ...plan, revision: {} } });
    await revisarPaquete("p");
    await revisarPaquete("p");
    expect(mocks.contenidos).not.toHaveBeenCalled();
  });

  it("combina las diferencias de identidad y los hallazgos de Hugo para los mismos Word", async () => {
    mocks.listar.mockResolvedValueOnce({ clave: "v1,v2", plan });
    mocks.contenidos.mockResolvedValueOnce([
      { tipo: "afectacion", ambito: "", contenido: { ficha: [{ dato: "ID MGA", detalle: "456" }], introduccion: ["120 sedes"] } },
      { tipo: "sectorial", ambito: "Secretaría de Educación", contenido: { ficha: [], introduccion: ["118 sedes"] } },
    ]);
    mocks.generar.mockResolvedValueOnce({ output: { hallazgos: ["Verificar 120 frente a 118 sedes."] } });
    await revisarPaquete("p");
    expect(mocks.contenidos).toHaveBeenCalledWith("p", ["v1", "v2"]);
    expect(mocks.generar.mock.calls[0][0].prompt).toMatch(/120 sedes.*118 sedes/);
    expect(mocks.guardar).toHaveBeenCalledWith("p", {
      clave: "v1,v2",
      bloqueos: [expect.stringMatching(/456.*123/)],
      hallazgos: [expect.stringMatching(/456.*123/), "Verificar 120 frente a 118 sedes."],
      error: false,
    }, plan.updatedAt);
  });

  it("suma lo que no cuadra con el anexo, contado en código", async () => {
    mocks.listar.mockResolvedValueOnce({ clave: "v1", plan });
    mocks.contenidos.mockResolvedValueOnce([
      { tipo: "alcalde", ambito: "Apía", contenido: { ficha: [{ dato: "Localización en el municipio", detalle: "3 sedes de Apía" }] } },
    ]);
    mocks.archivos.mockResolvedValueOnce({ anexo: { nombre: "Anexo A.xlsx", storagePath: "p/anexo.xlsx" } });
    mocks.hojas.mockResolvedValueOnce([{ nombre: "Anexo", filas: [["Anexo A"], [], ["Municipio", "Sede"], ["Apía", "A"], ["Apía", "B"], ["Balboa", "C"]] }]);
    mocks.generar.mockResolvedValueOnce({ output: { hallazgos: [] } });
    await revisarPaquete("p");
    expect(mocks.hojas).toHaveBeenCalledWith("p/anexo.xlsx");
    expect(mocks.guardar.mock.calls.at(-1)?.[1].hallazgos).toEqual([
      "El anexo tiene 1 fila de Balboa y el paquete no tiene certificado del alcalde de Balboa.",
      "Certificado del alcalde de Apía dice 3 sedes en la ficha y el anexo tiene 2 filas de Apía.",
    ]);
  });
});
