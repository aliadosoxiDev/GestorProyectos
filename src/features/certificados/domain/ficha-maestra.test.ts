import { expect, it } from "vitest";
import { construirFicha } from "./ficha-maestra";

const nombre = (valor: string) =>
  construirFicha([{ campo: "Nombre del proyecto", valor, fuente: "Ficha del proyecto", ubicacion: "Nombre" }], [], ["Ficha del proyecto"], null).fichaMaestra.datos[0].valor;

it("guarda el nombre del proyecto sin lo que Hugo aclara de él", () => {
  const limpio = "Mobiliario para sedes educativas de 12 municipios no certificados de Risaralda";
  expect(nombre(`${limpio}. Nombre tentativo: no hay nombre oficial en la MGA ni código asignado, el proyecto lo asigna después.`)).toBe(limpio);
  expect(nombre(`${limpio} (nombre tentativo)`)).toBe(limpio);
  expect(nombre(`${limpio}, sin nombre oficial en la MGA`)).toBe(limpio);
  expect(nombre(limpio)).toBe(limpio);
  expect(nombre("Dotación de la IE Nombre de Jesús. Fase 2")).toBe("Dotación de la IE Nombre de Jesús. Fase 2");
});
