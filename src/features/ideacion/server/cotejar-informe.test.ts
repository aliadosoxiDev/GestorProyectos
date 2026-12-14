import "server-only";
import { expect, it } from "vitest";
import { textoInforme } from "../investigacion";
import { cotejarInforme } from "./cotejar-informe";

it("conserva solo citas leídas y asigna la página de la evidencia", () => {
  const url = "https://ejemplo.gov.co/plan.pdf";
  const cita = "Matrícula de 450 estudiantes";
  const hallazgos = [cita, "Matrícula de 550 estudiantes", null].map((texto) => ({ evidencia: "E-1", url, dato: "Matrícula", fecha: null, cita: texto }));
  const salida = cotejarInforme(
    { secciones: [{ tema: "Educación", hallazgos }], vacios: [] },
    new Map([[url, [{ evidencia: "E-1", pagina: 143, texto: "Matrícula de\n450 estudiantes" }]]]),
    new Set(),
  );
  expect(salida.secciones[0].hallazgos.map((h) => h.url)).toEqual([url + "#page=143", null, null]);
  expect(textoInforme(salida)).toContain(cita);
});
