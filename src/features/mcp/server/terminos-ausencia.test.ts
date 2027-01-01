import { describe, expect, it } from "vitest";
import { mismoConcepto } from "@/lib/ai/recuperacion";
import { dondeReune, terminosDeAusencia } from "../terminos-ausencia";

const terminos = (pregunta: string) => terminosDeAusencia(pregunta).map((t) => t.texto);
/** Si el servidor diría que un texto puede traer lo que se pregunta. */
const aparece = (pregunta: string, texto: string) => terminosDeAusencia(pregunta).some((t) => dondeReune(texto, t.palabras, undefined, mismoConcepto) >= 0);

describe("terminosDeAusencia", () => {
  it("quita los verbos, las palabras genéricas y quién lo expide", () => {
    expect(terminos("¿Se adjunta la licencia ambiental?")).toEqual(["licencia ambiental"]);
    expect(terminos("¿Está en el expediente, como documento propio, el certificado de la secretaría de educación de que no hay duplicidad con la conectividad de otro programa?")).toEqual([
      "certificado duplicidad", "duplicidad conectividad", "conectividad programa",
    ]);
  });
  it("busca sola la única palabra que distingue", () => expect(terminos("¿Hay un cronograma?")).toEqual(["cronograma"]));
  it.each(["¿El documento presentado cumple?", "¿Se aporta el certificado vigente?", "¿Está el plan?"])("dice que no hay qué buscar en %s", (p) => expect(terminos(p)).toEqual([]));
});

it("una palabra corta no se confunde con otra que empieza igual", () => {
  expect(dondeReune("Oficina de Riohacha", ["río"])).toBe(-1);
  expect(dondeReune("Cerca de los Ríos Claro y Tapias", ["río"])).toBeGreaterThan(0);
});

/** Preguntas de otros sectores, con un pasaje que puede responderlas y uno del mismo tema que no. */
const CASOS: [pregunta: string, puede: string, no: string][] = [
  ["¿Se anexa la póliza de cumplimiento?", "PÓLIZA No. 4512 DE CUMPLIMIENTO a favor del municipio", "El contratista dará cumplimiento al cronograma"],
  ["¿Aporta el estudio de suelos firmado por un geotecnista?", "Estudios de suelos del lote, ensayos SPT", "El uso del suelo es residencial"],
  ["¿Incluye el permiso de vertimientos?", "Resolución que otorga permiso para el vertimiento de aguas residuales", "El permiso sindical del trabajador"],
  ["¿Trae el avalúo comercial del predio?", "AVALÚO COMERCIAL RURAL. Predio La Ilusión", "La zona comercial queda a 2 km"],
  ["¿Presenta la memoria de cálculo estructural?", "Memorias de cálculo del puente", "El cálculo de la tarifa de peaje"],
  ["¿Existe el acta de concertación con la comunidad?", "Acta de la reunión de concertación con la comunidad", "La comunidad usa el camino"],
  ["¿Cuenta con la autorización del concejo municipal?", "El Concejo Municipal autoriza al alcalde para suscribir", "La autorización de tratamiento de datos"],
  ["¿Contiene el plan de manejo de tránsito?", "Plan de manejo del tránsito durante la obra", "El tránsito promedio es de 900 vehículos"],
  ["¿Está la disponibilidad de servicios públicos?", "Certificación de disponibilidad inmediata de servicios públicos de acueducto", "El personal tiene disponibilidad completa"],
  ["¿Se adjuntan las cotizaciones de las luminarias?", "Cotización 88 de luminarias LED", "Se instalarán luminarias en el parque"],
];
it("medido con otros sectores: no deja pasar ningún soporte y no confunde otro del mismo tema", () => {
  expect(CASOS.filter(([p, puede]) => !aparece(p, puede)).map(([p]) => p)).toEqual([]);
  expect(CASOS.filter(([p, , no]) => aparece(p, no)).map(([p]) => p)).toEqual([]);
});
