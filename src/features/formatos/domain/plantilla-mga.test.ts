import { describe, expect, it } from "vitest";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { presupuestoCompleto } from "@test/fixtures/presupuesto";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { celdasDelModelo, sobrantesDelModelo } from "./plantilla-mga";

const valorDe = (celdas: ReturnType<typeof celdasDelModelo>, hoja: string, celda: string) => celdas.find((c) => c.hoja === hoja && c.celda === celda)?.valor;

function modeloConRamas(): ModeloMga {
  const modelo = modeloCoherente();
  modelo.identificacion.causas = [
    { id: "c1", texto: "Pupitres viejos", padreId: null },
    { id: "c2", texto: "Sin presupuesto de reposición", padreId: null },
    { id: "c1a", texto: "Compra de 2010", padreId: "c1" },
    { id: "c2a", texto: "Recorte de 2020", padreId: "c2" },
    { id: "c2b", texto: "Prioridad a la nómina", padreId: "c2" },
  ];
  // El segundo objetivo atiende la primera causa: la plantilla va en el orden de las causas.
  modelo.identificacion.objetivosEspecificos = [
    { id: "o2", texto: "Asignar presupuesto de reposición", causaIds: ["c2"] },
    { id: "o1", texto: "Renovar los pupitres", causaIds: ["c1"] },
  ];
  modelo.preparacion.productos[0] = { ...modelo.preparacion.productos[0], objetivoId: "o1", codigoDnp: "2201006", nombre: "Ambientes de aprendizaje dotados" };
  modelo.identificacion.participantes = [
    { id: "p1", actor: "Municipal", entidad: "Alcaldía de Mistrató", posicion: "cooperante", interes: "Mejorar la calidad", contribucion: "Gestión" },
  ];
  modelo.identificacion.poblacion.caracteristicas = [
    { id: "k1", categoria: "Pueblos indígenas", valor: modelo.identificacion.poblacion.objetivo },
    { id: "k2", categoria: "Hinchas del Pereira", valor: modelo.identificacion.poblacion.objetivo },
  ];
  return modelo;
}

describe("celdasDelModelo", () => {
  it("pone el árbol en la hoja Problemática y borra las casillas que sobran", () => {
    const celdas = celdasDelModelo(modeloConRamas());
    expect(valorDe(celdas, "Problemática", "B3")).toBe("Mobiliario escolar deteriorado");
    expect(valorDe(celdas, "Problemática", "D3")).toBe("Pupitres viejos");
    expect(valorDe(celdas, "Problemática", "E3")).toBe("Compra de 2010");
    expect(valorDe(celdas, "Problemática", "E4")).toBe("");
    expect(valorDe(celdas, "Problemática", "D5")).toBe("Sin presupuesto de reposición");
    expect(valorDe(celdas, "Problemática", "E6")).toBe("Prioridad a la nómina");
    expect(valorDe(celdas, "Problemática", "D7")).toBe("");
    expect(valorDe(celdas, "Problemática", "D14")).toBe("Deserción");
    expect(valorDe(celdas, "Problemática", "B37")).toBe("40 pupitres en 2026. Fuente: Confirmado por el equipo.");
  });

  it("pone cada objetivo frente a su causa y sus productos y actividades en esas filas de la cadena de valor", () => {
    const celdas = celdasDelModelo(modeloConRamas());
    expect(valorDe(celdas, "Objetivos", "C5")).toBe("Ambientes escolares adecuados");
    expect(valorDe(celdas, "Objetivos", "C16")).toBe("Renovar los pupitres");
    expect(valorDe(celdas, "Objetivos", "C17")).toBe("Asignar presupuesto de reposición");
    expect(valorDe(celdas, "Objetivos", "C18")).toBe("");
    expect(valorDe(celdas, "Cadena de valor", "B3")).toBe("2201006 Ambientes de aprendizaje dotados");
    expect(valorDe(celdas, "Cadena de valor", "C3")).toBe("Entrega");
    expect(valorDe(celdas, "Cadena de valor", "C4")).toBe("");
    expect(valorDe(celdas, "Cadena de valor", "B15")).toBe("");
  });

  it("pone participantes y población con su fuente, y la característica en su renglón", () => {
    const celdas = celdasDelModelo(modeloConRamas());
    expect(["B3", "C3", "D3"].map((c) => valorDe(celdas, "Participantes", c))).toEqual(["Municipal", "Alcaldía de Mistrató", "Cooperante"]);
    expect(valorDe(celdas, "Participantes", "B4")).toBe("");
    expect(valorDe(celdas, "Población", "C4")).toBe("120");
    expect(valorDe(celdas, "Población", "C5")).toBe("Confirmado por el equipo");
    expect(valorDe(celdas, "Población", "C15")).toBe("100");
    expect(valorDe(celdas, "Población", "D37")).toBe("100");
  });

  it("no escribe lo que el modelo no tiene: queda lo del llenador", () => {
    const modelo = modeloCoherente();
    modelo.identificacion.poblacion.afectada = { ...modelo.identificacion.poblacion.afectada, valor: null };
    modelo.identificacion.participantes = [];
    const celdas = celdasDelModelo(modelo);
    expect(valorDe(celdas, "Población", "C4")).toBeUndefined();
    expect(celdas.some((c) => c.hoja === "Participantes")).toBe(false);
  });

  it("pone la alternativa elegida con su X y los riesgos en la sección de su nivel, y borra las filas que sobran", () => {
    const modelo = modeloCoherente();
    modelo.preparacion.alternativas.push({ ...modelo.preparacion.alternativas[0], id: "otra", nombre: "Reparar", seleccionada: false });
    modelo.preparacion.riesgos.push({ ...modelo.preparacion.riesgos[0], id: "ra", nivel: "actividad", refId: "actividad", tipo: "costos", descripcion: "Alza de precios", probabilidad: 4, impacto: 2 });
    const celdas = celdasDelModelo(modelo);
    expect([valorDe(celdas, "Alternativa", "C3"), valorDe(celdas, "Alternativa", "D3"), valorDe(celdas, "Alternativa", "C4")]).toEqual(["Dotación nueva", "X", "Reparar"]);
    expect(["A5", "B5", "C5", "D5", "E5", "F5"].map((c) => valorDe(celdas, "Riesgos", c))).toEqual([
      "De calendario",
      "Retraso en la entrega",
      "2. Improbable",
      "3. Moderado",
      "Las clases empiezan sin pupitres",
      "Entregas por sede",
    ]);
    expect(valorDe(celdas, "Riesgos", "B6")).toBe("");
    expect(valorDe(celdas, "Riesgos", "B17")).toBe("");
    expect([valorDe(celdas, "Riesgos", "B53"), valorDe(celdas, "Riesgos", "C53")]).toEqual(["Alza de precios", "4. Probable"]);
    expect(valorDe(celdas, "Riesgos", "F72")).toBe("");
    expect(valorDe(celdas, "Riesgos", "A73")).toBeUndefined();
  });

  it("sin riesgos ni alternativas en el modelo deja esas hojas al llenador", () => {
    const modelo = modeloCoherente();
    modelo.preparacion.riesgos = [];
    modelo.preparacion.alternativas = [];
    const celdas = celdasDelModelo(modelo);
    expect(celdas.some((c) => c.hoja === "Riesgos" || c.hoja === "Alternativa")).toBe(false);
  });

  it("pone los costos transversales después de las actividades del principal y avisa los que no caben", () => {
    const modelo = modeloCoherente();
    const costos = costosDeCadena(modelo, presupuestoCompleto);
    const celdas = celdasDelModelo(modelo, costos);
    expect(["C3", "C4", "C5", "C6"].map((c) => valorDe(celdas, "Cadena de valor", c))).toEqual(["Entrega", "Realizar la gerencia del proyecto", "Realizar la interventoría", "Adquirir las pólizas"]);
    expect(sobrantesDelModelo(modelo, costos)).toEqual([expect.stringMatching(/encargo fiduciario, administrar el rubro contingente, reconocer el gravamen/)]);
  });

  it("avisa lo que no cabe en la plantilla", () => {
    const modelo = modeloConRamas();
    modelo.preparacion.productos[0].actividades = Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, nombre: `Actividad ${i}`, etapa: "inversion" as const, cronogramaId: null }));
    const avisos = sobrantesDelModelo(modelo);
    expect(avisos.some((a) => a.includes("4 actividades por producto"))).toBe(true);
    expect(avisos.some((a) => a.includes("Hinchas del Pereira"))).toBe(true);
    expect(sobrantesDelModelo(modeloCoherente())).toEqual([]);
    const conRiesgos = modeloCoherente();
    conRiesgos.preparacion.riesgos = Array.from({ length: 10 }, (_, i) => ({ ...conRiesgos.preparacion.riesgos[0], id: `r${i}` }));
    expect(sobrantesDelModelo(conRiesgos)).toEqual([expect.stringContaining("Un riesgo no cabe")]);
  });
});
