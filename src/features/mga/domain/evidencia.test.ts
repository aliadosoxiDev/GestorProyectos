import { expect, it } from "vitest";
import { armarModelo } from "./armado";
import { migrarCitas, pendientesModelo, verificable } from "./evidencia";

const texto = "La población objetivo es de 387 estudiantes.";
const tramo = { texto, pagina: 5, orden: 1 };
const doc = { documentoId: "d", documento: "Listado", versionId: "v2", sugerencias: null };
function modeloBase() {
  const modelo = armarModelo({ proyecto: { municipios: [] }, idea: null, formulacion: null, presupuesto: null }, null, new Date());
  modelo.identificacion.poblacion.objetivo = { valor: 387, actualizadoPor: null, actualizadoEn: "",
    respaldo: { tipo: "con_fuente", cita: { documentoId: "d", documento: "Listado", versionId: "v1", pagina: 3, fragmento: texto } } };
  return modelo;
}
it("migra solo la cita conservada en la nueva versión del mismo documento", () => {
  const modelo = modeloBase();
  expect(migrarCitas(modelo, { ...doc, documentoId: "otro" }, [tramo])).toBe(0);
  expect(migrarCitas(modelo, doc, [{ ...tramo, texto: "387" }])).toBe(0);
  expect(pendientesModelo(modelo, [doc])).toContainEqual(expect.objectContaining({ motivo: "Respaldo por revisar" }));
  expect(migrarCitas(modelo, doc, [tramo])).toBe(1);
  expect(modelo.identificacion.poblacion.objetivo).toMatchObject({ valor: 387, respaldo: { cita: { pagina: 5, versionId: "v2" } } });
  expect(migrarCitas(modelo, doc, [tramo])).toBe(0);
});
it("exige cita literal y número suelto", () => {
  expect(verificable(tramo, texto, 387)).toBe(true);
  expect(verificable(tramo, texto, 87)).toBe(false);
  expect(verificable(tramo, "Otra cifra de 387", 387)).toBe(false);
});
it("muestra contradicciones sin cambiar lo confirmado", () => {
  const modelo = modeloBase();
  modelo.identificacion.poblacion.objetivo.respaldo = { tipo: "confirmado", por: "ana", cita: null };
  const pendientes = pendientesModelo(modelo, [{ ...doc, sugerencias: [{
    clave: "poblacion_objetivo", nombre: "la población objetivo", cantidad: 400, unidad: null, anio: null,
    pagina: 1, orden: 0, fragmento: "400 estudiantes",
  }] }]);
  expect(pendientes.at(-1)?.propuestas[0].contradice).toBe(true);
  expect(modelo.identificacion.poblacion.objetivo.valor).toBe(387);
});
