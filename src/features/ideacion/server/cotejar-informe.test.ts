import "server-only";
import { expect, it } from "vitest";
import { textoInforme } from "../domain/investigacion";
import { cotejarInforme } from "./cotejar-informe";

const url = "https://ejemplo.gov.co/plan.pdf";
const hallazgo = (cita: string | null, dato = "Matrícula") => ({ evidencia: "E-1", url, dato, fecha: null, cita });
const lecturas = (texto: string) => new Map([[url, [{ evidencia: "E-1", pagina: 143, texto }]]]);

it("conserva solo citas leídas y asigna la página de la evidencia", () => {
  const cita = "Matrícula de 450 estudiantes";
  const { informe, diagnostico } = cotejarInforme(
    { secciones: [{ tema: "Educación", hallazgos: [cita, "Matrícula de 550 estudiantes", null].map((c) => hallazgo(c)) }], vacios: [] },
    lecturas("Matrícula de\n450 estudiantes"),
    new Set(),
  );
  expect(informe.secciones[0].hallazgos.map((h) => h.url)).toEqual([url + "#page=143", null, null]);
  expect(textoInforme(informe)).toContain(cita);
  expect(diagnostico).toMatchObject({ hallazgos: 3, citaExacta: 1, citaNoEncontrada: 2 });
});

it("acepta la cita con tildes o comillas corregidas y lo cuenta aparte", () => {
  const { informe, diagnostico } = cotejarInforme(
    { secciones: [{ tema: "Educación", hallazgos: [hallazgo("la tasa de deserción “intraanual” fue")] }], vacios: [] },
    lecturas("La tasa de desercion \"intraanual\" fue de 4,2 %"),
    new Set(),
  );
  expect(informe.secciones[0].hallazgos[0].url).toBe(url + "#page=143");
  expect(diagnostico).toMatchObject({ citaExacta: 0, citaFlexible: 1 });
});

it("marca la cifra del dato que no está en la cita", () => {
  const texto = "La población proyectada para 2025 es de 45.123 habitantes y la deserción del 23 %";
  const { informe, diagnostico } = cotejarInforme(
    {
      secciones: [{
        tema: "Población",
        hallazgos: [
          hallazgo("proyectada para 2025 es de 45.123 habitantes", "Mocoa tendrá 45123 habitantes en 2025."),
          hallazgo("y la deserción del 23 %", "La deserción es del 32 %."),
        ],
      }],
      vacios: [],
    },
    lecturas(texto),
    new Set(),
  );
  const [bien, mal] = informe.secciones[0].hallazgos;
  expect(bien.dato).toBe("Mocoa tendrá 45123 habitantes en 2025.");
  expect(mal.dato).toBe("La deserción es del 32 %. (La cifra 32 no aparece en el fragmento citado.)");
  expect(mal.url).toBe(url + "#page=143");
  expect(diagnostico.cifrasSinRespaldo).toBe(1);
});
