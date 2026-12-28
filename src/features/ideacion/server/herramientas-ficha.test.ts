import { describe, expect, it, vi } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { herramientasFicha } from "./herramientas-ficha";

const opciones = { toolCallId: "1", messages: [], context: {} } as never;
const NOMBRE = "Dotación escolar en 12 municipios de Risaralda";
const nombre = { operacion: "reescribir" as const, campo: "nombre" as const, indice: null, texto: NOMBRE };
const problema = { operacion: "reescribir" as const, campo: "problema" as const, indice: null, texto: "Sedes con daño estructural que las deja inservibles" };

const aprobada = (nombreEditable: boolean) => {
  const validar = vi.fn();
  return { validar, ficha: herramientasFicha({ perfil: perfilBase, editable: false, nombreEditable, contexto: () => ({ urls: [], documentos: [] }), validar }) };
};

describe("herramientasFicha con la idea aprobada", () => {
  it("cambia el nombre y avisa qué conserva el anterior", async () => {
    const { ficha } = aprobada(true);
    const salida = await ficha.herramientas.editarFicha.execute!({ operaciones: [nombre] }, opciones);
    expect(salida).toMatchObject({ aplicados: ["Nombre"], avisos: [expect.stringContaining("formatos")] });
    expect(ficha.resultado().perfil).toEqual({ ...perfilBase, nombre: NOMBRE });
  });

  it("no aplica nada si el pedido toca algo más, ni valida", async () => {
    const { ficha, validar } = aprobada(true);
    expect(await ficha.herramientas.editarFicha.execute!({ operaciones: [nombre, problema] }, opciones)).toHaveProperty("error");
    expect(await ficha.herramientas.validarFicha.execute!({}, opciones)).toHaveProperty("error");
    expect(ficha.resultado()).toMatchObject({ perfil: perfilBase, cambios: [] });
    expect(validar).not.toHaveBeenCalled();
  });

  it("sin permiso para el nombre, no cambia nada", async () => {
    const { ficha } = aprobada(false);
    expect(await ficha.herramientas.editarFicha.execute!({ operaciones: [nombre] }, opciones)).toHaveProperty("error");
    expect(ficha.resultado().cambios).toEqual([]);
  });
});
