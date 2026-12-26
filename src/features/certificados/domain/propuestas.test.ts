import { describe, expect, it } from "vitest";
import { completarPropuestas, propuestosValidos, sinLista } from "./propuestas";

const proyecto = { entidad: "Gobernación de Risaralda", municipios: ["Pueblo Rico", "Apía"] };
const p = (tipo: "sectorial" | "alcalde" | "etnico" | "cotizacion", ambito: string, motivo = "") => ({ tipo, ambito, motivo });
const etnicas = [{ municipio: "PUEBLO RICO", sedes: 29, matricula: 2073, instituciones: ["IE INDÍGENA DACHI DRUA"] }];
const completar = (propuestas: ReturnType<typeof p>[], tipologia: string | null = "educacion_computo_tic") =>
  completarPropuestas({ propuestas, etnicas, municipios: proyecto.municipios, tipologia });

describe("propuestosValidos", () => {
  it("deja un certificado por secretaría y descarta planeación, consejos y blancos", () => {
    const validos = propuestosValidos(
      [p("sectorial", "Secretaría de Educación"), p("sectorial", "Secretaría de Educación (sostenibilidad)"), p("sectorial", "Secretaría de Planeación"), p("sectorial", "Consejo Departamental de Gestión del Riesgo"), p("sectorial", "")],
      proyecto,
    );
    expect(validos.map((v) => v.ambito)).toEqual(["Secretaría de Educación"]);
  });

  it("reconoce una lista entregada en blanco", () => {
    expect(sinLista(propuestosValidos([p("sectorial", "")], proyecto))).toBe(true);
    expect(sinLista([p("alcalde", "Apía"), p("etnico", "Pueblo Rico")])).toBe(true);
    expect(sinLista([p("cotizacion", "Equipos")])).toBe(false);
  });
});

describe("completarPropuestas", () => {
  it("agrega el étnico que muestra el anexo y las cotizaciones de gerencia e interventoría", () => {
    const { propuestas, avisos } = completar([]);
    expect(propuestas.map((x) => `${x.tipo} ${x.ambito}`)).toEqual(["etnico Pueblo Rico", "cotizacion Gerencia del proyecto", "cotizacion Interventoría del proyecto"]);
    expect(propuestas[0].motivo).toContain("29 sedes con 2.073 estudiantes");
    expect(avisos).toHaveLength(1);
  });

  it("no repite lo que Hugo ya propuso", () => {
    expect(completar([p("cotizacion", "Gerencia e interventoría"), p("etnico", "Pueblo Rico")]).propuestas).toHaveLength(2);
  });

  it("en mobiliario escolar no pide cotizar gerencia ni interventoría", () => {
    expect(completar([], "educacion_mobiliario_menaje").propuestas.map((x) => x.tipo)).toEqual(["etnico"]);
  });

  it("el dato del anexo corrige un motivo que lo niega y acompaña a uno que lo sustenta", () => {
    const motivo = (texto: string) => completar([p("etnico", "Pueblo Rico", texto)]).propuestas[0].motivo;
    expect(motivo("El expediente no aporta evidencia de resguardos.")).not.toContain("no aporta");
    expect(motivo("La encuesta reporta 399 estudiantes indígenas.")).toMatch(/29 sedes.*399 estudiantes/);
  });
});
